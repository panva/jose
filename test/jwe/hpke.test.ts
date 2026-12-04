import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AEAD_AES_256_GCM,
  CipherSuite,
  KDF_SHAKE256,
  KEM_MLKEM768_X25519,
  KEM_ML_KEM_768,
  KEM_ML_KEM_1024,
} from 'hpke'
import { errorLike } from '../_errors.js'

import {
  CompactEncrypt,
  FlattenedEncrypt,
  GeneralEncrypt,
  base64url,
  compactDecrypt,
  flattenedDecrypt,
  generalDecrypt,
  EncryptJWT,
  jwtDecrypt,
  generateKeyPair,
  generateSecret,
  exportJWK,
  exportPKCS8,
  exportSPKI,
  importJWK,
  importPKCS8,
  importSPKI,
} from '../../src/index.js'

import type { FlattenedJWE, JWEHeaderParameters } from '../../src/index.js'

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const plaintext = encoder.encode('HPKE JWE')
const aad = encoder.encode('additional authenticated data')

const algorithms = ['HPKE-9', 'HPKE-12', 'HPKE-13'] as const
const keyEncryptionAlgorithms = [
  ['HPKE-9-KE', 'HPKE-9', KEM_MLKEM768_X25519, 1120],
  ['HPKE-12-KE', 'HPKE-12', KEM_ML_KEM_768, 1088],
  ['HPKE-13-KE', 'HPKE-13', KEM_ML_KEM_1024, 1568],
] as const

const supported = new Map<string, boolean>()
const jwkSupported = new Map<string, boolean>()

async function isSupported(alg: string) {
  if (supported.has(alg)) {
    return supported.get(alg)!
  }

  try {
    await generateKeyPair(alg)
    await crypto.subtle.digest(
      { name: 'cSHAKE256', outputLength: 256 } as AlgorithmIdentifier,
      new Uint8Array(),
    )
    supported.set(alg, true)
  } catch {
    supported.set(alg, false)
  }

  return supported.get(alg)!
}

async function isJWKSupported(alg: string) {
  if (jwkSupported.has(alg)) {
    return jwkSupported.get(alg)!
  }

  try {
    const { publicKey, privateKey } = await generateKeyPair(alg, { extractable: true })
    await importJWK(await exportJWK(publicKey))
    await importJWK(await exportJWK(privateKey))
    jwkSupported.set(alg, true)
  } catch {
    jwkSupported.set(alg, false)
  }

  return jwkSupported.get(alg)!
}

async function firstSupported(...algs: string[]) {
  for (const alg of algs) {
    if (await isSupported(alg)) {
      return alg
    }
  }
  return undefined
}

function protectedHeader(jwe: Pick<FlattenedJWE, 'protected'>): JWEHeaderParameters {
  return JSON.parse(decoder.decode(base64url.decode(jwe.protected!)))
}

function setProtectedHeader(jwe: FlattenedJWE, header: JWEHeaderParameters): FlattenedJWE {
  return { ...jwe, protected: base64url.encode(JSON.stringify(header)) }
}

function tamper(input: string): string {
  const bytes = base64url.decode(input)
  bytes[0]! ^= 0x01
  return base64url.encode(bytes)
}

test('HPKE Integrated Encryption round trips compact and flattened JWEs', async (t) => {
  for (const alg of algorithms) {
    if (!(await isSupported(alg))) {
      t.diagnostic(`${alg} unsupported in this runtime`)
      continue
    }

    const { publicKey, privateKey } = await generateKeyPair(alg)

    const flattened = await new FlattenedEncrypt(plaintext)
      .setProtectedHeader({ alg })
      .setAdditionalAuthenticatedData(aad)
      .encrypt(publicKey)

    assert.deepStrictEqual(protectedHeader(flattened), { alg })
    assert.ok(flattened.encrypted_key)
    assert.strictEqual('iv' in flattened, false)
    assert.strictEqual('tag' in flattened, false)

    const flattenedResult = await flattenedDecrypt(flattened, privateKey, {
      keyManagementAlgorithms: [alg],
    })
    assert.deepStrictEqual(flattenedResult.plaintext, plaintext)
    assert.deepStrictEqual(flattenedResult.additionalAuthenticatedData, aad)

    const compact = await new CompactEncrypt(plaintext)
      .setProtectedHeader({ alg })
      .encrypt(publicKey)
    const [encodedHeader, encryptedKey, iv, ciphertext, tag] = compact.split('.')
    assert.ok(encodedHeader)
    assert.ok(encryptedKey)
    assert.strictEqual(iv, '')
    assert.ok(ciphertext)
    assert.strictEqual(tag, '')

    const compactResult = await compactDecrypt(compact, privateKey, {
      keyManagementAlgorithms: [alg],
    })
    assert.deepStrictEqual(compactResult.plaintext, plaintext)
    assert.deepStrictEqual(compactResult.protectedHeader, { alg })

    const jwt = await new EncryptJWT({ sub: alg }).setProtectedHeader({ alg }).encrypt(publicKey)
    assert.deepStrictEqual((await jwtDecrypt(jwt, privateKey)).payload, { sub: alg })
  }
})

test('HPKE Integrated Encryption supports one General JWE recipient', async (t) => {
  for (const alg of algorithms) {
    if (!(await isSupported(alg))) {
      t.diagnostic(`${alg} unsupported in this runtime`)
      continue
    }

    const { publicKey, privateKey } = await generateKeyPair(alg)
    const jwe = await new GeneralEncrypt(plaintext)
      .setProtectedHeader({ alg })
      .addRecipient(publicKey)
      .encrypt()

    assert.strictEqual('iv' in jwe, false)
    assert.strictEqual('tag' in jwe, false)
    assert.ok(jwe.recipients[0].encrypted_key)

    const { plaintext: decrypted } = await generalDecrypt(jwe, privateKey, {
      keyManagementAlgorithms: [alg],
    })
    assert.deepStrictEqual(decrypted, plaintext)
  }
})

test('HPKE Integrated Encryption rejects encryption to multiple recipients', async (t) => {
  const alg = await firstSupported(...algorithms)
  if (!alg) {
    t.diagnostic('no HPKE Integrated Encryption algorithm supported in this runtime')
    return
  }

  const { publicKey } = await generateKeyPair(alg)

  await assert.rejects(
    new GeneralEncrypt(plaintext)
      .setProtectedHeader({ alg })
      .addRecipient(publicKey)
      .addRecipient(publicKey)
      .encrypt(),
    errorLike({
      code: 'ERR_JWE_INVALID',
      message: `"${alg}" alg may only have a single recipient`,
    }),
  )
})

test('HPKE Integrated Encryption rejects decryption with multiple recipients', async (t) => {
  const alg = await firstSupported(...algorithms)
  if (!alg) {
    t.diagnostic('no HPKE Integrated Encryption algorithm supported in this runtime')
    return
  }

  const { publicKey, privateKey } = await generateKeyPair(alg)
  const flattened = await new FlattenedEncrypt(plaintext)
    .setProtectedHeader({ alg })
    .encrypt(publicKey)

  await assert.rejects(
    generalDecrypt(
      {
        ciphertext: flattened.ciphertext,
        protected: flattened.protected,
        recipients: [
          { encrypted_key: flattened.encrypted_key },
          { encrypted_key: tamper(flattened.encrypted_key!) },
        ],
      },
      privateKey,
      { keyManagementAlgorithms: [alg] },
    ),
    errorLike({
      code: 'ERR_JWE_INVALID',
      message: `"${alg}" alg may only have a single recipient`,
    }),
  )
})

test('HPKE Integrated Encryption validates JWE Header Parameters', async (t) => {
  const alg = await firstSupported(...algorithms)
  if (!alg) {
    t.diagnostic('no HPKE Integrated Encryption algorithm supported in this runtime')
    return
  }

  const { publicKey, privateKey } = await generateKeyPair(alg)
  const jwe = await new FlattenedEncrypt(plaintext).setProtectedHeader({ alg }).encrypt(publicKey)

  await assert.rejects(
    new FlattenedEncrypt(plaintext).setUnprotectedHeader({ alg }).encrypt(publicKey),
    errorLike({
      code: 'ERR_JWE_INVALID',
      message: 'JWE "alg" (Algorithm) Header Parameter MUST be in a protected header.',
    }),
  )

  await assert.rejects(
    new FlattenedEncrypt(plaintext).setProtectedHeader({ alg, enc: 'A128GCM' }).encrypt(publicKey),
    errorLike({
      code: 'ERR_JWE_INVALID',
      message:
        'JWE "enc" (Encryption Algorithm) Header Parameter must not be present for integrated encryption',
    }),
  )

  await assert.rejects(
    new FlattenedEncrypt(plaintext).setProtectedHeader({ alg, ek: '' }).encrypt(publicKey),
    errorLike({
      code: 'ERR_JWE_INVALID',
      message: 'JWE "ek" Header Parameter must not be present',
    }),
  )

  await assert.rejects(
    new FlattenedEncrypt(plaintext).setProtectedHeader({ alg, psk_id: '' }).encrypt(publicKey),
    errorLike({
      code: 'ERR_JOSE_NOT_SUPPORTED',
      message: 'JWE HPKE PSK mode is not supported',
    }),
  )

  await assert.rejects(
    new FlattenedEncrypt(plaintext)
      .setProtectedHeader({ alg })
      .setContentEncryptionKey(new Uint8Array(16))
      .encrypt(publicKey),
    (error) => {
      assert.ok(error instanceof TypeError)
      assert.strictEqual(
        error.message,
        `setContentEncryptionKey cannot be called with JWE "alg" (Algorithm) Header ${alg}`,
      )
      return true
    },
  )

  await assert.rejects(
    new FlattenedEncrypt(plaintext)
      .setProtectedHeader({ alg })
      .setInitializationVector(new Uint8Array(12))
      .encrypt(publicKey),
    (error) => {
      assert.ok(error instanceof TypeError)
      assert.strictEqual(
        error.message,
        `setInitializationVector cannot be called with JWE "alg" (Algorithm) Header ${alg}`,
      )
      return true
    },
  )

  await assert.rejects(
    flattenedDecrypt(setProtectedHeader(jwe, { alg, enc: 'A128GCM' }), privateKey),
    errorLike({
      code: 'ERR_JWE_INVALID',
      message:
        'JWE "enc" (Encryption Algorithm) Header Parameter must not be present for integrated encryption',
    }),
  )

  await assert.rejects(
    flattenedDecrypt(setProtectedHeader(jwe, { alg, ek: '' }), privateKey),
    errorLike({
      code: 'ERR_JWE_INVALID',
      message: 'JWE "ek" Header Parameter must not be present',
    }),
  )

  await assert.rejects(
    flattenedDecrypt(setProtectedHeader(jwe, { alg, psk_id: '' }), privateKey),
    errorLike({
      code: 'ERR_JOSE_NOT_SUPPORTED',
      message: 'JWE HPKE PSK mode is not supported',
    }),
  )

  await assert.rejects(
    flattenedDecrypt({ ...jwe, encrypted_key: undefined }, privateKey),
    errorLike({
      code: 'ERR_JWE_DECRYPTION_FAILED',
      message: 'decryption operation failed',
    }),
  )

  await assert.rejects(
    flattenedDecrypt({ ...jwe, ciphertext: tamper(jwe.ciphertext) }, privateKey),
    errorLike({
      code: 'ERR_JWE_DECRYPTION_FAILED',
      message: 'decryption operation failed',
    }),
  )

  await assert.rejects(
    flattenedDecrypt({ ...jwe, encrypted_key: tamper(jwe.encrypted_key!) }, privateKey),
    errorLike({
      code: 'ERR_JWE_DECRYPTION_FAILED',
      message: 'decryption operation failed',
    }),
  )

  await assert.rejects(
    flattenedDecrypt(jwe, privateKey, { keyManagementAlgorithms: ['RSA-OAEP'] }),
    errorLike({
      code: 'ERR_JOSE_ALG_NOT_ALLOWED',
      message: '"alg" (Algorithm) Header Parameter value not allowed',
    }),
  )

  await assert.doesNotReject(flattenedDecrypt(jwe, privateKey, { contentEncryptionAlgorithms: [] }))
})

test('HPKE Integrated Encryption imports and exports AKP JWKs', async (t) => {
  for (const alg of algorithms) {
    if (!(await isSupported(alg)) || !(await isJWKSupported(alg))) {
      t.diagnostic(`${alg} JWK import/export unsupported in this runtime`)
      continue
    }

    const { publicKey, privateKey } = await generateKeyPair(alg, { extractable: true })
    const publicJwk = await exportJWK(publicKey)
    const privateJwk = await exportJWK(privateKey)

    assert.strictEqual(publicJwk.kty, 'AKP')
    assert.strictEqual(publicJwk.alg, alg)
    assert.ok(publicJwk.pub)
    assert.strictEqual('priv' in publicJwk, false)

    assert.strictEqual(privateJwk.kty, 'AKP')
    assert.strictEqual(privateJwk.alg, alg)
    assert.strictEqual(privateJwk.pub, publicJwk.pub)
    assert.ok(privateJwk.priv)

    const importedPublicKey = await importJWK(publicJwk)
    const importedPrivateKey = await importJWK(privateJwk)
    const jwe = await new FlattenedEncrypt(plaintext)
      .setProtectedHeader({ alg })
      .encrypt(importedPublicKey)

    const { plaintext: decrypted } = await flattenedDecrypt(jwe, importedPrivateKey, {
      keyManagementAlgorithms: [alg],
    })
    assert.deepStrictEqual(decrypted, plaintext)
  }
})

test('HPKE Key Encryption round trips compact and flattened JWEs', async (t) => {
  const enc = 'A256GCM'
  for (const [alg, integratedAlg, , encapsulatedSecretLength] of keyEncryptionAlgorithms) {
    if (!(await isSupported(integratedAlg))) {
      t.diagnostic(`${alg} unsupported in this runtime`)
      continue
    }

    const { publicKey, privateKey } = await generateKeyPair(alg)
    const options = { keyManagementAlgorithms: [alg], contentEncryptionAlgorithms: [enc] }
    const flattened = await new FlattenedEncrypt(plaintext)
      .setProtectedHeader({ alg, enc })
      .setAdditionalAuthenticatedData(aad)
      .encrypt(publicKey)

    assert.strictEqual(
      base64url.decode(protectedHeader(flattened).ek!).length,
      encapsulatedSecretLength,
    )
    assert.strictEqual(base64url.decode(flattened.encrypted_key!).length, 48)
    assert.strictEqual(base64url.decode(flattened.iv!).length, 12)
    assert.strictEqual(base64url.decode(flattened.tag!).length, 16)
    const flattenedResult = await flattenedDecrypt(flattened, privateKey, options)
    assert.deepStrictEqual(flattenedResult.plaintext, plaintext)
    assert.deepStrictEqual(flattenedResult.additionalAuthenticatedData, aad)

    const compact = await new CompactEncrypt(plaintext)
      .setProtectedHeader({ alg, enc })
      .encrypt(publicKey)
    const compactResult = await compactDecrypt(compact, privateKey, options)
    assert.deepStrictEqual(compactResult.plaintext, plaintext)
    assert.strictEqual(compactResult.protectedHeader.enc, enc)
    assert.strictEqual(
      base64url.decode(compactResult.protectedHeader.ek!).length,
      encapsulatedSecretLength,
    )
  }
})

test('HPKE keys created by jose are bound to their JOSE algorithm', async (t) => {
  for (const [alg, integratedAlg] of keyEncryptionAlgorithms) {
    if (!(await isSupported(integratedAlg))) {
      t.diagnostic(`${alg} unsupported in this runtime`)
      continue
    }

    const integratedHeader = { alg: integratedAlg }
    const keyEncryptionHeader = { alg, enc: 'A256GCM' }
    const integratedPair = await generateKeyPair(integratedAlg, { extractable: true })
    const keyEncryptionPair = await generateKeyPair(alg, { extractable: true })
    const integratedJwe = await new CompactEncrypt(plaintext)
      .setProtectedHeader(integratedHeader)
      .encrypt(integratedPair.publicKey)
    const keyEncryptionJwe = await new CompactEncrypt(plaintext)
      .setProtectedHeader(keyEncryptionHeader)
      .encrypt(keyEncryptionPair.publicKey)

    const canImportJWK = await isJWKSupported(integratedAlg)
    for (const [pair, otherHeader, otherJwe] of [
      [integratedPair, keyEncryptionHeader, keyEncryptionJwe],
      [keyEncryptionPair, integratedHeader, integratedJwe],
    ] as const) {
      const keyPairs = [pair]
      if (canImportJWK) {
        keyPairs.push({
          publicKey: await importJWK(await exportJWK(pair.publicKey)),
          privateKey: await importJWK(await exportJWK(pair.privateKey)),
        })
      }

      const expected = errorLike({
        name: 'TypeError',
        message: `Invalid key for this operation, its algorithm must be "${otherHeader.alg}"`,
      })
      for (const { publicKey, privateKey } of keyPairs) {
        await assert.rejects(
          new CompactEncrypt(plaintext).setProtectedHeader(otherHeader).encrypt(publicKey),
          expected,
        )
        await assert.rejects(compactDecrypt(otherJwe, privateKey), expected)
      }
    }
  }
})

test('Native Web Crypto HPKE keys can use both Key Management Modes', async (t) => {
  for (const [alg, integratedAlg] of keyEncryptionAlgorithms) {
    if (!(await isSupported(integratedAlg))) {
      t.diagnostic(`${alg} unsupported in this runtime`)
      continue
    }

    const { publicKey: generatedPublicKey } = await generateKeyPair(integratedAlg)
    const { publicKey, privateKey } = (await crypto.subtle.generateKey(
      generatedPublicKey.algorithm,
      true,
      ['encapsulateBits', 'decapsulateBits'] as KeyUsage[],
    )) as CryptoKeyPair

    for (const header of [{ alg: integratedAlg }, { alg, enc: 'A256GCM' }]) {
      const jwe = await new CompactEncrypt(plaintext).setProtectedHeader(header).encrypt(publicKey)
      assert.deepStrictEqual((await compactDecrypt(jwe, privateKey)).plaintext, plaintext)
    }
    if (await isJWKSupported(integratedAlg)) {
      assert.strictEqual((await exportJWK(publicKey)).alg, integratedAlg)
      assert.strictEqual((await exportJWK(privateKey)).alg, integratedAlg)
    }
  }
})

test('HPKE Key Encryption interoperates with the HPKE single-shot API', async (t) => {
  const enc = 'A128GCM'
  // draft-ietf-jose-hpke-encrypt-22, Section 6.1: Recipient_structure with empty recipient_extra_info.
  const recipientStructure = Uint8Array.of(
    ...encoder.encode('JOSE-HPKE rcpt'),
    255,
    ...encoder.encode(enc),
    255,
  )
  for (const [alg, integratedAlg, kem] of keyEncryptionAlgorithms) {
    if (!(await isSupported(integratedAlg))) {
      t.diagnostic(`${alg} unsupported in this runtime`)
      continue
    }

    const suite = new CipherSuite(kem, KDF_SHAKE256, AEAD_AES_256_GCM)
    const { publicKey, privateKey } = await generateKeyPair(alg, { extractable: true })
    const cek = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const encodedProtected = base64url.encode(JSON.stringify({ alg, enc }))
    // The JWE Encrypted Key is the HPKE ciphertext of the CEK.
    const { encapsulatedSecret, ciphertext: jweEncryptedKey } = await suite.Seal(publicKey, cek, {
      info: recipientStructure,
    })
    const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
    const ciphertextAndTag = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: encoder.encode(encodedProtected) },
        aesKey,
        plaintext,
      ),
    )
    const independentlyEncrypted = {
      protected: encodedProtected,
      header: { ek: base64url.encode(encapsulatedSecret) },
      encrypted_key: base64url.encode(jweEncryptedKey),
      iv: base64url.encode(iv),
      ciphertext: base64url.encode(ciphertextAndTag.subarray(0, -16)),
      tag: base64url.encode(ciphertextAndTag.subarray(-16)),
    }
    assert.deepStrictEqual(
      (await flattenedDecrypt(independentlyEncrypted, privateKey)).plaintext,
      plaintext,
    )

    const encrypted = await new FlattenedEncrypt(plaintext)
      .setProtectedHeader({ alg, enc })
      .setContentEncryptionKey(cek)
      .encrypt(publicKey)
    assert.deepStrictEqual(
      await suite.Open(
        privateKey,
        base64url.decode(protectedHeader(encrypted).ek!),
        base64url.decode(encrypted.encrypted_key!),
        { info: recipientStructure },
      ),
      cek,
    )
  }
})

test('HPKE Key Encryption uses per-recipient HPKE encapsulated secrets', async (t) => {
  if (!(await isSupported('HPKE-9')) || !(await isSupported('HPKE-12'))) {
    return t.skip('HPKE-9 and HPKE-12 are required in this runtime')
  }

  const enc = 'A256GCM'
  const firstAlg = 'HPKE-9-KE'
  const secondAlg = 'HPKE-12-KE'
  const [first, second] = await Promise.all([generateKeyPair(firstAlg), generateKeyPair(secondAlg)])
  const keyWrappingKey = await generateSecret('A256KW')
  const jwe = await new GeneralEncrypt(plaintext)
    .setProtectedHeader({ enc })
    .setAdditionalAuthenticatedData(aad)
    .addRecipient(first.publicKey)
    .setUnprotectedHeader({ alg: firstAlg })
    .addRecipient(second.publicKey)
    .setUnprotectedHeader({ alg: secondAlg })
    .addRecipient(keyWrappingKey)
    .setUnprotectedHeader({ alg: 'A256KW' })
    .encrypt()

  assert.deepStrictEqual(protectedHeader(jwe), { enc })
  assert.strictEqual(jwe.recipients.length, 3)
  for (const [index, alg, encapsulatedSecretLength] of [
    [0, firstAlg, 1120],
    [1, secondAlg, 1088],
  ] as const) {
    const recipient = jwe.recipients[index]
    assert.strictEqual(recipient.header?.alg, alg)
    assert.strictEqual(base64url.decode(recipient.header.ek!).length, encapsulatedSecretLength)
    assert.strictEqual(base64url.decode(recipient.encrypted_key!).length, 48)
  }
  assert.deepStrictEqual(jwe.recipients[2].header, { alg: 'A256KW' })

  for (const key of [first.privateKey, second.privateKey, keyWrappingKey]) {
    const result = await generalDecrypt(jwe, key)
    assert.deepStrictEqual(result.plaintext, plaintext)
    assert.deepStrictEqual(result.additionalAuthenticatedData, aad)
  }
})

test('HPKE Key Encryption rejects classical asymmetric General JWE recipients', async (t) => {
  const integratedAlg = await firstSupported(...algorithms)
  if (!integratedAlg) return t.skip('no HPKE algorithm supported in this runtime')

  const alg = `${integratedAlg}-KE`
  const enc = 'A256GCM'
  const { publicKey, privateKey } = await generateKeyPair(alg)
  const classicalAlg = 'ECDH-ES+A256KW'
  const { publicKey: classicalKey } = await generateKeyPair(classicalAlg, { crv: 'P-384' })
  await assert.rejects(
    new GeneralEncrypt(plaintext)
      .setProtectedHeader({ enc })
      .addRecipient(publicKey)
      .setUnprotectedHeader({ alg })
      .addRecipient(classicalKey)
      .setUnprotectedHeader({ alg: classicalAlg })
      .encrypt(),
    errorLike({ code: 'ERR_JWE_INVALID' }),
  )

  const keyWrappingKey = await generateSecret('A256KW')
  const jwe = await new GeneralEncrypt(plaintext)
    .setProtectedHeader({ enc })
    .addRecipient(publicKey)
    .setUnprotectedHeader({ alg })
    .addRecipient(keyWrappingKey)
    .setUnprotectedHeader({ alg: 'A256KW' })
    .encrypt()
  await assert.rejects(
    generalDecrypt(
      {
        ...jwe,
        recipients: [jwe.recipients[0], { ...jwe.recipients[1], header: { alg: 'RSA-OAEP-256' } }],
      },
      privateKey,
    ),
    errorLike({ code: 'ERR_JWE_INVALID' }),
  )
})

test('HPKE Key Encryption rejects a duplicate alg in any General JWE recipient', async (t) => {
  const integratedAlg = await firstSupported(...algorithms)
  if (!integratedAlg) return t.skip('no HPKE algorithm supported in this runtime')

  const alg = `${integratedAlg}-KE`
  const { publicKey, privateKey } = await generateKeyPair(alg)
  const jwe = await new GeneralEncrypt(plaintext)
    .setProtectedHeader({ alg, enc: 'A256GCM' })
    .addRecipient(publicKey)
    .addRecipient(publicKey)
    .encrypt()

  jwe.recipients[1].header!.alg = 'RSA-OAEP-256'
  await assert.rejects(generalDecrypt(jwe, privateKey), errorLike({ code: 'ERR_JWE_INVALID' }))
})

test('HPKE Key Encryption validates the JWE "ek" Header Parameter', async (t) => {
  const integratedAlg = await firstSupported(...algorithms)
  if (!integratedAlg) return t.skip('no HPKE algorithm supported in this runtime')

  const alg = `${integratedAlg}-KE`
  const enc = 'A256GCM'
  const { publicKey, privateKey } = await generateKeyPair(alg)
  const flattened = await new FlattenedEncrypt(plaintext)
    .setProtectedHeader({ alg, enc })
    .encrypt(publicKey)

  await assert.rejects(
    new FlattenedEncrypt(plaintext).setProtectedHeader({ alg }).encrypt(publicKey),
    errorLike({ code: 'ERR_JWE_INVALID' }),
  )
  await assert.rejects(
    new FlattenedEncrypt(plaintext)
      .setProtectedHeader({ alg, enc })
      .setUnprotectedHeader({ ek: 'AA' })
      .encrypt(publicKey),
    errorLike({ code: 'ERR_JWE_INVALID' }),
  )
  for (const header of [
    { alg, enc },
    { alg, enc, ek: 1 },
    { alg, enc, ek: '###' },
    { alg, enc, ek: 'AA' },
  ]) {
    await assert.rejects(
      flattenedDecrypt(setProtectedHeader(flattened, header as JWEHeaderParameters), privateKey),
      errorLike({ code: 'ERR_JWE_DECRYPTION_FAILED' }),
    )
  }
  await assert.rejects(
    flattenedDecrypt({ ...flattened, header: { ek: 'AA' } }, privateKey),
    errorLike({ code: 'ERR_JWE_INVALID' }),
  )
  const { ek } = protectedHeader(flattened)
  await assert.rejects(
    flattenedDecrypt(setProtectedHeader(flattened, { alg, enc, ek: tamper(ek!) }), privateKey),
    errorLike({ code: 'ERR_JWE_DECRYPTION_FAILED' }),
  )
})

test('HPKE Key Encryption preserves the AKP JWK algorithm', async (t) => {
  const enc = 'A256GCM'
  for (const [alg, integratedAlg] of keyEncryptionAlgorithms) {
    if (!(await isJWKSupported(integratedAlg))) {
      t.diagnostic(`${alg} JWK import/export unsupported in this runtime`)
      continue
    }

    const pair = await generateKeyPair(alg, { extractable: true })
    const publicJwk = await exportJWK(pair.publicKey)
    const privateJwk = await exportJWK(pair.privateKey)
    assert.strictEqual(publicJwk.kty, 'AKP')
    assert.strictEqual(publicJwk.alg, alg)
    assert.strictEqual(privateJwk.alg, alg)
    assert.strictEqual(privateJwk.pub, publicJwk.pub)
    const publicKey = await importJWK(publicJwk)
    const privateKey = await importJWK(privateJwk, alg, { extractable: true })
    assert.strictEqual((await exportJWK(publicKey)).alg, alg)
    assert.strictEqual((await exportJWK(privateKey)).alg, alg)

    const jwe = await new CompactEncrypt(plaintext)
      .setProtectedHeader({ alg, enc })
      .encrypt(publicKey)
    assert.deepStrictEqual((await compactDecrypt(jwe, privateKey)).plaintext, plaintext)
  }
})

test('HPKE Key Encryption preserves the algorithm when importing PEM keys', async (t) => {
  for (const [alg, integratedAlg] of keyEncryptionAlgorithms) {
    if (!(await isJWKSupported(integratedAlg))) {
      t.diagnostic(`${alg} JWK format unsupported in this runtime`)
      continue
    }

    const pair = await generateKeyPair(alg, { extractable: true })
    let spki: string, pkcs8: string
    try {
      spki = await exportSPKI(pair.publicKey)
      pkcs8 = await exportPKCS8(pair.privateKey)
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') throw error
      t.diagnostic(`${alg} PEM format unsupported in this runtime`)
      continue
    }

    const publicKey = await importSPKI(spki, alg)
    const privateKey = await importPKCS8(pkcs8, alg, { extractable: true })
    assert.strictEqual((await exportJWK(publicKey)).alg, alg)
    assert.strictEqual((await exportJWK(privateKey)).alg, alg)
  }
})
