import type * as types from '../types.d.ts'

/**
 * The parts of an algorithm entry that key handling needs, shared by the JWS and JWE registries.
 * Type-only, so importing it costs nothing at runtime and neither family's data follows it.
 */
export interface KeyDescriptor {
  /** The JWA identifier this entry describes. */
  alg: string
  /** JWK "kty" (Key Type) values this algorithm accepts. */
  kty: readonly string[]
  /** JWK "crv" (Curve) Parameter the identifier implies, where it implies one. */
  crv?: string
  /**
   * Resolves the WebCrypto parameters from the key itself, for algorithms whose curve the
   * identifier does not fix. Defined by the registry so the shared key handling carries no
   * family-specific curve names.
   */
  resolve?: (observed: { kty?: string; crv?: string; asymmetricKeyType?: string }) => {
    name: string
    hash?: string
    namedCurve?: string
  }
  /** True for symmetric-key algorithms. */
  secret?: boolean
  /** WebCrypto parameters for importing, generating, and asserting a key's shape. */
  subtle: { name: string; hash?: string; namedCurve?: string; length?: number }
  /** Web Crypto formats for importing the raw public key and, when supported, private key seed. */
  rawKeyFormats?: readonly [publicKey: 'raw' | 'raw-public', privateKey?: 'raw-seed']
  /** Key usages, ordered as public then private. */
  usages: [publicKey: KeyUsage[], privateKey: KeyUsage[]]
  /**
   * JWK "key_ops" (Key Operations) Parameter expected per operation. Absent for JWS, where it is
   * always the operation itself. A JWE entry states it explicitly, and may leave an operation out
   * to mean that no key_ops value is implied - deriving with a recipient's public ECDH key, for
   * one.
   */
  ops?: [encrypt: string | undefined, decrypt: string | undefined]
  /** Minimum RSA modulus length in bits. */
  minRsaBits?: number
  /** Algorithm-specific JWK import when WebCrypto cannot consume the JOSE key representation. */
  importJWK?: (entry: KeyDescriptor, jwk: types.JWK) => Promise<types.CryptoKey>
  /** Algorithm-specific raw import when a serialized key contains multiple components. */
  importRawKey?: (
    entry: KeyDescriptor,
    keyData: Uint8Array,
    isPublic: boolean,
    extractable: boolean,
  ) => Promise<types.CryptoKey>
}

/**
 * Stamps each entry with the identifier it is keyed by, and gives the record a null prototype so a
 * lookup cannot resolve to something inherited from Object.prototype. Writing the identifier once
 * rather than as both the key and a field keeps it out of the bundle twice over.
 */
export function table<T extends KeyDescriptor>(
  entries: Record<string, Omit<T, 'alg'>>,
): Record<string, T> {
  const out: Record<string, T> = { __proto__: null } as unknown as Record<string, T>
  for (const alg in entries) {
    out[alg] = { ...entries[alg], alg } as T
  }
  return out
}
