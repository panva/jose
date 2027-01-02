import { JOSENotSupported, JWEInvalid } from '../util/errors.js'
import { table } from './key_descriptor.js'
import type { KeyDescriptor } from './key_descriptor.js'
import type * as types from '../types.d.ts'
import { hpke, type HPKESuite } from './hpke.js'

export type JWECEKTransportMode =
  'key-wrapping' | 'key-encryption' | 'key-agreement-with-key-wrapping'

export type JWEConventionalMode = JWECEKTransportMode | 'direct-encryption' | 'direct-key-agreement'

/** Key Management Modes from draft-ietf-jose-hpke-encrypt-22, Section 3. */
export type JWEKeyManagementMode = JWEConventionalMode | 'integrated-encryption'

interface JWEAlgorithmDescriptor extends KeyDescriptor {
  /** Whether this algorithm protects a transported CEK against quantum attacks. */
  quantumResistant?: boolean
}

/** Everything the implementation needs to know about one standard JWE "alg". */
interface JWEStandardAlgorithm extends JWEAlgorithmDescriptor {
  mode: JWEConventionalMode
  implementation: 'RSA-OAEP' | 'ECDH' | 'AES-KW' | 'AES-GCM' | 'PBKDF2'
}

/** An HPKE algorithm using Key Encryption as its Key Management Mode to encrypt the CEK. */
export interface JWEHPKEKeyEncryptionAlgorithm extends JWEAlgorithmDescriptor {
  mode: 'key-encryption'
  implementation: 'HPKE'
  suite: HPKESuite
}

/** An algorithm using Integrated Encryption as its Key Management Mode to encrypt the JWE plaintext. */
export interface JWEIntegratedEncryptionAlgorithm extends JWEAlgorithmDescriptor {
  mode: 'integrated-encryption'
  encrypt: (
    key: types.CryptoKey | Uint8Array,
    plaintext: Uint8Array,
    aad: Uint8Array,
    protectedHeader: types.JWEHeaderParameters | undefined,
    joseHeader: types.JWEHeaderParameters,
    providedParameters?: types.JWEKeyManagementHeaderParameters,
  ) => Promise<[jweEncryptedKey: Uint8Array | undefined, jweCiphertext: Uint8Array]>
  /**
   * Integrated Encryption algorithms normalize authentication and key-decryption failures to
   * `JWEDecryptionFailed`.
   */
  decrypt: (
    key: types.CryptoKey | Uint8Array,
    jweEncryptedKey: Uint8Array | undefined,
    jweCiphertext: Uint8Array,
    aad: Uint8Array,
    protectedHeader: types.JWEHeaderParameters | undefined,
    joseHeader: types.JWEHeaderParameters,
  ) => Promise<Uint8Array>
}

export type JWEConventionalAlgorithm = JWEStandardAlgorithm | JWEHPKEKeyEncryptionAlgorithm
export type JWEAlgorithm = JWEConventionalAlgorithm | JWEIntegratedEncryptionAlgorithm
export type JWECEKTransportAlgorithm = JWEConventionalAlgorithm & {
  mode: JWECEKTransportMode
}

type AlgEntry = Omit<JWEStandardAlgorithm, 'alg'>
type EncEntry = Omit<JWEEncryption, 'alg'>

const wrap: [KeyUsage[], KeyUsage[]] = [
  ['encrypt', 'wrapKey'],
  ['decrypt', 'unwrapKey'],
]
/** An ECDH public key carries no usages; the private half derives. deriveKey is not used. */
const derive: [KeyUsage[], KeyUsage[]] = [[], ['deriveBits']]
const none: [KeyUsage[], KeyUsage[]] = [[], []]

// RFC 7518, Section 4.3: RSAES-OAEP; the hash also selects MGF1’s hash.
function rsaes(bits: number): AlgEntry {
  return {
    kty: ['RSA'],
    mode: 'key-encryption',
    implementation: 'RSA-OAEP',
    subtle: { name: 'RSA-OAEP', hash: `SHA-${bits}` },
    usages: wrap,
    // RSA-OAEP encrypts/decrypts CEK bytes rather than wrapping/unwrapping a CryptoKey.
    ops: ['encrypt', 'decrypt'],
  }
}

// RFC 7518, Section 4.6; RFC 8037, Sections 3.2-3.2.1: ECDH-ES with EC or X25519.
function ecdh(mode: 'direct-key-agreement' | 'key-agreement-with-key-wrapping'): AlgEntry {
  return {
    kty: ['EC', 'OKP'],
    rawKeyFormats: ['raw'],
    mode,
    implementation: 'ECDH',
    subtle: { name: 'ECDH' },
    resolve: ({ kty, crv, asymmetricKeyType }) => {
      if (crv === 'X25519' || asymmetricKeyType === 'x25519') {
        return { name: 'X25519' }
      }
      if (kty === 'OKP') {
        throw new JOSENotSupported('Invalid or unsupported JWK "alg" (Algorithm) Parameter value')
      }
      return { name: 'ECDH', namedCurve: crv! }
    },
    usages: derive,
    // Deriving with the recipient's public key implies no key_ops value; only the private half does.
    ops: [undefined, 'deriveBits'],
  }
}

// RFC 7518, Sections 4.4 and 4.7: AES Key Wrap and AES GCM Key Encryption.
function aeskw(bits: number, gcm = false): AlgEntry {
  const name = gcm ? 'AES-GCM' : 'AES-KW'
  return {
    kty: ['oct'],
    mode: 'key-wrapping',
    implementation: name,
    secret: true,
    subtle: { name, length: bits },
    usages: none,
    ops: gcm ? ['encrypt', 'decrypt'] : ['wrapKey', 'unwrapKey'],
  }
}

// RFC 7518, Section 4.8: PBES2 derives the AES Key Wrap key using PBKDF2.
function pbes2(): AlgEntry {
  return {
    kty: ['oct'],
    mode: 'key-wrapping',
    implementation: 'PBKDF2',
    secret: true,
    subtle: { name: 'PBKDF2' },
    usages: none,
    ops: ['deriveBits', 'deriveBits'],
  }
}

export const JWE: Record<string, JWEAlgorithm> = table<JWEStandardAlgorithm>({
  dir: {
    kty: ['oct'],
    mode: 'direct-encryption',
    implementation: 'AES-GCM',
    secret: true,
    subtle: { name: 'AES-GCM' },
    usages: none,
    ops: ['encrypt', 'decrypt'],
  },
  'RSA-OAEP': rsaes(1),
  'RSA-OAEP-256': rsaes(256),
  'RSA-OAEP-384': rsaes(384),
  'RSA-OAEP-512': rsaes(512),
  'ECDH-ES': ecdh('direct-key-agreement'),
  'ECDH-ES+A128KW': ecdh('key-agreement-with-key-wrapping'),
  'ECDH-ES+A192KW': ecdh('key-agreement-with-key-wrapping'),
  'ECDH-ES+A256KW': ecdh('key-agreement-with-key-wrapping'),
  A128KW: aeskw(128),
  A192KW: aeskw(192),
  A256KW: aeskw(256),
  A128GCMKW: aeskw(128, true),
  A192GCMKW: aeskw(192, true),
  A256GCMKW: aeskw(256, true),
  'PBES2-HS256+A128KW': pbes2(),
  'PBES2-HS384+A192KW': pbes2(),
  'PBES2-HS512+A256KW': pbes2(),
})

// Both Key Management Modes share these ciphersuites per
// draft-ietf-jose-hpke-pq-pqt-02, Sections 3.1–3.4.
for (const [alg, name, suite] of [
  ['HPKE-9', 'MLKEM768-X25519', [0x647a, 0x0011, 0x0002, 1120]],
  ['HPKE-12', 'ML-KEM-768', [0x0041, 0x0011, 0x0002, 1088]],
  ['HPKE-13', 'ML-KEM-1024', [0x0042, 0x0011, 0x0002, 1568]],
] as const) {
  const [integratedEncryption, keyEncryption] = hpke(alg, name, suite)
  JWE[integratedEncryption.alg] = integratedEncryption
  JWE[keyEncryption.alg] = keyEncryption
}

/**
 * Content encryption algorithms. These describe a key too: with "alg" of "dir" the Content
 * Encryption Key is the caller's key, and it is the "enc" identifier a JWK "alg" must match.
 */
export interface JWEEncryption extends KeyDescriptor {
  /** Content Encryption Key bit length. */
  cekBits: number
  /** Initialization Vector bit length. */
  ivBits: number
  /** Whether the cipher is AES-CBC with an HMAC tag rather than AES-GCM. */
  cbc: boolean
}

const contentOps: [string, string] = ['encrypt', 'decrypt']

// RFC 7518, Sections 5.2.3-5.2.5 and 5.3: combined CBC-HMAC CEK sizes,
// 128-bit CBC IVs, and 96-bit GCM IVs. CBC-HMAC divides the CEK into two keys.
function contentEncryption(bits: number, cbc = false): EncEntry {
  return {
    kty: ['oct'],
    secret: true,
    subtle: { name: cbc ? 'AES-CBC' : 'AES-GCM', length: bits },
    usages: none,
    ops: contentOps,
    cekBits: bits,
    ivBits: cbc ? 128 : 96,
    cbc,
  }
}

const ENC: Record<string, JWEEncryption> = table<JWEEncryption>({
  A128GCM: contentEncryption(128),
  A192GCM: contentEncryption(192),
  A256GCM: contentEncryption(256),
  'A128CBC-HS256': contentEncryption(256, true),
  'A192CBC-HS384': contentEncryption(384, true),
  'A256CBC-HS512': contentEncryption(512, true),
})

function unsupported(parameter: string, name: string): never {
  throw new JOSENotSupported(`Invalid or unsupported "${parameter}" (JWE ${name}) header value`)
}

export function jweAlgorithm(alg: unknown): JWEAlgorithm {
  return (typeof alg === 'string' ? JWE[alg] : undefined) ?? unsupported('alg', 'Algorithm')
}

export function isJWECEKTransport(algorithm: JWEAlgorithm): algorithm is JWECEKTransportAlgorithm {
  return (
    algorithm.mode === 'key-wrapping' ||
    algorithm.mode === 'key-encryption' ||
    algorithm.mode === 'key-agreement-with-key-wrapping'
  )
}

// All recipients of a post-quantum HPKE Key Encryption JWE must use a quantum-resistant
// Key Management algorithm per draft-ietf-jose-hpke-pq-pqt-02, Sections 5 and 5.1.
export function checkPostQuantumRecipients(
  algorithms: readonly (JWEAlgorithm | undefined)[],
): void {
  if (
    algorithms.some((entry) => entry?.quantumResistant) &&
    algorithms.some((entry) => !(entry?.quantumResistant || entry?.secret))
  ) {
    throw new JWEInvalid(
      'Post-quantum HPKE Key Encryption requires quantum-resistant Key Management algorithms for all recipients',
    )
  }
}

export function jweEncryption(enc: unknown): JWEEncryption {
  return (
    (typeof enc === 'string' ? ENC[enc] : undefined) ?? unsupported('enc', 'Encryption Algorithm')
  )
}
