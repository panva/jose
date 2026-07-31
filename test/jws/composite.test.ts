import assert from 'node:assert/strict'
import test from 'node:test'
import { errorLike } from '../_errors.js'
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
// @ts-ignore
import jwsVectors from '../../cookbook/jws.mjs'

import {
  CompactSign,
  SignJWT,
  compactVerify,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  importJWK,
  importRawPublic,
  importRawSeed,
  jwtVerify,
  type JWK,
} from '../../src/index.js'

// ML-DSA algorithm, signature length, and the published message representative in hex.
const algorithms = {
  'ML-DSA-65-ES384': [
    'ML-DSA-65',
    3309,
    '436f6d706f73697465416c676f726974686d5369676e61747572657332303235434f4d505349472d4d4c44534136352d45434453412d503338342d534841353132003152f0f3015a53da1d13a562034a375f3f0137ddec8e160f319c3cb22d930665cbdc8329b71e7aedc3c123527f540734a3c1228aec72ed0ed261a60802bf8328',
  ],
  'ML-DSA-87-ES384': [
    'ML-DSA-87',
    4627,
    '436f6d706f73697465416c676f726974686d5369676e61747572657332303235434f4d505349472d4d4c44534138372d45434453412d503338342d53484135313200c6e74eec87cc66427e79b59b94d43773c7e5f186967e8be973ed9d3f56fdab8cc6037c003b066915d54565074e83ab2e4f2ef6a1921ca96231fe6a6b6b63b109',
  ],
} as const
type Algorithm = keyof typeof algorithms
const vectors = jwsVectors.filter(({ input }: { input: { alg: string } }) =>
  Object.hasOwn(algorithms, input.alg),
) as {
  input: { alg: Algorithm; key: JWK; payload: string }
  output: { compact: string }
}[]
const coordinateLength = 48
const representativeAlgorithm = 'ML-DSA-65-ES384'

assert.deepStrictEqual(
  vectors.map(({ input }) => input.alg),
  Object.keys(algorithms),
)

async function supportsCompositeRuntime(mldsaName: string) {
  try {
    const [mldsa] = await Promise.all([
      crypto.subtle.generateKey(mldsaName, true, ['sign', 'verify']) as Promise<CryptoKeyPair>,
      crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-384' }, true, ['sign', 'verify']),
    ])
    const data = new Uint8Array()
    const signing = { name: mldsaName, context: Uint8Array.of(1) }
    const signature = await crypto.subtle.sign(signing, mldsa.privateKey, data)
    return (
      (await crypto.subtle.verify(signing, mldsa.publicKey, signature, data)) &&
      !(await crypto.subtle.verify(mldsaName, mldsa.publicKey, signature, data))
    )
  } catch {
    return false
  }
}

const algorithmTests = new Map(
  await Promise.all(
    Object.entries(algorithms).map(
      async ([alg, [mldsa]]) =>
        [alg, (await supportsCompositeRuntime(mldsa)) ? test : test.skip] as const,
    ),
  ),
)
const testComposite = algorithmTests.get(representativeAlgorithm)!
const encoder = new TextEncoder()
const decoder = new TextDecoder()

function tamper(jws: string) {
  const parts = jws.split('.')
  const signature = parts[2]
  parts[2] = `${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`
  return parts.join('.')
}

function replaceSignature(jws: string, signature: Uint8Array) {
  return `${jws.slice(0, jws.lastIndexOf('.') + 1)}${Buffer.from(signature).toString('base64url')}`
}

for (const {
  input: { alg, key: jwk, payload: expectedPayload },
  output,
} of vectors) {
  const jws = output.compact
  const [, mldsaSignatureLength, representative] = algorithms[alg]
  const testComposite = algorithmTests.get(alg)!
  const { priv, kid, ...publicJwk } = jwk

  testComposite(`draft-07 Appendix A.1 (${alg})`, async () => {
    const publicKey = await importJWK(publicJwk)
    const privateKey = await importJWK({ ...jwk, ext: true })
    const { payload, protectedHeader } = await compactVerify(jws, publicKey)

    assert.strictEqual(decoder.decode(payload), expectedPayload)
    assert.deepStrictEqual(await exportJWK(publicKey), publicJwk)
    assert.deepStrictEqual(await exportJWK(privateKey), { ...publicJwk, priv })
    await assert.doesNotReject(
      compactVerify(jws, createLocalJWKSet({ keys: [{ ...publicJwk, kid }] })),
    )

    const signed = await new CompactSign(payload)
      .setProtectedHeader(protectedHeader)
      .sign(privateKey)
    await assert.doesNotReject(compactVerify(signed, publicKey))

    // OpenSSL independently checks the DER signature produced from the imported ECPrivateKey.
    const ecPrivateKey = createPrivateKey({
      key: Buffer.from(priv!, 'base64url').subarray(32),
      format: 'der',
      type: 'sec1',
    })
    const ecPublicKey = createPublicKey(ecPrivateKey)
    const point = Buffer.from(publicJwk.pub!, 'base64url')
    const hash = 'sha384'
    const nativeJwk = ecPublicKey.export({ format: 'jwk' })
    assert.strictEqual(point[point.length - coordinateLength * 2 - 1], 0x04)
    assert.strictEqual(
      point.subarray(-coordinateLength * 2, -coordinateLength).toString('base64url'),
      nativeJwk.x!,
    )
    assert.strictEqual(point.subarray(-coordinateLength).toString('base64url'), nativeJwk.y!)

    const messageRepresentative = Buffer.from(representative, 'hex')
    const signature = Buffer.from(signed.split('.')[2], 'base64url')
    assert.strictEqual(
      verify(hash, messageRepresentative, ecPublicKey, signature.subarray(mldsaSignatureLength)),
      true,
    )

    // Keep the published ML-DSA signature and replace its ECDSA component with OpenSSL's output.
    const mldsaSignature = Buffer.from(jws.split('.')[2], 'base64url').subarray(
      0,
      mldsaSignatureLength,
    )
    const nativeSignature = sign(hash, messageRepresentative, ecPrivateKey)
    await assert.doesNotReject(
      compactVerify(
        replaceSignature(jws, Buffer.concat([mldsaSignature, nativeSignature])),
        publicKey,
      ),
    )
    const rawSignature = sign(hash, messageRepresentative, {
      key: ecPrivateKey,
      dsaEncoding: 'ieee-p1363',
    })
    await assert.rejects(
      compactVerify(
        replaceSignature(jws, Buffer.concat([mldsaSignature, rawSignature])),
        publicKey,
      ),
      errorLike({ code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED' }),
    )
  })

  testComposite(`raw composite public key and seed (${alg})`, async () => {
    const rawPublic = Buffer.from(publicJwk.pub!, 'base64url')
    const rawSeed = Buffer.from(priv!, 'base64url')
    const publicKey = await importRawPublic(rawPublic, alg)
    const privateKey = await importRawSeed(rawSeed, alg)

    assert.strictEqual(publicKey.extractable, true)
    assert.strictEqual(privateKey.extractable, false)
    assert.deepStrictEqual(await exportJWK(publicKey), publicJwk)
    assert.deepStrictEqual(
      await exportJWK(await importRawSeed(rawSeed, alg, { extractable: true })),
      { ...publicJwk, priv },
    )

    const { payload, protectedHeader } = await compactVerify(jws, publicKey)
    const signed = await new CompactSign(payload)
      .setProtectedHeader(protectedHeader)
      .sign(privateKey)
    assert.deepStrictEqual((await compactVerify(signed, publicKey)).payload, payload)
  })

  testComposite(`both composite components must verify (${alg})`, async () => {
    const publicKey = await importJWK(publicJwk)
    const signature = Buffer.from(jws.split('.')[2], 'base64url')
    for (const offset of [0, signature.length - 1]) {
      const tampered = Buffer.from(signature)
      tampered[offset] ^= 1
      await assert.rejects(
        compactVerify(replaceSignature(jws, tampered), publicKey),
        errorLike({
          code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
        }),
      )
    }
    for (const truncated of [
      signature.subarray(0, mldsaSignatureLength),
      signature.subarray(0, -1),
    ]) {
      await assert.rejects(
        compactVerify(replaceSignature(jws, truncated), publicKey),
        errorLike({
          code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
        }),
      )
    }
    await assert.rejects(
      compactVerify(replaceSignature(jws, Buffer.concat([signature, Buffer.of(0)])), publicKey),
      errorLike({ code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED' }),
    )
  })

  testComposite(`invalid composite key lengths (${alg})`, async () => {
    for (const [parameter, importRaw] of [
      ['pub', importRawPublic],
      ['priv', importRawSeed],
    ] as const) {
      const bytes = Buffer.from(jwk[parameter]!, 'base64url')
      for (const invalid of [bytes.subarray(0, -1), Buffer.concat([bytes, Buffer.of(0)])]) {
        await assert.rejects(
          importJWK({ ...jwk, [parameter]: invalid.toString('base64url') }),
          TypeError,
        )
        await assert.rejects(importRaw(invalid, alg), TypeError)
      }
    }
  })

  testComposite(`invalid composite EC key encodings (${alg})`, async () => {
    const publicBytes = Buffer.from(jwk.pub!, 'base64url')
    const privateBytes = Buffer.from(priv!, 'base64url')
    const pointOffset = publicBytes.length - coordinateLength * 2 - 1
    for (const prefix of [0, 2, 3]) {
      const invalid = Buffer.from(publicBytes)
      invalid[pointOffset] = prefix
      await assert.rejects(
        importJWK({ ...publicJwk, pub: invalid.toString('base64url') }),
        TypeError,
      )
    }

    // The former coordinate concatenation and private scalar encodings are no longer valid.
    const coordinates = Buffer.concat([
      publicBytes.subarray(0, pointOffset),
      publicBytes.subarray(pointOffset + 1),
    ])
    await assert.rejects(
      importJWK({ ...publicJwk, pub: coordinates.toString('base64url') }),
      TypeError,
    )
    const rawPrivateKey = Buffer.concat([
      privateBytes.subarray(0, 32),
      privateBytes.subarray(39, 39 + coordinateLength),
    ])
    await assert.rejects(
      importJWK({ ...jwk, priv: rawPrivateKey.toString('base64url') }),
      TypeError,
    )

    // The draft requires rejecting the optional publicKey field, even in a valid ECPrivateKey.
    const point = publicBytes.subarray(pointOffset)
    const body = Buffer.concat([
      privateBytes.subarray(34),
      Buffer.of(0xa1, point.length + 3, 0x03, point.length + 1, 0),
      point,
    ])
    const withPublicKey = Buffer.concat([
      body.length < 128 ? Buffer.of(0x30, body.length) : Buffer.of(0x30, 0x81, body.length),
      body,
    ])
    assert.doesNotThrow(() => createPrivateKey({ key: withPublicKey, format: 'der', type: 'sec1' }))
    await assert.rejects(
      importJWK({
        ...jwk,
        priv: Buffer.concat([privateBytes.subarray(0, 32), withPublicKey]).toString('base64url'),
      }),
      TypeError,
    )

    const invalid = Buffer.from(privateBytes)
    invalid[invalid.length - 1] ^= 1 // Wrong curve OID.
    await assert.rejects(importJWK({ ...jwk, priv: invalid.toString('base64url') }), TypeError)
  })

  testComposite(`noncanonical composite ECDSA signatures (${alg})`, async () => {
    const publicKey = await importJWK(publicJwk)
    const signature = Buffer.from(jws.split('.')[2], 'base64url')
    const mldsaSignature = signature.subarray(0, mldsaSignatureLength)
    const der = signature.subarray(mldsaSignatureLength)
    const r = der.subarray(4, 4 + der[3])
    const s = der.subarray(6 + r.length)
    const sequence = (r: Uint8Array, s: Uint8Array) =>
      Buffer.concat([
        Buffer.of(0x30, 4 + r.length + s.length, 2, r.length),
        r,
        Buffer.of(2, s.length),
        s,
      ])

    const malformed = [
      sequence(Buffer.concat([Buffer.of(0), r]), s),
      sequence(r, Buffer.concat([Buffer.of(0), s])),
      sequence(Buffer.of(0), s),
      sequence(r, Buffer.of(0)),
      Buffer.concat([Buffer.of(0x30, 0x81, der[1]), der.subarray(2)]),
    ]
    for (const invalid of malformed) {
      await assert.rejects(
        compactVerify(replaceSignature(jws, Buffer.concat([mldsaSignature, invalid])), publicKey),
        errorLike({ code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED' }),
      )
    }
  })
}

// Valid ECDSA signatures over the Appendix A.1 representative using d = 1 and the
// indicated nonces. OpenSSL verifies these independently, including short r or s integers.
testComposite('short composite ECDSA integers', async () => {
  const { input, output } = vectors.find(({ input }) => input.alg === representativeAlgorithm)!
  const { priv, ...publicJwk } = input.key
  const publicKey = await importJWK(publicJwk)
  const ecPrivateKey = createPrivateKey({
    key: Buffer.from(priv!, 'base64url').subarray(32),
    format: 'der',
    type: 'sec1',
  })
  const [, mldsaSignatureLength, representative] = algorithms[representativeAlgorithm]
  const messageRepresentative = Buffer.from(representative, 'hex')
  const mldsaSignature = Buffer.from(output.compact.split('.')[2], 'base64url').subarray(
    0,
    mldsaSignatureLength,
  )
  for (const signature of [
    // k = 167 (short s), k = 197 (short r)
    '306302302be4287639f41d712c21b43a45157577708fc12b0f323179d73640d2e2747224f95f971c9d25ef6b395fee57a7c85a19022f7fe47c91e57f4789a885cc9178ac77077d6c45e5e4c4fe333e06e5724a83b5c5812a508aa21611ea566cfe6c186be9',
    '3064022f4d104b26ee5671f72c10c986841d3e65d285e2516161b7baa341b12631b9e32b6f0d5896d8431c51d5d93a37cbc90e023100b621941636b5862d0dc430eb3813b0f0f566c371768ce4507fd02c09e5335ca30960e6bb7baa492e444384716570c0f8',
  ]) {
    const der = Buffer.from(signature, 'hex')
    assert.strictEqual(verify('sha384', messageRepresentative, ecPrivateKey, der), true)
    await assert.doesNotReject(
      compactVerify(
        replaceSignature(output.compact, Buffer.concat([mldsaSignature, der])),
        publicKey,
      ),
    )
  }
})

for (const [alg, testComposite] of algorithmTests) {
  testComposite(`composite JWS roundtrip (${alg})`, async () => {
    const payload = encoder.encode(`payload for ${alg}`)
    const { privateKey, publicKey } = await generateKeyPair(alg, { extractable: true })
    const jws = await new CompactSign(payload).setProtectedHeader({ alg }).sign(privateKey)

    const { payload: verified } = await compactVerify(jws, publicKey, { algorithms: [alg] })
    assert.strictEqual(decoder.decode(verified), `payload for ${alg}`)

    await assert.rejects(
      compactVerify(tamper(jws), publicKey),
      errorLike({
        code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
      }),
    )

    const publicJwk = await exportJWK(publicKey)
    const privateJwk = await exportJWK(privateKey)
    assert.partialDeepStrictEqual(publicJwk, { kty: 'AKP', alg })
    assert.partialDeepStrictEqual(privateJwk, { kty: 'AKP', alg })
    assert.strictEqual('priv' in publicJwk, false)
    assert.strictEqual('priv' in privateJwk, true)
    for (const jwk of [publicJwk, privateJwk]) {
      assert.strictEqual('ext' in jwk, false)
      assert.strictEqual('key_ops' in jwk, false)
      assert.strictEqual('use' in jwk, false)
    }

    const importedPublic = await importJWK(publicJwk)
    const importedPrivate = await importJWK(privateJwk)
    const importedJws = await new CompactSign(payload)
      .setProtectedHeader({ alg })
      .sign(importedPrivate)

    await assert.doesNotReject(compactVerify(importedJws, importedPublic))
    await assert.doesNotReject(compactVerify(importedJws, publicKey))

    const jwks = createLocalJWKSet({ keys: [publicJwk] })
    await assert.doesNotReject(compactVerify(jws, jwks))
  })

  testComposite(`non-extractable composite JWS roundtrip (${alg})`, async () => {
    const payload = encoder.encode(`payload for ${alg}`)
    const { privateKey, publicKey } = await generateKeyPair(alg)
    assert.strictEqual(privateKey.extractable, false)
    assert.strictEqual(publicKey.extractable, true)
    await assert.rejects(
      exportJWK(privateKey),
      errorLike({
        message: 'non-extractable CryptoKey cannot be exported as a JWK',
      }),
    )

    const jws = await new CompactSign(payload).setProtectedHeader({ alg }).sign(privateKey)
    const { payload: verified } = await compactVerify(jws, publicKey)
    assert.deepStrictEqual(verified, payload)

    const publicJwk = await exportJWK(publicKey)
    assert.partialDeepStrictEqual(publicJwk, { kty: 'AKP', alg })
    assert.strictEqual('priv' in publicJwk, false)
    await assert.doesNotReject(compactVerify(jws, await importJWK(publicJwk)))
  })
}

testComposite('composite JWT roundtrip', async () => {
  const alg = representativeAlgorithm
  const { privateKey, publicKey } = await generateKeyPair(alg)
  const jwt = await new SignJWT({ sub: 'alice' }).setProtectedHeader({ alg }).sign(privateKey)
  const { payload } = await jwtVerify(jwt, publicKey, { algorithms: [alg] })

  assert.strictEqual(payload.sub, 'alice')
})

testComposite('composite key generation snapshots the extractable option', async () => {
  let reads = 0
  const { privateKey, publicKey } = await generateKeyPair(vectors[0].input.alg, {
    get extractable() {
      return reads++ === 0 ? false : true
    },
  })

  assert.strictEqual(reads, 1)
  assert.strictEqual(privateKey.extractable, false)
  assert.strictEqual(publicKey.extractable, true)
})

test('composite key generation extractable must be a boolean', async () => {
  await assert.rejects(
    generateKeyPair(vectors[0].input.alg, { extractable: 'false' as never }),
    (error) => {
      assert.ok(error instanceof TypeError)
      assert.strictEqual(error.message, '"extractable" option must be a boolean')
      return true
    },
  )
})

testComposite('composite JWK imports snapshot and honor the extractable option', async () => {
  const jwk = vectors[0].input.key
  const { priv, ...publicJwk } = jwk
  for (const key of [publicJwk, jwk]) {
    for (const extractable of [true, false]) {
      let reads = 0
      const imported = await importJWK({ ...key, ext: !extractable }, undefined, {
        get extractable() {
          return reads++ === 0 ? extractable : !extractable
        },
      })

      assert.strictEqual(reads, 1)
      assert.ok('extractable' in imported)
      assert.strictEqual(imported.extractable, extractable)
    }
  }
})

test('composite JWK imports validate metadata', async () => {
  const jwk = vectors[0].input.key
  for (const metadata of [
    { ext: 'false' },
    { key_ops: 'sign' },
    { key_ops: ['sign', 1] },
    { key_ops: ['sign', 'sign'] },
  ]) {
    await assert.rejects(importJWK({ ...jwk, ...metadata } as JWK), TypeError)
  }
  await assert.rejects(importJWK(jwk, undefined, { extractable: 'false' as never }), (error) => {
    assert.ok(error instanceof TypeError)
    assert.strictEqual(error.message, '"extractable" option must be a boolean')
    return true
  })
})

testComposite('non-extractable composite private keys do not expose key material', async () => {
  const alg = representativeAlgorithm
  const { privateKey } = await generateKeyPair(alg)

  assert.deepStrictEqual(Object.keys(privateKey), ['type', 'extractable', 'algorithm', 'usages'])
  assert.deepStrictEqual(Object.getOwnPropertyNames(privateKey), [
    'type',
    'extractable',
    'algorithm',
    'usages',
  ])
  assert.strictEqual('jwk' in privateKey, false)
  assert.strictEqual('components' in privateKey, false)
  assert.strictEqual(privateKey.extractable, false)
  await assert.rejects(
    exportJWK(privateKey),
    errorLike({
      message: 'non-extractable CryptoKey cannot be exported as a JWK',
    }),
  )
})

testComposite(
  'imported non-extractable composite private JWKs do not expose key material',
  async () => {
    const alg = representativeAlgorithm
    const generated = await generateKeyPair(alg, { extractable: true })
    const jwk = await exportJWK(generated.privateKey)
    const privateKey = await importJWK({ ...jwk, ext: false })

    assert.deepStrictEqual(Object.keys(privateKey), ['type', 'extractable', 'algorithm', 'usages'])
    assert.strictEqual('jwk' in privateKey, false)
    assert.strictEqual('components' in privateKey, false)
    await assert.rejects(
      exportJWK(privateKey),
      errorLike({
        message: 'non-extractable CryptoKey cannot be exported as a JWK',
      }),
    )

    const jws = await new CompactSign(encoder.encode('payload'))
      .setProtectedHeader({ alg })
      .sign(privateKey)
    await assert.doesNotReject(compactVerify(jws, generated.publicKey))
  },
)

testComposite('imported non-extractable composite public JWKs cannot be exported', async () => {
  const alg = representativeAlgorithm
  const generated = await generateKeyPair(alg, { extractable: true })
  const jwk = await exportJWK(generated.publicKey)
  const publicKey = await importJWK({ ...jwk, ext: false })

  assert.deepStrictEqual(Object.keys(publicKey), ['type', 'extractable', 'algorithm', 'usages'])
  assert.strictEqual('jwk' in publicKey, false)
  assert.strictEqual('components' in publicKey, false)
  await assert.rejects(
    exportJWK(publicKey),
    errorLike({
      message: 'non-extractable CryptoKey cannot be exported as a JWK',
    }),
  )

  const jws = await new CompactSign(encoder.encode('payload'))
    .setProtectedHeader({ alg })
    .sign(generated.privateKey)
  await assert.doesNotReject(compactVerify(jws, publicKey))
})

for (const alg of [
  'ML-DSA-44-ES256',
  'ML-DSA-44-Ed25519',
  'ML-DSA-65-ES256',
  'ML-DSA-65-Ed25519',
  'ML-DSA-87-Ed448',
]) {
  test(`unsupported composite signature algorithm (${alg})`, async () => {
    await assert.rejects(
      generateKeyPair(alg),
      errorLike({
        message: 'Invalid or unsupported "alg" (Algorithm) value',
      }),
    )
  })
}
