import type * as types from '../types.d.ts'
import type {
  JWEHPKEKeyEncryptionAlgorithm,
  JWEIntegratedEncryptionAlgorithm,
} from './jwe_algorithms.js'
import { JOSENotSupported, JWEDecryptionFailed, JWEInvalid } from '../util/errors.js'
import { encode as b64u } from '../util/base64url.js'
import { checkCryptoKey } from './key.js'
import { concat, encode } from './buffer_utils.js'
import { decodeBase64url } from './validate.js'

type HPKEKem = 'MLKEM768-X25519' | 'ML-KEM-768' | 'ML-KEM-1024'
export type HPKESuite = readonly [kemId: number, kdfId: number, aeadId: number, nEnc: number]

interface ModernSubtleCrypto extends SubtleCrypto {
  encapsulateBits: (
    encapsulationAlgorithm: AlgorithmIdentifier,
    encapsulationKey: CryptoKey,
  ) => Promise<{ sharedKey: ArrayBuffer; ciphertext: ArrayBuffer }>
  decapsulateBits: (
    decapsulationAlgorithm: AlgorithmIdentifier,
    decapsulationKey: CryptoKey,
    ciphertext: BufferSource,
  ) => Promise<ArrayBuffer>
}

const L_HPKE = encode('HPKE')
const L_HPKE_V1 = encode('HPKE-v1')
const L_SECRET = encode('secret')
const L_RECIPIENT = encode('JOSE-HPKE rcpt')

const EMPTY = new Uint8Array()
const INFO_SEPARATOR = Uint8Array.of(0xff)

/** Nk, Nn, and Nh: an AES-256-GCM key and nonce, and the SHAKE256 output every suite derives. */
const N_K = 32
const N_N = 12
const N_H = 64

function i2osp(n: number, w: number): Uint8Array {
  const ret = new Uint8Array(w)
  for (let i = 0; i < w; i++) {
    ret[w - (i + 1)] = n & 0xff
    n >>>= 8
  }
  return ret
}

function lengthPrefixed(input: Uint8Array): Uint8Array {
  return concat(i2osp(input.byteLength, 2), input)
}

function suiteId(suite: HPKESuite): Uint8Array {
  const [kemId, kdfId, aeadId] = suite
  return concat(L_HPKE, i2osp(kemId, 2), i2osp(kdfId, 2), i2osp(aeadId, 2))
}

async function labeledDerive(
  suiteId: Uint8Array,
  ikm: Uint8Array,
  label: Uint8Array,
  context: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const bits = length << 3
  return new Uint8Array(
    await crypto.subtle.digest(
      { name: 'cSHAKE256', outputLength: bits } as AlgorithmIdentifier,
      concat(
        ikm,
        L_HPKE_V1,
        suiteId,
        lengthPrefixed(label),
        i2osp(length, 2),
        context,
      ) as Uint8Array<ArrayBuffer>,
    ),
  )
}

async function keySchedule(
  suiteId: Uint8Array,
  sharedSecret: Uint8Array,
  info: Uint8Array,
): Promise<[key: Uint8Array, baseNonce: Uint8Array]> {
  const secret = await labeledDerive(
    suiteId,
    concat(lengthPrefixed(EMPTY), lengthPrefixed(sharedSecret)),
    L_SECRET,
    concat(i2osp(0, 1), lengthPrefixed(EMPTY), lengthPrefixed(info)),
    N_K + N_N + N_H,
  )

  return [secret.slice(0, N_K), secret.slice(N_K, N_K + N_N)]
}

async function aeadKey(key: Uint8Array) {
  return crypto.subtle.importKey('raw', key as Uint8Array<ArrayBuffer>, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}

function aeadParams(nonce: Uint8Array, aad: Uint8Array): AesGcmParams {
  return {
    name: 'AES-GCM',
    iv: nonce as Uint8Array<ArrayBuffer>,
    additionalData: aad as Uint8Array<ArrayBuffer>,
  }
}

/**
 * Integrated Encryption uses a protected "alg" and carries the HPKE encapsulated secret as the JWE
 * Encrypted Key.
 */
function checkIntegratedEncryptionHeaders(
  alg: string,
  protectedHeader: types.JWEHeaderParameters | undefined,
  joseHeader: types.JWEHeaderParameters,
): void {
  if (protectedHeader?.alg !== alg) {
    throw new JWEInvalid('JWE "alg" (Algorithm) Header Parameter MUST be in a protected header.')
  }

  assertNoEk(joseHeader)
  assertBaseMode(joseHeader)
}

function assertNoEk(joseHeader: types.JWEHeaderParameters): void {
  if (joseHeader.ek !== undefined) {
    throw new JWEInvalid('JWE "ek" Header Parameter must not be present')
  }
}

function assertBaseMode(joseHeader: types.JWEHeaderParameters): void {
  if (joseHeader.psk_id !== undefined) {
    throw new JOSENotSupported('JWE HPKE PSK mode is not supported')
  }
}

// Encode Recipient_structure with empty recipient_extra_info per
// draft-ietf-jose-hpke-encrypt-22, Section 6.1.
function recipientStructure(contentEncryptionAlgorithm: string): Uint8Array {
  return concat(L_RECIPIENT, INFO_SEPARATOR, encode(contentEncryptionAlgorithm), INFO_SEPARATOR)
}

function decodeEncapsulatedSecret(value: unknown, length: number): Uint8Array {
  if (typeof value !== 'string' || value.length !== Math.ceil((length * 4) / 3)) {
    throw new JWEDecryptionFailed()
  }
  const encapsulatedSecret = decodeBase64url(value, 'ek', JWEDecryptionFailed)
  if (b64u(encapsulatedSecret) !== value) {
    throw new JWEDecryptionFailed()
  }
  return encapsulatedSecret
}

function assertHPKEKey(key: types.CryptoKey | Uint8Array): asserts key is types.CryptoKey {
  if (key instanceof Uint8Array) {
    throw new TypeError('HPKE requires a CryptoKey')
  }
}

async function seal(
  subtle: Algorithm,
  suite: HPKESuite,
  publicKey: types.CryptoKey,
  plaintext: Uint8Array,
  aad: Uint8Array,
  info: Uint8Array = EMPTY,
): Promise<[encapsulatedSecret: Uint8Array, hpkeCiphertext: Uint8Array]> {
  checkCryptoKey(publicKey, subtle, 'encapsulateBits' as KeyUsage)

  const { sharedKey, ciphertext: encapsulatedSecret } = await (
    crypto.subtle as ModernSubtleCrypto
  ).encapsulateBits(subtle, publicKey)
  const [key, baseNonce] = await keySchedule(suiteId(suite), new Uint8Array(sharedKey), info)

  const hpkeCiphertext = await crypto.subtle.encrypt(
    aeadParams(baseNonce, aad),
    await aeadKey(key),
    plaintext as Uint8Array<ArrayBuffer>,
  )

  return [new Uint8Array(encapsulatedSecret), new Uint8Array(hpkeCiphertext)]
}

async function open(
  subtle: Algorithm,
  suite: HPKESuite,
  privateKey: types.CryptoKey,
  encapsulatedSecret: Uint8Array,
  hpkeCiphertext: Uint8Array,
  aad: Uint8Array,
  info: Uint8Array = EMPTY,
): Promise<Uint8Array> {
  checkCryptoKey(privateKey, subtle, 'decapsulateBits' as KeyUsage)

  if (encapsulatedSecret.byteLength !== suite[3]) {
    throw new JWEDecryptionFailed()
  }

  try {
    const sharedSecret = new Uint8Array(
      await (crypto.subtle as ModernSubtleCrypto).decapsulateBits(
        subtle,
        privateKey,
        encapsulatedSecret as Uint8Array<ArrayBuffer>,
      ),
    )
    const [key, baseNonce] = await keySchedule(suiteId(suite), sharedSecret, info)

    const plaintext = await crypto.subtle.decrypt(
      aeadParams(baseNonce, aad),
      await aeadKey(key),
      hpkeCiphertext as Uint8Array<ArrayBuffer>,
    )
    return new Uint8Array(plaintext)
  } catch (cause) {
    throw new JWEDecryptionFailed(undefined, { cause })
  }
}

// In Key Encryption, the HPKE ciphertext is the JWE Encrypted Key per
// draft-ietf-jose-hpke-encrypt-22, Section 6.
export async function encryptCEK(
  { subtle, suite }: JWEHPKEKeyEncryptionAlgorithm,
  key: types.CryptoKey | Uint8Array,
  cek: Uint8Array,
  contentEncryptionAlgorithm: string,
  joseHeader: types.JWEHeaderParameters,
): Promise<[jweEncryptedKey: Uint8Array, parameters: types.JWEHeaderParameters]> {
  assertNoEk(joseHeader)
  assertBaseMode(joseHeader)
  assertHPKEKey(key)
  const [encapsulatedSecret, hpkeCiphertext] = await seal(
    subtle,
    suite,
    key,
    cek,
    EMPTY,
    recipientStructure(contentEncryptionAlgorithm),
  )
  return [hpkeCiphertext, { ek: b64u(encapsulatedSecret) }]
}

export async function decryptEncryptedKey(
  { subtle, suite }: JWEHPKEKeyEncryptionAlgorithm,
  key: types.CryptoKey | Uint8Array,
  jweEncryptedKey: Uint8Array,
  contentEncryptionAlgorithm: string,
  joseHeader: types.JWEHeaderParameters,
): Promise<Uint8Array> {
  assertBaseMode(joseHeader)
  assertHPKEKey(key)
  const encapsulatedSecret = decodeEncapsulatedSecret(joseHeader.ek, suite[3])
  return open(
    subtle,
    suite,
    key,
    encapsulatedSecret,
    jweEncryptedKey,
    EMPTY,
    recipientStructure(contentEncryptionAlgorithm),
  )
}

const usages: [KeyUsage[], KeyUsage[]] = [
  ['encapsulateBits' as KeyUsage],
  ['decapsulateBits' as KeyUsage],
]

/** Creates both Key Management Mode entries for a post-quantum HPKE ciphersuite. */
export function hpke(
  alg: string,
  name: HPKEKem,
  suite: HPKESuite,
): [JWEIntegratedEncryptionAlgorithm, JWEHPKEKeyEncryptionAlgorithm] {
  const subtle = { name }
  const descriptor = {
    kty: ['AKP'],
    subtle,
    jwkAlg: name,
    rawKeyFormats: ['raw-public', 'raw-seed'] as const,
    usages,
    ops: ['encapsulateBits', 'decapsulateBits'] as [string, string],
  }
  return [
    {
      ...descriptor,
      alg,
      mode: 'integrated-encryption',
      async encrypt(key, plaintext, aad, protectedHeader, joseHeader) {
        checkIntegratedEncryptionHeaders(alg, protectedHeader, joseHeader)
        assertHPKEKey(key)
        return seal(subtle, suite, key, plaintext, aad)
      },
      async decrypt(key, jweEncryptedKey, jweCiphertext, aad, protectedHeader, joseHeader) {
        checkIntegratedEncryptionHeaders(alg, protectedHeader, joseHeader)
        assertHPKEKey(key)
        if (jweEncryptedKey === undefined) {
          throw new JWEDecryptionFailed()
        }
        return open(subtle, suite, key, jweEncryptedKey, jweCiphertext, aad)
      },
    },
    {
      ...descriptor,
      alg: `${alg}-KE`,
      mode: 'key-encryption',
      implementation: 'HPKE',
      quantumResistant: true,
      suite,
    },
  ]
}
