# key/import

Cryptographic key import functions

## See

 - [RFC 7468, Section 10: PKCS #8](https://www.rfc-editor.org/info/rfc7468/#section-10)
 - [RFC 7468, Section 13: SubjectPublicKeyInfo](https://www.rfc-editor.org/info/rfc7468/#section-13)

## Interfaces

| Interface | Description |
| ------ | ------ |
| [KeyImportOptions](interfaces/KeyImportOptions.md) | Key import options. |
| [RawPublicKeyImportOptions](interfaces/RawPublicKeyImportOptions.md) | Raw public key import options. |

## Type Aliases

| Type Alias | Description |
| ------ | ------ |
| [ImportedJWK](type-aliases/ImportedJWK.md) | Maps a JWK key type to the value returned by [importJWK](functions/importJWK.md). An "oct" JWK returns [Uint8Array](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array); other supported key types return [CryptoKey](../../types/type-aliases/CryptoKey.md). A JWK whose "kty" is not statically known resolves to their union. |

## Functions

| Function | Description |
| ------ | ------ |
| [importJWK](functions/importJWK.md) | Imports a JWK as a [CryptoKey](https://developer.mozilla.org/docs/Web/API/CryptoKey) or [Uint8Array](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array). Asymmetric imports require either the "alg" argument or JWK "alg" parameter. For AKP keys, the JWK "alg" parameter is required and must match the argument when provided. |
| [importPKCS8](functions/importPKCS8.md) | Imports a PEM-encoded PKCS #8 string as a [CryptoKey](https://developer.mozilla.org/docs/Web/API/CryptoKey). |
| [importRawPublic](functions/importRawPublic.md) | Imports a public key from raw bytes. |
| [importRawSeed](functions/importRawSeed.md) | Imports a private key from a raw seed. |
| [importSPKI](functions/importSPKI.md) | Imports a PEM-encoded SPKI string as a [CryptoKey](https://developer.mozilla.org/docs/Web/API/CryptoKey). |
| [importX509](functions/importX509.md) | Imports a PEM-encoded X.509 certificate's public key as a [CryptoKey](https://developer.mozilla.org/docs/Web/API/CryptoKey). |
