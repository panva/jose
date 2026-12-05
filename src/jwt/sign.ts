/**
 * JSON Web Token (JWT) Signing (JWT is in JWS format)
 *
 * @module
 */

import { createCompactSignature } from '../lib/jws_sign.js'
import { JWTInvalid } from '../util/errors.js'
import { JWTClaimsBuilder, jwtClaimsSetBytes } from '../lib/jwt_claims_set.js'
import { assertNotSet } from '../lib/validate.js'
import type * as types from '../types.d.ts'

/** @param payload Initial JWT Claims Set. Defaults to an empty object. */
const SignJWT_base: new (payload?: types.JWTPayload) => types.ProduceJWT = JWTClaimsBuilder

/**
 * Produces JWTs in JWS Compact Serialization using a digital signature or MAC.
 *
 * This class is exported (as a named export) from the main `'jose'` module entry point as well as
 * from its subpath export `'jose/jwt/sign'`.
 *
 * @example
 *
 * Usage with a symmetric secret
 *
 * ```js
 * const secret = new TextEncoder().encode(
 *   'cc7e0d44fd473002f1c42167459001140ec6389b7353f8088f4d9a95f2f596f2',
 * )
 * const alg = 'HS256'
 *
 * const jwt = await new jose.SignJWT({ 'urn:example:claim': true })
 *   .setProtectedHeader({ alg })
 *   .setIssuedAt()
 *   .setIssuer('urn:example:issuer')
 *   .setAudience('urn:example:audience')
 *   .setExpirationTime('2h')
 *   .sign(secret)
 *
 * console.log(jwt)
 * ```
 *
 * @example
 *
 * Usage with a PKCS #8-encoded ML-DSA private key
 *
 * ```js
 * const alg = 'ML-DSA-44'
 * const { privateKey: generatedKey } = await jose.generateKeyPair(alg, { extractable: true })
 * const pkcs8 = await jose.exportPKCS8(generatedKey)
 * const privateKey = await jose.importPKCS8(pkcs8, alg)
 *
 * const jwt = await new jose.SignJWT({ 'urn:example:claim': true })
 *   .setProtectedHeader({ alg })
 *   .setIssuedAt()
 *   .setIssuer('urn:example:issuer')
 *   .setAudience('urn:example:audience')
 *   .setExpirationTime('2h')
 *   .sign(privateKey)
 *
 * console.log(jwt)
 * ```
 *
 * @example
 *
 * Usage with an ML-DSA private JWK
 *
 * ```js
 * const alg = 'ML-DSA-44'
 * const { privateKey: generatedKey } = await jose.generateKeyPair(alg, { extractable: true })
 * const jwk = await jose.exportJWK(generatedKey)
 * const privateKey = await jose.importJWK(jwk, alg)
 *
 * const jwt = await new jose.SignJWT({ 'urn:example:claim': true })
 *   .setProtectedHeader({ alg })
 *   .setIssuedAt()
 *   .setIssuer('urn:example:issuer')
 *   .setAudience('urn:example:audience')
 *   .setExpirationTime('2h')
 *   .sign(privateKey)
 *
 * console.log(jwt)
 * ```
 */
export class SignJWT extends SignJWT_base {
  #protectedHeader!: types.JWTHeaderParameters

  /**
   * Sets the JWS Protected Header. May only be called once.
   *
   * @param protectedHeader JWS Protected Header. Must contain an "alg" (JWS Algorithm) property.
   */
  setProtectedHeader(protectedHeader: types.JWTHeaderParameters): this {
    assertNotSet(this.#protectedHeader, 'setProtectedHeader')
    this.#protectedHeader = protectedHeader
    return this
  }

  /**
   * Signs and returns the JWT.
   *
   * @param key Private key or shared secret to sign the JWT with. See
   *   {@link https://github.com/panva/jose/issues/210#jws-alg Algorithm Key Requirements}.
   * @param options JWT Sign options.
   */
  async sign(key: types.KeyInput, options?: types.SignOptions): Promise<string> {
    return createCompactSignature(
      jwtClaimsSetBytes(this),
      this.#protectedHeader,
      options?.crit,
      key,
      () => {
        // RFC 7797, Section 7: JWTs must not use the unencoded payload option.
        throw new JWTInvalid('JWTs MUST NOT use unencoded payload')
      },
    )
  }
}
