/**
 * Encrypting JSON Web Encryption (JWE) in General JSON Serialization
 *
 * @module
 *
 * @see {@link https://www.rfc-editor.org/info/rfc7516/#section-7.2.1 RFC 7516, Section 7.2.1}
 */

import type * as types from '../../types.d.ts'
import { assertNotSet, assertUint8Array } from '../../lib/validate.js'
import { JWEInvalid } from '../../util/errors.js'
import { generateCek } from '../../lib/content_encryption.js'
import { encode as b64u } from '../../util/base64url.js'
import { checkDisjoint, checkEncryptHeaders, encryptJWE } from '../../lib/jwe_encrypt.js'
import { encryptKeyManagement } from '../../lib/key_management.js'
import type { CheckedHeaders, EncryptInput } from '../../lib/jwe_encrypt.js'
import {
  checkPostQuantumRecipients,
  isJWECEKTransport,
  jweAlgorithm,
} from '../../lib/jwe_algorithms.js'
import type { JWECEKTransportAlgorithm } from '../../lib/jwe_algorithms.js'

/** Configures an individual recipient in a General JWE. */
export interface Recipient {
  /**
   * Sets the JWE Per-Recipient Unprotected Header. May only be called once.
   *
   * @param unprotectedHeader JWE Per-Recipient Unprotected Header.
   */
  setUnprotectedHeader(unprotectedHeader: types.JWEHeaderParameters): Recipient

  /**
   * Sets key management inputs such as ECDH-ES "apu"/"apv" or PBES2 "p2c". Use this method instead
   * of header setters; the resulting parameters are added to the JOSE Header. May only be called
   * once.
   *
   * @param parameters JWE Key Management parameters.
   */
  setKeyManagementParameters(parameters: types.JWEKeyManagementHeaderParameters): Recipient

  /**
   * Adds another recipient to the enclosing {@link GeneralEncrypt} and returns its configuration.
   *
   * @param key Public key or shared secret. See
   *   {@link https://github.com/panva/jose/issues/210#jwe-alg Algorithm Key Requirements}.
   * @param options JWE Encryption options.
   */
  addRecipient(key: types.KeyInput, options?: types.CritOption): Recipient

  /**
   * Encrypts for all recipients on the enclosing {@link GeneralEncrypt}, using their configured
   * keys.
   */
  encrypt(): Promise<types.GeneralJWE>

  /** Returns the enclosing {@link GeneralEncrypt} instance. */
  done(): GeneralEncrypt
}

type RecipientState = [
  unprotectedHeader: types.JWEHeaderParameters | undefined,
  keyManagementParameters: types.JWEKeyManagementHeaderParameters | undefined,
  key: types.KeyInput,
  crit: types.CritOption['crit'],
]

class IndividualRecipient implements Recipient {
  #parent: GeneralEncrypt
  state: RecipientState

  constructor(enc: GeneralEncrypt, key: types.KeyInput, crit: types.CritOption['crit']) {
    this.#parent = enc
    this.state = [undefined, undefined, key, crit]
  }

  setUnprotectedHeader(unprotectedHeader: types.JWEHeaderParameters): this {
    assertNotSet(this.state[0], 'setUnprotectedHeader')
    this.state[0] = unprotectedHeader
    return this
  }

  setKeyManagementParameters(parameters: types.JWEKeyManagementHeaderParameters): this {
    assertNotSet(this.state[1], 'setKeyManagementParameters')
    this.state[1] = parameters
    return this
  }

  addRecipient(...args: Parameters<GeneralEncrypt['addRecipient']>) {
    return this.#parent.addRecipient(...args)
  }

  encrypt(...args: Parameters<GeneralEncrypt['encrypt']>) {
    return this.#parent.encrypt(...args)
  }

  done() {
    return this.#parent
  }
}

/**
 * Produces general JWE JSON Serialization using authenticated encryption.
 *
 * This class is exported (as a named export) from the main `'jose'` module entry point as well as
 * from its subpath export `'jose/jwe/general/encrypt'`.
 *
 * @example
 *
 * ```js
 * const hpke9 = await jose.generateKeyPair('HPKE-9-KE')
 * const hpke12 = await jose.generateKeyPair('HPKE-12-KE')
 *
 * const jwe = await new jose.GeneralEncrypt(
 *   new TextEncoder().encode('It’s a dangerous business, Frodo, going out your door.'),
 * )
 *   .setProtectedHeader({ enc: 'A256GCM' })
 *   .addRecipient(hpke9.publicKey)
 *   .setUnprotectedHeader({ alg: 'HPKE-9-KE' })
 *   .addRecipient(hpke12.publicKey)
 *   .setUnprotectedHeader({ alg: 'HPKE-12-KE' })
 *   .encrypt()
 *
 * console.log(jwe)
 * ```
 */
export class GeneralEncrypt {
  #plaintext: Uint8Array

  #recipients: IndividualRecipient[] = []

  #protectedHeader!: types.JWEHeaderParameters

  #sharedUnprotectedHeader!: types.JWEHeaderParameters

  #aad!: Uint8Array

  /**
   * Creates an encryptor for general JWE JSON Serialization.
   *
   * @param plaintext Binary representation of the plaintext to encrypt.
   */
  constructor(plaintext: Uint8Array) {
    this.#plaintext = plaintext
  }

  /**
   * Adds a recipient and returns its configuration.
   *
   * @param key Public key or shared secret. See
   *   {@link https://github.com/panva/jose/issues/210#jwe-alg Algorithm Key Requirements}.
   * @param options JWE Encryption options.
   */
  addRecipient(key: types.KeyInput, options?: types.CritOption): Recipient {
    const recipient = new IndividualRecipient(this, key, options?.crit)
    this.#recipients.push(recipient)
    return recipient
  }

  /**
   * Sets the JWE Protected Header. May only be called once.
   *
   * @param protectedHeader JWE Protected Header object.
   */
  setProtectedHeader(protectedHeader: types.JWEHeaderParameters): this {
    assertNotSet(this.#protectedHeader, 'setProtectedHeader')
    this.#protectedHeader = protectedHeader
    return this
  }

  /**
   * Sets the JWE Shared Unprotected Header. May only be called once.
   *
   * @param sharedUnprotectedHeader JWE Shared Unprotected Header object.
   */
  setSharedUnprotectedHeader(sharedUnprotectedHeader: types.JWEHeaderParameters): this {
    assertNotSet(this.#sharedUnprotectedHeader, 'setSharedUnprotectedHeader')
    this.#sharedUnprotectedHeader = sharedUnprotectedHeader
    return this
  }

  /**
   * Sets the JWE AAD, which is integrity protected but not encrypted.
   *
   * Its base64url encoding is combined with the Encoded Protected Header to form the Additional
   * Authenticated Data encryption parameter. See
   * {@link https://www.ietf.org/archive/id/draft-ietf-jose-hpke-encrypt-22.html#section-7.1 draft-ietf-jose-hpke-encrypt-22, Section 7.1, step 15}.
   *
   * @param aad JWE Additional Authenticated Data (JWE AAD).
   */
  setAdditionalAuthenticatedData(aad: Uint8Array): this {
    this.#aad = aad
    return this
  }

  /** Encrypts the plaintext and returns the general JWE JSON Serialization. */
  async encrypt(): Promise<types.GeneralJWE> {
    if (!this.#recipients.length) {
      throw new JWEInvalid('at least one recipient must be added')
    }

    assertUint8Array(this.#plaintext, 'plaintext')

    const multiple = this.#recipients.length > 1
    let enc: string | undefined
    let protectedHeader = this.#protectedHeader
    let sharedUnprotectedHeader = this.#sharedUnprotectedHeader
    const recipients: [input: EncryptInput, headers: CheckedHeaders, key: types.KeyInput][] = []
    for (const recipient of this.#recipients) {
      const [unprotectedHeader, keyManagementParameters, key, crit] = recipient.state

      const input: EncryptInput = [
        this.#plaintext,
        protectedHeader,
        unprotectedHeader,
        sharedUnprotectedHeader,
        this.#aad,
        undefined,
        undefined,
        keyManagementParameters,
        crit,
        multiple,
      ]
      const headers = checkEncryptHeaders(input, undefined, recipients.length > 0)
      if (!recipients.length) {
        protectedHeader = input[1]!
        sharedUnprotectedHeader = input[3]!
      }
      recipients.push([input, headers, key])

      const [{ alg, enc: recipientEnc }, , algEntry] = headers
      // draft-ietf-jose-hpke-encrypt-22, Section 7.2, step 7: Integrated Encryption, Direct
      // Encryption, and Direct Key Agreement require one recipient.
      if (multiple && algEntry && !isJWECEKTransport(algEntry)) {
        throw new JWEInvalid(`"${alg}" alg may only have a single recipient`)
      }

      if (!enc) {
        enc = recipientEnc
      } else if (enc !== recipientEnc) {
        throw new JWEInvalid(
          'JWE "enc" (Encryption Algorithm) Header Parameter must be the same for all recipients',
        )
      }
    }

    for (const [, headers] of recipients) {
      headers[2] ??= jweAlgorithm(headers[0].alg)
    }
    if (multiple) {
      checkPostQuantumRecipients(recipients.map(([, headers]) => headers[2]))
    }
    const [firstInput, firstHeaders, firstKey] = recipients[0]
    // draft-ietf-jose-hpke-encrypt-22, Section 7.1, steps 2 and 9: reuse one CEK.
    const cek = multiple ? generateCek(firstHeaders[1]!) : undefined
    firstInput[5] = cek
    const { encrypted_key, header, ...shared } = await encryptJWE(
      firstInput,
      firstHeaders,
      firstKey,
    )

    const jwe: types.GeneralJWE = {
      ...shared,
      recipients: [{}],
    }
    if (encrypted_key) jwe.recipients[0].encrypted_key = encrypted_key
    if (header) jwe.recipients[0].header = header

    // RFC 7516, Section 7.2.1: all recipients share the ciphertext, IV, and Authentication Tag.
    for (let i = 1; i < recipients.length; i++) {
      const [input, [joseHeader, encEntry, algEntry], key] = recipients[i]
      const unprotectedHeader = input[2]

      const [, encryptedKey, parameters] = await encryptKeyManagement(
        algEntry as JWECEKTransportAlgorithm,
        encEntry!,
        key,
        joseHeader,
        cek,
        input[7],
      )
      const target: types.GeneralJWE['recipients'][number] = {
        encrypted_key: b64u(encryptedKey!),
      }
      if (unprotectedHeader || parameters) {
        const header: types.JWEHeaderParameters = { ...unprotectedHeader, ...parameters }
        // The generated Key Management Parameters join the JWE Per-Recipient Unprotected Header
        // only after the headers were checked, so a name they collide with in another header would
        // otherwise reach the result.
        if (parameters) checkDisjoint(input[1], header, input[3])
        target.header = header
      }
      jwe.recipients.push(target)
    }

    return jwe
  }
}
