import type * as t from '../types.d.ts';
/**
 * Maps a JWK key type to the value returned by {@link importJWK}. An "oct" JWK returns
 * {@link !Uint8Array}; other supported key types return {@link t.CryptoKey CryptoKey}. A JWK
 * whose "kty" is not statically known resolves to their union.
 */
export type ImportedJWK<JWKType extends t.JWK> = JWKType extends {
    kty: 'oct';
} ? Uint8Array : JWKType extends {
    kty: 'AKP' | 'EC' | 'OKP' | 'RSA';
} ? t.CryptoKey : t.CryptoKey | Uint8Array;
/** Key import options. */
export interface KeyImportOptions {
    /**
     * Whether the imported CryptoKey is extractable. Overrides JWK "ext" when set. Without either,
     * defaults to false for private keys, true otherwise.
     */
    extractable?: boolean;
}
/** Algorithms supported by {@link importRawSeed}, subject to runtime support. */
export type ImportRawSeedAlgorithm = 'ML-DSA-44' | 'ML-DSA-65' | 'ML-DSA-87' | (string & {});
/** Algorithms supported by {@link importRawPublic}, subject to runtime support. */
export type ImportRawPublicAlgorithm = 'ES256' | 'ES384' | 'ES512' | 'EdDSA' | 'Ed25519' | 'ECDH-ES' | 'ECDH-ES+A128KW' | 'ECDH-ES+A192KW' | 'ECDH-ES+A256KW' | ImportRawSeedAlgorithm;
/** Curves supported by {@link importRawPublic}, subject to the algorithm and runtime. */
export type RawPublicKeyImportCurve = 'P-256' | 'P-384' | 'P-521' | 'Ed25519' | 'X25519' | (string & {});
/** Raw public key import options. */
export interface RawPublicKeyImportOptions extends KeyImportOptions {
    /** EC curve or OKP key subtype. Required for ECDH-ES and its Key Wrapping variants. */
    crv?: RawPublicKeyImportCurve;
}
/**
 * Imports a public key from raw bytes.
 *
 * @param publicKey Raw public key bytes.
 * @param alg JOSE algorithm identifier to use with the imported key.
 * @param options Public key import options.
 */
export declare function importRawPublic(publicKey: Uint8Array, alg: ImportRawPublicAlgorithm, options?: RawPublicKeyImportOptions): Promise<t.CryptoKey>;
/**
 * Imports a private key from a raw seed.
 *
 * @param seed Raw private key seed bytes.
 * @param alg JOSE algorithm identifier to use with the imported key.
 * @param options Private key import options.
 */
export declare function importRawSeed(seed: Uint8Array, alg: ImportRawSeedAlgorithm, options?: KeyImportOptions): Promise<t.CryptoKey>;
/**
 * Imports a PEM-encoded SPKI string as a {@link !CryptoKey}.
 *
 * > Note: For RSA keys, use the rsaEncryption OID (1.2.840.113549.1.1.1). The id-RSASSA-PSS OID
 * > (1.2.840.113549.1.1.10) is not supported by the Web Cryptography API.
 *
 * @param spki PEM-encoded SPKI string
 * @param alg JSON Web Algorithm identifier to be used with the imported key. See
 *   {@link https://github.com/panva/jose/issues/210 Algorithm Key Requirements}.
 */
export declare function importSPKI(spki: string, alg: string, options?: KeyImportOptions): Promise<t.CryptoKey>;
/**
 * Imports a PEM-encoded X.509 certificate's public key as a {@link !CryptoKey}.
 *
 * > Note: For RSA keys, use the rsaEncryption OID (1.2.840.113549.1.1.1). The id-RSASSA-PSS OID
 * > (1.2.840.113549.1.1.10) is not supported by the Web Cryptography API.
 *
 * @param x509 X.509 certificate string
 * @param alg JSON Web Algorithm identifier to be used with the imported key. See
 *   {@link https://github.com/panva/jose/issues/210 Algorithm Key Requirements}.
 */
export declare function importX509(x509: string, alg: string, options?: KeyImportOptions): Promise<t.CryptoKey>;
/**
 * Imports a PEM-encoded PKCS #8 string as a {@link !CryptoKey}.
 *
 * > Note: For RSA keys, use the rsaEncryption OID (1.2.840.113549.1.1.1). The id-RSASSA-PSS OID
 * > (1.2.840.113549.1.1.10) is not supported by the Web Cryptography API.
 *
 * @param pkcs8 PEM-encoded PKCS #8 string
 * @param alg JSON Web Algorithm identifier to be used with the imported key. See
 *   {@link https://github.com/panva/jose/issues/210 Algorithm Key Requirements}.
 */
export declare function importPKCS8(pkcs8: string, alg: string, options?: KeyImportOptions): Promise<t.CryptoKey>;
/**
 * Imports JWK key material as a {@link !CryptoKey} or {@link !Uint8Array} using the selected
 * algorithm.
 *
 * > Note: Asymmetric imports require an algorithm, which determines the key's signature or encryption
 * > purpose, so the JWK `use` parameter is ignored during import. CryptoKey imports still honor
 * > `key_ops` and `ext`, with `options.extractable` overriding `ext` when set. Returned CryptoKeys
 * > remain subject to their native algorithm and key usage restrictions, but do not retain all
 * > original JOSE metadata.
 *
 * > Note: Symmetric JWKs (`kty: "oct"`) return {@link !Uint8Array}. Their `alg`, `use`, and `key_ops`
 * > metadata do not constrain subsequent use of those bytes.
 *
 * @param jwk JSON Web Key.
 * @param alg JSON Web Algorithm identifier to use for importing the key material. Defaults to
 *   `jwk.alg`. For AKP keys, it must match the required `jwk.alg`. See
 *   {@link https://github.com/panva/jose/issues/210 Algorithm Key Requirements}.
 * @param options Key import options, including the `extractable` override for CryptoKey imports.
 */
export declare function importJWK<JWKType extends t.JWK>(jwk: JWKType, alg?: string, options?: KeyImportOptions): Promise<ImportedJWK<JWKType>>;
