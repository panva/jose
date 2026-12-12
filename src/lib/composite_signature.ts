import type * as types from '../types.d.ts'
import { decode as b64uDecode, encode as b64u } from '../util/base64url.js'
import { concat, encode, digest } from './buffer_utils.js'
import * as ecdsa from './composite_ecdsa.js'
import type { JWSAlgorithm } from './jws_algorithms.js'
import type { KeyDescriptor } from './key_descriptor.js'

type ComponentKeys = [mldsa: types.CryptoKey, traditional: types.CryptoKey]

const state = new WeakMap<types.CryptoKey, ComponentKeys>()
const seedLength = 32
const prefix = encode('CompositeAlgorithmSignatures2025')

function createCompositeKey(entry: KeyDescriptor, components: ComponentKeys): types.CryptoKey {
  const { type, extractable, usages } = components[0]
  const key = Object.freeze({
    [Symbol.toStringTag]: 'CryptoKey',
    type,
    extractable,
    algorithm: Object.freeze({ name: entry.alg }),
    usages: Object.freeze([...usages]),
  }) as unknown as types.CryptoKey
  state.set(key, components)
  return key
}

export async function compositeJwkToKey(
  entry: KeyDescriptor,
  jwk: types.JWK,
): Promise<types.CryptoKey> {
  const { mldsa, traditional, mldsaPublicKeyLength } = (entry as JWSAlgorithm).composite!
  const [mldsaPublicKey, traditionalPublicKey] = splitPublicKey(
    b64uDecode(jwk.pub!),
    mldsaPublicKeyLength,
  )
  const isPrivate = jwk.priv !== undefined
  const mldsaJwk: types.JWK = {
    kty: 'AKP',
    alg: mldsa,
    pub: b64u(mldsaPublicKey),
  }
  const traditionalJwk: types.JWK = {
    kty: traditional.kty[0],
    crv: traditional.crv,
    x: b64u(traditionalPublicKey.subarray(1, 1 + ecdsa.scalarLength)),
    y: b64u(traditionalPublicKey.subarray(1 + ecdsa.scalarLength)),
  }
  if (isPrivate) {
    const [mldsaSeed, traditionalPrivateKey] = splitPrivateKey(b64uDecode(jwk.priv!))
    mldsaJwk.priv = b64u(mldsaSeed)
    traditionalJwk.d = b64u(traditionalPrivateKey)
  }

  const extractable = jwk.ext ?? !isPrivate
  const usages = (jwk.key_ops as KeyUsage[] | undefined) ?? entry.usages[isPrivate ? 1 : 0]
  const components = await Promise.all([
    crypto.subtle.importKey('jwk', mldsaJwk, mldsa, extractable, usages),
    crypto.subtle.importKey('jwk', traditionalJwk, traditional.subtle, extractable, usages),
  ])
  return createCompositeKey(entry, components)
}

// RFC 10073, Sections 4.1 and 4.2: both serializations put the ML-DSA component first.
function splitPublicKey(keyData: Uint8Array, mldsaPublicKeyLength: number) {
  if (keyData.length !== mldsaPublicKeyLength + 1 + 2 * ecdsa.scalarLength) {
    throw new TypeError('Composite public key length mismatch')
  }
  const traditionalPublicKey = keyData.subarray(mldsaPublicKeyLength)
  // draft-ietf-jose-pq-composite-sigs-07, Section 4.2.3: require an uncompressed X9.62 point.
  if (traditionalPublicKey[0] !== 0x04) {
    throw new TypeError('Invalid composite ECDSA public key')
  }
  return [keyData.subarray(0, mldsaPublicKeyLength), traditionalPublicKey] as const
}

function splitPrivateKey(keyData: Uint8Array) {
  const traditionalPrivateKey = ecdsa.decodePrivateKey(keyData.subarray(seedLength))
  return [keyData.subarray(0, seedLength), traditionalPrivateKey] as const
}

export async function compositeRawKey(
  entry: KeyDescriptor,
  keyData: Uint8Array,
  isPublic: boolean,
  extractable: boolean,
): Promise<types.CryptoKey> {
  const { mldsa, traditional, mldsaPublicKeyLength } = (entry as JWSAlgorithm).composite!
  const usages = entry.usages[isPublic ? 0 : 1]
  const [mldsaKeyData, traditionalKeyData] = isPublic
    ? splitPublicKey(keyData, mldsaPublicKeyLength)
    : splitPrivateKey(keyData)
  const traditionalKey = isPublic ? traditionalKeyData : ecdsa.encodePKCS8(traditionalKeyData)

  const components = await Promise.all([
    crypto.subtle.importKey(
      // The DOM types only declare the legacy raw key format.
      (isPublic ? 'raw-public' : 'raw-seed') as 'raw',
      mldsaKeyData as Uint8Array<ArrayBuffer>,
      mldsa,
      extractable,
      usages,
    ),
    crypto.subtle.importKey(
      isPublic ? 'raw' : 'pkcs8',
      traditionalKey as Uint8Array<ArrayBuffer>,
      traditional.subtle,
      extractable,
      usages,
    ),
  ])
  return createCompositeKey(entry, components)
}

export function compositeKeyToJWK(key: unknown): Promise<types.JWK> | undefined {
  const cryptoKey = key as types.CryptoKey
  const components = state.get(cryptoKey)
  if (!components) return undefined
  if (!cryptoKey.extractable) {
    throw new TypeError('non-extractable CryptoKey cannot be exported as a JWK')
  }

  // draft-ietf-jose-pq-composite-sigs-07, Section 4.1: serialize the component
  // keys into the AKP pub and priv byte strings, then base64url-encode them.
  return Promise.all(
    components.map((component) => crypto.subtle.exportKey('jwk', component) as Promise<types.JWK>),
  ).then(([mldsa, traditional]) => {
    const jwk: types.JWK = {
      kty: 'AKP',
      alg: cryptoKey.algorithm.name,
      pub: b64u(
        concat(
          b64uDecode(mldsa.pub!),
          Uint8Array.of(0x04),
          b64uDecode(traditional.x!),
          b64uDecode(traditional.y!),
        ),
      ),
    }
    if (cryptoKey.type === 'private') {
      jwk.priv = b64u(
        concat(b64uDecode(mldsa.priv!), ecdsa.encodePrivateKey(b64uDecode(traditional.d!))),
      )
    }
    return jwk
  })
}

async function createMessageRepresentative(label: Uint8Array, signingInput: Uint8Array) {
  // draft-ietf-jose-pq-composite-sigs-07, Section 4.1: M' = Prefix || Label || 0x00 || PH(M),
  // where M is the JWS Signing Input. The application context is empty;
  // the underlying ML-DSA context remains the algorithm label.
  return concat(prefix, label, Uint8Array.of(0), await digest('SHA-512', signingInput))
}

export async function compositeSign(
  entry: JWSAlgorithm,
  key: types.CryptoKey,
  signingInput: Uint8Array,
): Promise<Uint8Array> {
  const { mldsa, traditional, label } = entry.composite!
  const messageRepresentative = await createMessageRepresentative(label, signingInput)
  const [mldsaKey, traditionalKey] = state.get(key)!
  const mldsaAlgorithm = { name: mldsa, context: label }
  const [mldsaSignature, traditionalSignature] = await Promise.all([
    crypto.subtle.sign(mldsaAlgorithm, mldsaKey, messageRepresentative as Uint8Array<ArrayBuffer>),
    crypto.subtle.sign(
      traditional.signing,
      traditionalKey,
      messageRepresentative as Uint8Array<ArrayBuffer>,
    ),
  ])

  // Section 4.1: SerializeSignatureValue concatenates the ML-DSA and traditional signatures.
  return concat(
    new Uint8Array(mldsaSignature),
    ecdsa.encodeSignature(new Uint8Array(traditionalSignature)),
  )
}

export async function compositeVerify(
  entry: JWSAlgorithm,
  key: types.CryptoKey,
  signature: Uint8Array,
  signingInput: Uint8Array,
): Promise<boolean> {
  const { mldsa, mldsaSignatureLength, traditional, label } = entry.composite!
  if (signature.length <= mldsaSignatureLength) return false
  // Section 4.1: DeserializeSignatureValue splits off the fixed-length ML-DSA signature.
  const mldsaSignature = signature.subarray(0, mldsaSignatureLength)
  const traditionalSignature = ecdsa.decodeSignature(signature.subarray(mldsaSignatureLength))
  const messageRepresentative = await createMessageRepresentative(label, signingInput)
  const [mldsaKey, traditionalKey] = state.get(key)!
  const mldsaAlgorithm = { name: mldsa, context: label }
  const [mldsaVerified, traditionalVerified] = await Promise.all([
    crypto.subtle.verify(
      mldsaAlgorithm,
      mldsaKey,
      mldsaSignature as Uint8Array<ArrayBuffer>,
      messageRepresentative as Uint8Array<ArrayBuffer>,
    ),
    crypto.subtle.verify(
      traditional.signing,
      traditionalKey,
      traditionalSignature as Uint8Array<ArrayBuffer>,
      messageRepresentative as Uint8Array<ArrayBuffer>,
    ),
  ])
  return mldsaVerified && traditionalVerified
}

export async function generateCompositeKeyPair(
  entry: JWSAlgorithm,
  extractable: boolean,
): Promise<{ privateKey: types.CryptoKey; publicKey: types.CryptoKey }> {
  const { mldsa, traditional } = entry.composite!
  // Section 6.2: generate both component key pairs together; do not reuse existing keys.
  const [mldsaKeys, traditionalKeys] = (await Promise.all([
    crypto.subtle.generateKey(mldsa, extractable, ['sign', 'verify']),
    crypto.subtle.generateKey(traditional.subtle, extractable, ['sign', 'verify']),
  ])) as [CryptoKeyPair, CryptoKeyPair]
  return {
    privateKey: createCompositeKey(entry, [mldsaKeys.privateKey, traditionalKeys.privateKey]),
    publicKey: createCompositeKey(entry, [mldsaKeys.publicKey, traditionalKeys.publicKey]),
  }
}
