/**
 * Decrypting JSON Web Encryption (JWE) in Flattened JSON Serialization
 *
 * @module
 *
 * @see {@link https://www.rfc-editor.org/info/rfc7516/#section-7.2.2 RFC 7516, Section 7.2.2}
 */

import type * as types from '../../types.d.ts'
import { JWEInvalid } from '../../util/errors.js'
import { isObject } from '../../lib/validate.js'
import {
  prepareDecrypt,
  decryptJWE,
  checkRecipient,
  snapshotSharedJWE,
  snapshotRecipientJWE,
} from '../../lib/jwe_decrypt.js'

/**
 * Resolves a key for Flattened JWE decryption from unverified headers and token data.
 *
 * @typeParam KeyType Type definition of the keys the function resolves. Narrowing it is what lets
 *   {@link types.ResolvedKey.key ResolvedKey.key} be inferred at the call site.
 */
export interface FlattenedDecryptGetKey<
  KeyType extends types.CryptoKey | Uint8Array = types.CryptoKey | Uint8Array,
> extends types.GetKeyFunction<
  types.JWEHeaderParameters | undefined,
  types.FlattenedJWE,
  KeyType | types.KeyObject | types.JWK
> {}

/**
 * Authenticates and decrypts a flattened JWE JSON Serialization.
 *
 * This function is exported (as a named export) from the main `'jose'` module entry point as well
 * as from its subpath export `'jose/jwe/flattened/decrypt'`.
 *
 * @example
 *
 * ```js
 * const alg = 'HPKE-9'
 * const { publicKey, privateKey } = await jose.generateKeyPair(alg)
 * const encoder = new TextEncoder()
 * const jwe = await new jose.FlattenedEncrypt(
 *   encoder.encode('It’s a dangerous business, Frodo, going out your door.'),
 * )
 *   .setProtectedHeader({ alg })
 *   .setAdditionalAuthenticatedData(encoder.encode('The Fellowship of the Ring'))
 *   .encrypt(publicKey)
 *
 * const { plaintext, protectedHeader, additionalAuthenticatedData } =
 *   await jose.flattenedDecrypt(jwe, privateKey)
 *
 * console.log(protectedHeader)
 * const decoder = new TextDecoder()
 * console.log(decoder.decode(plaintext))
 * console.log(decoder.decode(additionalAuthenticatedData))
 * ```
 *
 * @param jwe Flattened JWE.
 * @param key Private key or shared secret. See
 *   {@link https://github.com/panva/jose/issues/210#jwe-alg Algorithm Key Requirements}.
 * @param options JWE Decryption options.
 */
export function flattenedDecrypt(
  jwe: types.FlattenedJWE,
  key: types.KeyInput,
  options?: types.DecryptOptions,
): Promise<types.FlattenedDecryptResult>
/**
 * Authenticates and decrypts a flattened JWE JSON Serialization with a dynamically resolved key,
 * included in the result.
 *
 * @param jwe Flattened JWE.
 * @param getKey Resolves a private key or shared secret from unverified token data.
 * @param options JWE Decryption options.
 */
export function flattenedDecrypt<
  KeyType extends types.CryptoKey | Uint8Array = types.CryptoKey | Uint8Array,
>(
  jwe: types.FlattenedJWE,
  getKey: FlattenedDecryptGetKey<KeyType>,
  options?: types.DecryptOptions,
): Promise<types.FlattenedDecryptResult & types.ResolvedKey<KeyType>>
/**
 * Authenticates and decrypts a flattened JWE JSON Serialization with a key or key resolver. The
 * result includes `key` only when a resolver is used.
 *
 * @param jwe Flattened JWE.
 * @param key Private key or shared secret, or a function resolving one.
 * @param options JWE Decryption options.
 */
export function flattenedDecrypt(
  jwe: types.FlattenedJWE,
  key: types.KeyInput | FlattenedDecryptGetKey,
  options?: types.DecryptOptions,
): Promise<types.FlattenedDecryptResult & Partial<types.ResolvedKey>>
export async function flattenedDecrypt(
  jwe: types.FlattenedJWE,
  key: types.KeyInput | FlattenedDecryptGetKey,
  options?: types.DecryptOptions,
) {
  if (!isObject(jwe)) {
    throw new JWEInvalid('Flattened JWE must be an object')
  }

  const shared = snapshotSharedJWE(jwe)
  const [recipient, , error] = snapshotRecipientJWE(jwe)
  if (!recipient) throw error
  const snapshot: types.FlattenedJWE = { ...shared, ...recipient }
  checkRecipient(snapshot)

  return decryptJWE(snapshot, prepareDecrypt(options), key)
}
