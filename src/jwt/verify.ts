/**
 * JSON Web Token (JWT) Verification (JWT is in JWS format)
 *
 * @module
 */

import type * as types from '../types.d.ts'
import { prepareVerify, verifyCompact } from '../lib/jws_verify.js'
import type { VerifyGetKey } from '../lib/jws_verify.js'
import { validateClaimsSet } from '../lib/jwt_claims_set.js'
import { JWTInvalid } from '../util/errors.js'

/** JWS verification and JWT Claims Set validation options. */
export interface JWTVerifyOptions extends types.VerifyOptions, types.JWTClaimVerificationOptions {}

/**
 * Resolves a JWT verification key. No token components have been authenticated when this function
 * is called.
 *
 * @typeParam KeyType Type definition of the keys the function resolves. Narrowing it is what lets
 *   {@link types.ResolvedKey.key ResolvedKey.key} be inferred at the call site.
 *
 * @see {@link jwks/remote.createRemoteJWKSet createRemoteJWKSet} to verify using a remote JSON Web Key Set.
 */
export interface JWTVerifyGetKey<
  KeyType extends types.CryptoKey | Uint8Array = types.CryptoKey | Uint8Array,
> extends types.GetKeyFunction<
  types.CompactJWSHeaderParameters,
  types.FlattenedJWSInput,
  KeyType | types.KeyObject | types.JWK
> {}

// Separate contextual payload inference from the object check. Required type parameters leave
// calls with explicit type arguments to the existing overloads below.
/** @ignore */
export async function jwtVerify<PayloadType, KeyType extends types.KeyInput, InferredPayloadType>(
  jwt: string | Uint8Array,
  key: KeyType,
  options?: JWTVerifyOptions,
): Promise<
  types.InferredJWTResult<
    types.JWTVerifyResult<unknown>,
    InferredPayloadType &
      ([PayloadType] extends [object] ? unknown : unknown extends PayloadType ? unknown : never)
  >
>
/** @ignore */
export async function jwtVerify<
  PayloadType,
  KeyType extends types.CryptoKey | Uint8Array,
  InferredPayloadType,
>(
  jwt: string | Uint8Array,
  getKey: JWTVerifyGetKey<KeyType>,
  options?: JWTVerifyOptions,
): Promise<
  types.InferredJWTResult<
    types.JWTVerifyResult<unknown>,
    InferredPayloadType &
      ([PayloadType] extends [object] ? unknown : unknown extends PayloadType ? unknown : never)
  > &
    types.ResolvedKey<KeyType>
>
/** @ignore */
export async function jwtVerify<
  PayloadType,
  KeyType extends types.KeyInput | JWTVerifyGetKey,
  InferredPayloadType,
>(
  jwt: string | Uint8Array,
  key: KeyType,
  options?: JWTVerifyOptions,
): Promise<
  types.InferredJWTResult<
    types.JWTVerifyResult<unknown>,
    InferredPayloadType &
      ([PayloadType] extends [object] ? unknown : unknown extends PayloadType ? unknown : never)
  > &
    Partial<types.ResolvedKey>
>

/**
 * Validates a JWT in JWS Compact Serialization (digital signature or MAC) and its JWT Claims Set.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/jwt/verify'`.
 *
 * @example
 *
 * Usage with a symmetric secret
 *
 * ```js
 * const secret = new TextEncoder().encode(
 *   'cc7e0d44fd473002f1c42167459001140ec6389b7353f8088f4d9a95f2f596f2',
 * )
 * const jwt =
 *   'eyJhbGciOiJIUzI1NiJ9.eyJ1cm46ZXhhbXBsZTpjbGFpbSI6dHJ1ZSwiaWF0IjoxNjY5MDU2MjMxLCJpc3MiOiJ1cm46ZXhhbXBsZTppc3N1ZXIiLCJhdWQiOiJ1cm46ZXhhbXBsZTphdWRpZW5jZSJ9.C4iSlLfAUMBq--wnC6VqD9gEOhwpRZpoRarE0m7KEnI'
 *
 * const { payload, protectedHeader } = await jose.jwtVerify(jwt, secret, {
 *   issuer: 'urn:example:issuer',
 *   audience: 'urn:example:audience',
 * })
 *
 * console.log(protectedHeader)
 * console.log(payload)
 * ```
 *
 * @example
 *
 * Usage with an SPKI-encoded ML-DSA public key
 *
 * ```js
 * const alg = 'ML-DSA-44'
 * const { privateKey, publicKey: generatedKey } = await jose.generateKeyPair(alg)
 * const spki = await jose.exportSPKI(generatedKey)
 * const publicKey = await jose.importSPKI(spki, alg)
 *
 * const jwt = await new jose.SignJWT({ 'urn:example:claim': true })
 *   .setProtectedHeader({ alg })
 *   .setIssuedAt()
 *   .setIssuer('urn:example:issuer')
 *   .setAudience('urn:example:audience')
 *   .sign(privateKey)
 *
 * const { payload, protectedHeader } = await jose.jwtVerify(jwt, publicKey, {
 *   issuer: 'urn:example:issuer',
 *   audience: 'urn:example:audience',
 * })
 *
 * console.log(protectedHeader)
 * console.log(payload)
 * ```
 *
 * @example
 *
 * Usage with an ML-DSA public JWK
 *
 * ```js
 * const alg = 'ML-DSA-44'
 * const { privateKey, publicKey: generatedKey } = await jose.generateKeyPair(alg)
 * const jwk = await jose.exportJWK(generatedKey)
 * const publicKey = await jose.importJWK(jwk, alg)
 *
 * const jwt = await new jose.SignJWT({ 'urn:example:claim': true })
 *   .setProtectedHeader({ alg })
 *   .setIssuedAt()
 *   .setIssuer('urn:example:issuer')
 *   .setAudience('urn:example:audience')
 *   .sign(privateKey)
 *
 * const { payload, protectedHeader } = await jose.jwtVerify(jwt, publicKey, {
 *   issuer: 'urn:example:issuer',
 *   audience: 'urn:example:audience',
 * })
 *
 * console.log(protectedHeader)
 * console.log(payload)
 * ```
 *
 * @param jwt JSON Web Token value (encoded as JWS).
 * @param key Public key or shared secret to verify the JWT with. See
 *   {@link https://github.com/panva/jose/issues/210#jws-alg Algorithm Key Requirements}.
 * @param options JWT Verification and JWT Claims Set validation options.
 */
export async function jwtVerify<PayloadType = types.JWTPayload>(
  jwt: string | Uint8Array,
  key: types.KeyInput,
  options?: JWTVerifyOptions,
): Promise<types.JWTVerifyResult<PayloadType>>

/**
 * Validates the JWT's JWS Signature (digital signature or MAC) and JWT Claims Set, returning the
 * resolved key.
 *
 * @example
 *
 * Usage with a public JSON Web Key Set hosted on a remote URL
 *
 * ```js
 * const JWKS = jose.createRemoteJWKSet(new URL('https://issuer.example/jwks'))
 *
 * const { payload, protectedHeader } = await jose.jwtVerify(jwt, JWKS, {
 *   algorithms: ['ML-DSA-44'],
 *   issuer: 'urn:example:issuer',
 *   audience: 'urn:example:audience',
 * })
 * console.log(protectedHeader)
 * console.log(payload)
 * ```
 *
 * @param jwt JSON Web Token value (encoded as JWS).
 * @param getKey Function resolving a public key or shared secret to verify the JWT with. See
 *   {@link https://github.com/panva/jose/issues/210#jws-alg Algorithm Key Requirements}.
 * @param options JWT Verification and JWT Claims Set validation options.
 */
export async function jwtVerify<
  PayloadType = types.JWTPayload,
  KeyType extends types.CryptoKey | Uint8Array = types.CryptoKey | Uint8Array,
>(
  jwt: string | Uint8Array,
  getKey: JWTVerifyGetKey<KeyType>,
  options?: JWTVerifyOptions,
): Promise<types.JWTVerifyResult<PayloadType> & types.ResolvedKey<KeyType>>

/**
 * Accepts a key or key resolver. Use this overload when forwarding either form; the result includes
 * `key` only when a resolver was used.
 *
 * @param jwt JSON Web Token value (encoded as JWS).
 * @param key Key, or function resolving a key, to verify the JWT with. See
 *   {@link https://github.com/panva/jose/issues/210#jws-alg Algorithm Key Requirements}.
 * @param options JWT Verification and JWT Claims Set validation options.
 */
export async function jwtVerify<PayloadType = types.JWTPayload>(
  jwt: string | Uint8Array,
  key: types.KeyInput | JWTVerifyGetKey,
  options?: JWTVerifyOptions,
): Promise<types.JWTVerifyResult<PayloadType> & Partial<types.ResolvedKey>>

export async function jwtVerify(
  jwt: string | Uint8Array,
  key: types.KeyInput | JWTVerifyGetKey,
  options?: JWTVerifyOptions,
) {
  const [verified, b64] = await verifyCompact(
    jwt,
    prepareVerify(options),
    key as types.KeyInput | VerifyGetKey,
  )
  // RFC 7797, Section 7: JWTs must not use the unencoded payload option.
  if (!b64) {
    throw new JWTInvalid('JWTs MUST NOT use unencoded payload')
  }
  // RFC 7519, Section 7.2, step 10: parse and validate the JWT Claims Set.
  const payload = validateClaimsSet(verified.protectedHeader!, verified.payload, options)
  return { ...verified, payload }
}
