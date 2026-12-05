/**
 * Verification using a JWK Embedded in a JWS Header
 *
 * @module
 */

import type * as types from '../types.d.ts'
import { jwkToKey, normalizeJwk } from '../lib/key.js'
import { jwsAlgorithm } from '../lib/jws_algorithms.js'
import { isObject } from '../lib/validate.js'
import { JWSInvalid } from '../util/errors.js'

/**
 * Resolves a verification key from an embedded "jwk" (JSON Web Key) Header Parameter. This key
 * resolver opts JWS and JWT verification into trusting a public key supplied by the token. Use the
 * verification function's `algorithms` option to restrict accepted algorithms.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/jwk/embedded'`.
 *
 * @example
 *
 * ```js
 * const alg = 'ML-DSA-44'
 * const { publicKey, privateKey } = await jose.generateKeyPair(alg)
 * const jwk = await jose.exportJWK(publicKey)
 *
 * const jwt = await new jose.SignJWT()
 *   .setProtectedHeader({ alg, jwk })
 *   .setIssuer('urn:example:issuer')
 *   .setAudience('urn:example:audience')
 *   .setIssuedAt()
 *   .sign(privateKey)
 *
 * const { payload, protectedHeader } = await jose.jwtVerify(jwt, jose.EmbeddedJWK, {
 *   issuer: 'urn:example:issuer',
 *   audience: 'urn:example:audience',
 * })
 *
 * console.log(protectedHeader)
 * console.log(payload)
 * ```
 *
 * @param protectedHeader JWS Protected Header.
 * @param token The consumed JWS token.
 *
 * @returns The public key from the JWS "jwk" (JSON Web Key) Header Parameter.
 */
export async function EmbeddedJWK(
  protectedHeader?: types.JWSHeaderParameters,
  token?: types.FlattenedJWSInput,
): Promise<types.CryptoKey> {
  const joseHeader = {
    ...protectedHeader,
    ...token?.header,
  }
  if (!isObject(joseHeader.jwk)) {
    throw new JWSInvalid('"jwk" (JSON Web Key) Header Parameter must be a JSON object')
  }

  let jwk: types.JWK
  try {
    jwk = normalizeJwk(joseHeader.jwk)
  } catch (cause) {
    throw new JWSInvalid('Invalid Embedded JWK', { cause })
  }

  const entry = jwsAlgorithm(joseHeader.alg)
  // RFC 7517, Sections 4.2 and 4.4: respect declared key use and algorithm.
  if (jwk.use !== undefined && jwk.use !== 'sig') {
    throw new JWSInvalid('Invalid Embedded JWK, its "use" must be "sig" when present')
  }
  if (jwk.alg !== undefined && jwk.alg !== entry.alg) {
    throw new JWSInvalid(`Invalid Embedded JWK, its "alg" must be "${entry.alg}" when present`)
  }
  const key = await jwkToKey(entry, jwk, true)

  // RFC 7515, Section 4.1.3: the jwk Header Parameter represents a public key.
  if (key.type !== 'public') {
    throw new JWSInvalid('"jwk" (JSON Web Key) Header Parameter must be a public key')
  }

  return key
}
