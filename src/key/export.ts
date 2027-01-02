/**
 * Cryptographic key export functions
 *
 * @module
 *
 * @see {@link https://www.rfc-editor.org/info/rfc7468/#section-10 RFC 7468, Section 10: PKCS #8}
 * @see {@link https://www.rfc-editor.org/info/rfc7468/#section-13 RFC 7468, Section 13: SubjectPublicKeyInfo}
 */

import { toSPKI as exportPublic, toPKCS8 as exportPrivate } from '../lib/asn1.js'
import { invalidKeyInput, isCryptoKey, isKeyObject } from '../lib/key.js'
import { encode as b64u } from '../util/base64url.js'
import { compositeKeyToJWK } from '../lib/composite_signature.js'

import type * as types from '../types.d.ts'

interface ExtractableKeyObject extends types.KeyObject {
  export(arg: { format: 'jwk' }): types.JWK
  export(): Uint8Array
}

/**
 * Exports a public key to PEM-encoded SPKI. CryptoKey inputs must be extractable.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/key/export'`.
 *
 * @example
 *
 * ```js
 * const spkiPem = await jose.exportSPKI(publicKey)
 *
 * console.log(spkiPem)
 * ```
 *
 * @param key Key to export.
 */
export function exportSPKI(key: types.CryptoKey | types.KeyObject): Promise<string> {
  return exportPublic(key)
}

/**
 * Exports a private key to PEM-encoded PKCS #8. CryptoKey inputs must be extractable.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/key/export'`.
 *
 * @example
 *
 * ```js
 * const pkcs8Pem = await jose.exportPKCS8(privateKey)
 *
 * console.log(pkcs8Pem)
 * ```
 *
 * @param key Key to export.
 */
export function exportPKCS8(key: types.CryptoKey | types.KeyObject): Promise<string> {
  return exportPrivate(key)
}

/**
 * Exports key material to JWK. CryptoKey inputs must be extractable.
 *
 * This is not a lossless serialization of an original JWK and its metadata. The exported JWK omits
 * `ext`, `key_ops`, and `use`. It also omits `alg`, except for AKP keys, where it is required by
 * the key type definition. Symmetric JWKs contain only `kty: "oct"` and the base64url-encoded key
 * value `k`.
 *
 * Applications must manage any policy metadata they need to persist. For locally generated
 * material, add metadata according to the application's intended policy.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/key/export'`.
 *
 * @example
 *
 * ```js
 * const { publicKey, privateKey } = await jose.generateKeyPair('ML-DSA-44', {
 *   extractable: true,
 * })
 * const privateJwk = await jose.exportJWK(privateKey)
 * const publicJwk = await jose.exportJWK(publicKey)
 *
 * console.log(privateJwk)
 * console.log(publicJwk)
 * ```
 *
 * @param key Key to export.
 */
export async function exportJWK(
  key: types.CryptoKey | types.KeyObject | Uint8Array,
): Promise<types.JWK> {
  const composite = compositeKeyToJWK(key)
  if (composite) return composite
  if (isKeyObject<ExtractableKeyObject>(key)) {
    if (key.type === 'secret') {
      key = key.export()
    } else {
      return key.export({ format: 'jwk' })
    }
  }
  // RFC 7518, Section 6.4.1: k is the base64url encoding of the symmetric key octets.
  if (key instanceof Uint8Array) {
    return {
      kty: 'oct',
      k: b64u(key),
    }
  }
  if (!isCryptoKey(key)) {
    throw new TypeError(invalidKeyInput(key, 'CryptoKey', 'KeyObject', 'Uint8Array'))
  }
  if (!key.extractable) {
    throw new TypeError('non-extractable CryptoKey cannot be exported as a JWK')
  }
  const jwk = (await crypto.subtle.exportKey('jwk', key)) as types.JWK
  // Export policy omits usage/extractability metadata. AKP retains its required alg
  // Parameter (RFC 9964, Section 3). Other key parameters are exported by Web Crypto.
  delete jwk.ext
  delete jwk.key_ops
  delete jwk.use
  if (jwk.kty !== 'AKP') delete jwk.alg
  for (const parameter of Object.keys(jwk) as (keyof types.JWK)[]) {
    if (jwk[parameter] === undefined) delete jwk[parameter]
  }
  return jwk
}
