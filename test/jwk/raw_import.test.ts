import assert from 'node:assert/strict'
import test from 'node:test'

import {
  CompactEncrypt,
  CompactSign,
  compactDecrypt,
  compactVerify,
  exportJWK,
  generateKeyPair,
  importRawPublic,
  importRawSeed,
} from '../../src/index.js'
import { errorLike } from '../_errors.js'

const plaintext = new TextEncoder().encode('raw key import')

async function exportRawKeyPair(alg: string) {
  try {
    const { publicKey, privateKey } = await generateKeyPair(alg, { extractable: true })
    return {
      rawPublic: new Uint8Array(await crypto.subtle.exportKey('raw-public' as 'raw', publicKey)),
      rawSeed: new Uint8Array(await crypto.subtle.exportKey('raw-seed' as 'raw', privateKey)),
    }
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') throw error
    return undefined
  }
}

test('importRawPublic imports elliptic-curve verification keys', async () => {
  for (const [alg, curve] of [
    ['ES256', 'P-256'],
    ['ES384', 'P-384'],
    ['ES512', 'P-521'],
    ['Ed25519', 'Ed25519'],
  ] as const) {
    const pair = await generateKeyPair(alg)
    const raw = await crypto.subtle.exportKey('raw', pair.publicKey)
    const bytes = new Uint8Array(raw.byteLength + 2)
    bytes.set(new Uint8Array(raw), 1)

    const publicKey = await importRawPublic(bytes.subarray(1, -1), alg)
    assert.strictEqual(publicKey.type, 'public')
    assert.strictEqual(publicKey.extractable, true)
    assert.strictEqual((await exportJWK(publicKey)).crv, curve)

    const jws = await new CompactSign(plaintext).setProtectedHeader({ alg }).sign(pair.privateKey)
    assert.deepStrictEqual((await compactVerify(jws, publicKey)).payload, plaintext)
  }
})

test('importRawPublic requires an explicit ECDH-ES curve', async () => {
  const enc = 'A128GCM'
  for (const [alg, crv] of [
    ['ECDH-ES', 'P-256'],
    ['ECDH-ES+A128KW', 'P-384'],
    ['ECDH-ES+A192KW', 'P-521'],
    ['ECDH-ES+A256KW', 'X25519'],
  ] as const) {
    const pair = await generateKeyPair(alg, { crv })
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
    const expected = errorLike({
      name: 'TypeError',
      message: `The "crv" option must be a non-empty string for ${alg}`,
    })
    await assert.rejects(importRawPublic(raw, alg), expected)
    await assert.rejects(importRawPublic(raw, alg, { crv: '' }), expected)

    const publicKey = await importRawPublic(raw, alg, { crv, extractable: false })
    assert.strictEqual(publicKey.extractable, false)

    const jwe = await new CompactEncrypt(plaintext)
      .setProtectedHeader({ alg, enc })
      .encrypt(publicKey)
    assert.deepStrictEqual((await compactDecrypt(jwe, pair.privateKey)).plaintext, plaintext)
  }
})

test('raw ML-DSA public keys and seeds can verify and sign', async (t) => {
  const alg = 'ML-DSA-44'
  const raw = await exportRawKeyPair(alg)
  if (!raw) return t.skip(`${alg} raw key formats unsupported in this runtime`)

  const publicKey = await importRawPublic(raw.rawPublic, alg)
  const privateKey = await importRawSeed(raw.rawSeed, alg)
  assert.strictEqual(privateKey.type, 'private')
  assert.strictEqual(privateKey.extractable, false)

  const jws = await new CompactSign(plaintext).setProtectedHeader({ alg }).sign(privateKey)
  assert.deepStrictEqual((await compactVerify(jws, publicKey)).payload, plaintext)
})

test('raw HPKE keys preserve the JOSE algorithm and work in its Key Management Mode', async (t) => {
  const subtle = crypto.subtle as SubtleCrypto & {
    encapsulateBits?: unknown
    decapsulateBits?: unknown
  }
  if (
    typeof subtle.encapsulateBits !== 'function' ||
    typeof subtle.decapsulateBits !== 'function'
  ) {
    return t.skip('Web Crypto KEM operations unsupported in this runtime')
  }

  for (const [alg, otherAlg] of [
    ['HPKE-9', 'HPKE-9-KE'],
    ['HPKE-9-KE', 'HPKE-9'],
    ['HPKE-12-KE', 'HPKE-12'],
  ] as const) {
    const raw = await exportRawKeyPair(alg)
    if (!raw) {
      t.diagnostic(`${alg} raw key formats unsupported in this runtime`)
      continue
    }

    const publicKey = await importRawPublic(raw.rawPublic, alg)
    const privateKey = await importRawSeed(raw.rawSeed, alg, { extractable: true })
    assert.strictEqual((await exportJWK(publicKey)).alg, alg)
    assert.strictEqual((await exportJWK(privateKey)).alg, alg)

    const header = alg.endsWith('-KE') ? { alg, enc: 'A128GCM' } : { alg }
    const otherHeader = otherAlg.endsWith('-KE')
      ? { alg: otherAlg, enc: 'A128GCM' }
      : { alg: otherAlg }
    const mismatch = errorLike({
      name: 'TypeError',
      message: `Invalid key for this operation, its algorithm must be "${otherAlg}"`,
    })
    await assert.rejects(
      new CompactEncrypt(plaintext).setProtectedHeader(otherHeader).encrypt(publicKey),
      mismatch,
    )

    try {
      await crypto.subtle.digest(
        { name: 'cSHAKE256', outputLength: 256 } as AlgorithmIdentifier,
        new Uint8Array(),
      )
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') throw error
      t.diagnostic(`${alg} encryption unsupported in this runtime`)
      continue
    }
    const jwe = await new CompactEncrypt(plaintext).setProtectedHeader(header).encrypt(publicKey)
    assert.deepStrictEqual((await compactDecrypt(jwe, privateKey)).plaintext, plaintext)

    const otherPublicKey = await importRawPublic(raw.rawPublic, otherAlg)
    const otherJwe = await new CompactEncrypt(plaintext)
      .setProtectedHeader(otherHeader)
      .encrypt(otherPublicKey)
    await assert.rejects(compactDecrypt(otherJwe, privateKey), mismatch)
  }
})

test('raw key import rejects unsupported algorithms and invalid inputs', async () => {
  const raw = new Uint8Array(32)
  const unsupported = errorLike({ code: 'ERR_JOSE_NOT_SUPPORTED' })

  await assert.rejects(importRawPublic(raw, 'HS256'), unsupported)
  await assert.rejects(importRawPublic(raw, 'RS256'), unsupported)
  await assert.rejects(importRawPublic(raw, 'ES256', { crv: 'P-384' }), unsupported)
  await assert.rejects(importRawSeed(raw, 'ES256'), unsupported)
  await assert.rejects(importRawPublic([] as never, 'Ed25519'), TypeError)
  await assert.rejects(importRawSeed([] as never, 'ML-DSA-44'), TypeError)
  await assert.rejects(importRawPublic(raw.buffer as never, 'Ed25519'), TypeError)
  await assert.rejects(importRawSeed(raw.buffer as never, 'ML-DSA-44'), TypeError)
  await assert.rejects(
    importRawPublic(raw, 'Ed25519', { extractable: 'false' as never }),
    TypeError,
  )
  await assert.rejects(
    importRawSeed(raw, 'ML-DSA-44', { extractable: 'false' as never }),
    TypeError,
  )
})
