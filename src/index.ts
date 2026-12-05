export { compactDecrypt } from './jwe/compact/decrypt.js'
export type { CompactDecryptGetKey } from './jwe/compact/decrypt.js'
export { flattenedDecrypt } from './jwe/flattened/decrypt.js'
export type { FlattenedDecryptGetKey } from './jwe/flattened/decrypt.js'
export { generalDecrypt } from './jwe/general/decrypt.js'
export type { GeneralDecryptGetKey } from './jwe/general/decrypt.js'
export { GeneralEncrypt } from './jwe/general/encrypt.js'
export type { Recipient } from './jwe/general/encrypt.js'

export { compactVerify } from './jws/compact/verify.js'
export type { CompactVerifyGetKey } from './jws/compact/verify.js'
export { flattenedVerify } from './jws/flattened/verify.js'
export type { FlattenedVerifyGetKey } from './jws/flattened/verify.js'
export { generalVerify } from './jws/general/verify.js'
export type { GeneralVerifyGetKey } from './jws/general/verify.js'

export { jwtVerify } from './jwt/verify.js'
export type { JWTVerifyOptions, JWTVerifyGetKey } from './jwt/verify.js'
export { jwtDecrypt } from './jwt/decrypt.js'
export type { JWTDecryptOptions, JWTDecryptGetKey } from './jwt/decrypt.js'

export { CompactEncrypt } from './jwe/compact/encrypt.js'
export { FlattenedEncrypt } from './jwe/flattened/encrypt.js'

export { CompactSign } from './jws/compact/sign.js'
export { FlattenedSign } from './jws/flattened/sign.js'
export { GeneralSign } from './jws/general/sign.js'
export type { Signature } from './jws/general/sign.js'

export { SignJWT } from './jwt/sign.js'
export { EncryptJWT } from './jwt/encrypt.js'

export { calculateJwkThumbprint, calculateJwkThumbprintUri } from './jwk/thumbprint.js'
export { EmbeddedJWK } from './jwk/embedded.js'

export { createLocalJWKSet } from './jwks/local.js'
export type { LocalJWKSet } from './jwks/local.js'
export { createRemoteJWKSet, jwksCache, customFetch } from './jwks/remote.js'
export type {
  RemoteJWKSet,
  RemoteJWKSetOptions,
  JWKSCacheInput,
  ExportedJWKSCache,
  FetchImplementation,
} from './jwks/remote.js'

export { UnsecuredJWT } from './jwt/unsecured.js'
export type { UnsecuredResult } from './jwt/unsecured.js'

export { exportPKCS8, exportSPKI, exportJWK } from './key/export.js'

export {
  importSPKI,
  importPKCS8,
  importX509,
  importJWK,
  importRawPublic,
  importRawSeed,
} from './key/import.js'
export type {
  ImportRawPublicAlgorithm,
  ImportRawSeedAlgorithm,
  KeyImportOptions,
  RawPublicKeyImportCurve,
  RawPublicKeyImportOptions,
} from './key/import.js'

export { decodeProtectedHeader } from './util/decode_protected_header.js'
export { decodeJwt } from './util/decode_jwt.js'
export type { ProtectedHeaderParameters } from './util/decode_protected_header.js'

import * as errors from './util/errors.js'
export { errors }

export { generateKeyPair } from './key/generate_key_pair.js'
export type {
  GenerateKeyPairAlgorithm,
  GenerateKeyPairResult,
  GenerateKeyPairOptions,
} from './key/generate_key_pair.js'
export { generateSecret } from './key/generate_secret.js'
export type { GenerateSecretAlgorithm, GenerateSecretOptions } from './key/generate_secret.js'

import * as base64url from './util/base64url.js'
export { base64url }

export type {
  AnyJWK,
  CompactDecryptResult,
  CompactJWEHeaderParameters,
  CompactJWSHeaderParameters,
  CompactVerifyResult,
  CritOption,
  CryptoKey,
  DecryptOptions,
  EncryptOptions,
  FlattenedDecryptResult,
  FlattenedJWE,
  FlattenedJWS,
  FlattenedJWSInput,
  FlattenedVerifyResult,
  GeneralDecryptResult,
  GeneralJWE,
  GeneralJWS,
  GeneralJWSInput,
  GeneralVerifyResult,
  GetKeyFunction,
  JoseHeaderParameters,
  JSONWebKeySet,
  JWEContentEncryptionAlgorithm,
  JWEHeaderParameters,
  JWEKeyManagementAlgorithm,
  JWEKeyManagementHeaderParameters,
  JWK_AKP_Private,
  JWK_AKP_Public,
  JWK_EC_Private,
  JWK_EC_Public,
  JWK_oct,
  JWK_OKP_Private,
  JWK_OKP_Public,
  JWK_RSA_Private,
  JWK_RSA_Public,
  JWK,
  JWKKeyType,
  JWKParameters,
  JWSAlgorithm,
  JWSHeaderParameters,
  JWTClaimVerificationOptions,
  JWTDecryptResult,
  JWTHeaderParameters,
  JWTPayload,
  JWTVerifyResult,
  KeyInput,
  KeyObject,
  ProduceJWT,
  ResolvedKey,
  SignOptions,
  VerifyOptions,
} from './types.d.ts'

/**
 * Identified the loaded runtime-specific build in prior releases; now always `"WebCryptoAPI"`.
 *
 * @deprecated Remove any runtime branching on this value; it is always `"WebCryptoAPI"`.
 */
export const cryptoRuntime = 'WebCryptoAPI'
