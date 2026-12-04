/**
 * JSON Web Key Thumbprint and JSON Web Key Thumbprint URI
 *
 * @module
 */

import { digest, encode } from '../lib/buffer_utils.js'
import { encode as b64u } from '../util/base64url.js'
import { JOSENotSupported, JWKInvalid } from '../util/errors.js'
import { isKeyLike, invalidKeyInput, snapshotJwk } from '../lib/key.js'
import { isObject } from '../lib/validate.js'
import { exportJWK } from '../key/export.js'

import type * as types from '../types.d.ts'

const digestNames = {
  sha256: 'SHA-256',
  sha384: 'SHA-384',
  sha512: 'SHA-512',
  'sha3-256': 'SHA3-256',
  'sha3-384': 'SHA3-384',
  'sha3-512': 'SHA3-512',
}

const check = (value: unknown, description: string) => {
  if (typeof value !== 'string' || !value) {
    throw new JWKInvalid(`${description} missing or invalid`)
  }
}

/**
 * Calculates a base64url-encoded JWK Thumbprint. CryptoKey inputs must be extractable.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/jwk/thumbprint'`.
 *
 * @example
 *
 * ```js
 * const { publicKey } = await jose.generateKeyPair('ML-DSA-44')
 * const jwk = await jose.exportJWK(publicKey)
 * const thumbprint = await jose.calculateJwkThumbprint(jwk)
 *
 * console.log(thumbprint)
 * ```
 *
 * @param key Key to calculate the thumbprint for.
 * @param digestAlgorithm Digest algorithm. Defaults to "sha256".
 *
 * @see {@link https://www.rfc-editor.org/info/rfc7638/#section-3 RFC 7638, Section 3}
 */
export async function calculateJwkThumbprint(
  key: types.JWK | types.CryptoKey | types.KeyObject,
  digestAlgorithm?: 'sha256' | 'sha384' | 'sha512' | 'sha3-256' | 'sha3-384' | 'sha3-512',
): Promise<string> {
  let jwk: types.JWK
  if (isObject<types.JWK>(key)) {
    jwk = snapshotJwk(key)
    if (typeof jwk.kty !== 'string') {
      throw new TypeError(invalidKeyInput(key, 'CryptoKey', 'KeyObject', 'JSON Web Key'))
    }
  } else if (isKeyLike(key)) {
    jwk = snapshotJwk(await exportJWK(key))
  } else {
    throw new TypeError(invalidKeyInput(key, 'CryptoKey', 'KeyObject', 'JSON Web Key'))
  }

  digestAlgorithm ??= 'sha256'

  if (typeof digestAlgorithm !== 'string' || !Object.hasOwn(digestNames, digestAlgorithm)) {
    throw new TypeError(
      'digestAlgorithm must be one of "sha256", "sha384", "sha512", "sha3-256", "sha3-384", or "sha3-512"',
    )
  }

  // RFC 7638, Section 3, step 1 and Section 3.2: required members in lexicographic order.
  let requiredMembers: types.JWK
  switch (jwk.kty) {
    // RFC 9964, Section 6: AKP thumbprints include alg, kty and pub.
    case 'AKP':
      check(jwk.alg, '"alg" (Algorithm) Parameter')
      check(jwk.pub, '"pub" (Public key) Parameter')
      requiredMembers = { alg: jwk.alg, kty: jwk.kty, pub: jwk.pub }
      break
    case 'EC':
      check(jwk.crv, '"crv" (Curve) Parameter')
      check(jwk.x, '"x" (X Coordinate) Parameter')
      check(jwk.y, '"y" (Y Coordinate) Parameter')
      requiredMembers = { crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }
      break
    // RFC 8037, Section 2: OKP thumbprints include crv, kty and x.
    case 'OKP':
      check(jwk.crv, '"crv" (Subtype of Key Pair) Parameter')
      check(jwk.x, '"x" (Public Key) Parameter')
      requiredMembers = { crv: jwk.crv, kty: jwk.kty, x: jwk.x }
      break
    case 'RSA':
      check(jwk.e, '"e" (Exponent) Parameter')
      check(jwk.n, '"n" (Modulus) Parameter')
      requiredMembers = { e: jwk.e, kty: jwk.kty, n: jwk.n }
      break
    case 'oct':
      if (typeof jwk.k !== 'string') {
        throw new JWKInvalid('"k" (Key Value) Parameter missing or invalid')
      }
      requiredMembers = { k: jwk.k, kty: jwk.kty }
      break
    default:
      throw new JOSENotSupported('"kty" (Key Type) Parameter missing or unsupported')
  }

  // RFC 7638, Section 3, step 2: hash the UTF-8 representation (ASCII for these members).
  const thumbprintInput = encode(JSON.stringify(requiredMembers))
  return b64u(await digest(digestNames[digestAlgorithm], thumbprintInput))
}

/**
 * Calculates a JWK Thumbprint URI. CryptoKey inputs must be extractable.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/jwk/thumbprint'`.
 *
 * @example
 *
 * ```js
 * const { publicKey } = await jose.generateKeyPair('ML-DSA-44')
 * const jwk = await jose.exportJWK(publicKey)
 * const thumbprintUri = await jose.calculateJwkThumbprintUri(jwk)
 *
 * console.log(thumbprintUri)
 * ```
 *
 * @param key Key to calculate the thumbprint for.
 * @param digestAlgorithm Digest algorithm. Defaults to "sha256".
 *
 * @see {@link https://www.rfc-editor.org/info/rfc9278/#section-3 RFC 9278, Section 3}
 */
export async function calculateJwkThumbprintUri(
  key: types.CryptoKey | types.KeyObject | types.JWK,
  digestAlgorithm?: 'sha256' | 'sha384' | 'sha512' | 'sha3-256' | 'sha3-384' | 'sha3-512',
): Promise<string> {
  digestAlgorithm ??= 'sha256'
  const thumbprint = await calculateJwkThumbprint(key, digestAlgorithm)
  // RFC 9278, Sections 3-4: URI namespace, registered hash name, and encoded thumbprint.
  return `urn:ietf:params:oauth:jwk-thumbprint:${digestNames[digestAlgorithm].toLowerCase()}:${thumbprint}`
}
