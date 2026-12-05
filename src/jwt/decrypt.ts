/**
 * JSON Web Token (JWT) Decryption (JWT is in JWE format)
 *
 * @module
 */

import type * as types from '../types.d.ts'
import { prepareDecrypt, decryptCompact } from '../lib/jwe_decrypt.js'
import type { DecryptGetKey } from '../lib/jwe_decrypt.js'
import { validateClaimsSet } from '../lib/jwt_claims_set.js'
import { JWTClaimValidationFailed } from '../util/errors.js'

/** JWE decryption and JWT Claims Set validation options. */
export interface JWTDecryptOptions
  extends types.DecryptOptions, types.JWTClaimVerificationOptions {}

/**
 * Resolves a JWT decryption key. No token components have been authenticated when this function is
 * called.
 *
 * @typeParam KeyType Type definition of the keys the function resolves. Narrowing it is what lets
 *   {@link types.ResolvedKey.key ResolvedKey.key} be inferred at the call site.
 */
export interface JWTDecryptGetKey<
  KeyType extends types.CryptoKey | Uint8Array = types.CryptoKey | Uint8Array,
> extends types.GetKeyFunction<
  types.CompactJWEHeaderParameters,
  types.FlattenedJWE,
  KeyType | types.KeyObject | types.JWK
> {}

// Separate contextual payload inference from the object check. Required type parameters leave
// calls with explicit type arguments to the existing overloads below.
/** @ignore */
export function jwtDecrypt<PayloadType, KeyType extends types.KeyInput, InferredPayloadType>(
  jwt: string | Uint8Array,
  key: KeyType,
  options?: JWTDecryptOptions,
): Promise<
  types.InferredJWTResult<
    types.JWTDecryptResult<unknown>,
    InferredPayloadType &
      ([PayloadType] extends [object] ? unknown : unknown extends PayloadType ? unknown : never)
  >
>
/** @ignore */
export function jwtDecrypt<
  PayloadType,
  KeyType extends types.CryptoKey | Uint8Array,
  InferredPayloadType,
>(
  jwt: string | Uint8Array,
  getKey: JWTDecryptGetKey<KeyType>,
  options?: JWTDecryptOptions,
): Promise<
  types.InferredJWTResult<
    types.JWTDecryptResult<unknown>,
    InferredPayloadType &
      ([PayloadType] extends [object] ? unknown : unknown extends PayloadType ? unknown : never)
  > &
    types.ResolvedKey<KeyType>
>
/** @ignore */
export function jwtDecrypt<
  PayloadType,
  KeyType extends types.KeyInput | JWTDecryptGetKey,
  InferredPayloadType,
>(
  jwt: string | Uint8Array,
  key: KeyType,
  options?: JWTDecryptOptions,
): Promise<
  types.InferredJWTResult<
    types.JWTDecryptResult<unknown>,
    InferredPayloadType &
      ([PayloadType] extends [object] ? unknown : unknown extends PayloadType ? unknown : never)
  > &
    Partial<types.ResolvedKey>
>

/**
 * Authenticates and decrypts a JWT in JWE Compact Serialization and validates its JWT Claims Set.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/jwt/decrypt'`.
 *
 * @example
 *
 * ```js
 * const secret = jose.base64url.decode(
 *   '3rVRnHfh65XAlc_Zo_vh4QHqibhiV2j6oliDhTquR6BXawLj96iZFOEJ070byJsGokW-n-O_hUXj4vJTsyzhcA',
 * )
 * const jwt =
 *   'eyJhbGciOiJkaXIiLCJlbmMiOiJBMjU2Q0JDLUhTNTEyIn0..iqbhbzt1evf9YaBrBpxjNw.ou0by_2AifDXwoWu8bN5n5JcdLUKv4t-yW1IQlRvORkd-KcWuu0vJUT0QWwa0E0aVwstwwfp6gu7dZCfej8w1g9MAUavc-Quyc5hPM9kR_UFhok5a_aB_LA-0Pxq20vzHDFDNe29wAYWOEacZsVSHQ.Q6z5xYTbfZIXb9MASH2Veu6QGo2n-O2btINepLf4DPM'
 *
 * const { payload, protectedHeader } = await jose.jwtDecrypt(jwt, secret, {
 *   issuer: 'urn:example:issuer',
 *   audience: 'urn:example:audience',
 * })
 *
 * console.log(protectedHeader)
 * console.log(payload)
 * ```
 *
 * @param jwt JSON Web Token value (encoded as JWE).
 * @param key Private key or shared secret to authenticate and decrypt the JWT with. See
 *   {@link https://github.com/panva/jose/issues/210#jwe-alg Algorithm Key Requirements}.
 * @param options JWT Decryption and JWT Claims Set validation options.
 */
export function jwtDecrypt<PayloadType = types.JWTPayload>(
  jwt: string | Uint8Array,
  key: types.KeyInput,
  options?: JWTDecryptOptions,
): Promise<types.JWTDecryptResult<PayloadType>>
/**
 * Decrypts a JWT and validates its claims, returning the dynamically
 * {@link types.ResolvedKey.key resolved key}.
 *
 * @param jwt JSON Web Token value (encoded as JWE).
 * @param getKey Function resolving a private key or shared secret to authenticate and decrypt the
 *   JWT with. See
 *   {@link https://github.com/panva/jose/issues/210#jwe-alg Algorithm Key Requirements}.
 * @param options JWT Decryption and JWT Claims Set validation options.
 */
export function jwtDecrypt<
  PayloadType = types.JWTPayload,
  KeyType extends types.CryptoKey | Uint8Array = types.CryptoKey | Uint8Array,
>(
  jwt: string | Uint8Array,
  getKey: JWTDecryptGetKey<KeyType>,
  options?: JWTDecryptOptions,
): Promise<types.JWTDecryptResult<PayloadType> & types.ResolvedKey<KeyType>>
/**
 * Accepts a key or key resolver. Use this overload when forwarding either form; the result includes
 * `key` only when a resolver was used.
 *
 * @param jwt JSON Web Token value (encoded as JWE).
 * @param key Private key or shared secret, or a function resolving one, to authenticate and decrypt
 *   the JWT with. See
 *   {@link https://github.com/panva/jose/issues/210#jwe-alg Algorithm Key Requirements}.
 * @param options JWT Decryption and JWT Claims Set validation options.
 */
export function jwtDecrypt<PayloadType = types.JWTPayload>(
  jwt: string | Uint8Array,
  key: types.KeyInput | JWTDecryptGetKey,
  options?: JWTDecryptOptions,
): Promise<types.JWTDecryptResult<PayloadType> & Partial<types.ResolvedKey>>
export async function jwtDecrypt(
  jwt: string | Uint8Array,
  key: types.KeyInput | JWTDecryptGetKey,
  options?: JWTDecryptOptions,
) {
  const { plaintext, ...result } = await decryptCompact(
    jwt,
    prepareDecrypt(options),
    key as types.KeyInput | DecryptGetKey,
  )
  const { protectedHeader } = result
  // RFC 7519, Section 7.2, step 10: parse and validate the JWT Claims Set.
  const payload = validateClaimsSet(protectedHeader, plaintext, options)

  // RFC 7519, Section 5.3: compare replicated claims with the encrypted Claims Set.
  // The audience-array comparison below requires the same element order.
  for (const claim of ['iss', 'sub', 'aud'] as const) {
    if (
      protectedHeader[claim] !== undefined &&
      (claim === 'aud'
        ? JSON.stringify(protectedHeader.aud) !== JSON.stringify(payload.aud)
        : protectedHeader[claim] !== payload[claim])
    ) {
      throw new JWTClaimValidationFailed(
        `replicated "${claim}" claim header parameter mismatch`,
        payload,
        claim,
        'mismatch',
      )
    }
  }

  return { payload, ...result }
}
