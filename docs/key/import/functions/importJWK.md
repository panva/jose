# Function: importJWK()

## [💗 Help the project](https://github.com/sponsors/panva)

Support from the community to continue maintaining and improving this module is welcome. If you find the module useful, please consider supporting the project by [becoming a sponsor](https://github.com/sponsors/panva).

▸ **importJWK**\<`JWKType`\>(`jwk`, `alg?`, `options?`): [`Promise`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Promise)\<[`ImportedJWK`](../type-aliases/ImportedJWK.md)\<`JWKType`\>\>

Imports JWK key material as a [CryptoKey](https://developer.mozilla.org/docs/Web/API/CryptoKey) or [Uint8Array](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array) using the selected
algorithm.

Asymmetric imports require either the `alg` argument or `jwk.alg`. For RSA, EC, and OKP keys, an
explicit `alg` argument takes precedence over `jwk.alg`, even when they disagree. For AKP keys,
`jwk.alg` is required and an explicit `alg` argument must match it.

> [!NOTE]\
> Asymmetric imports require an algorithm, which determines the key's signature or encryption
> purpose, so the JWK `use` parameter is ignored during import. CryptoKey imports still honor
> `key_ops` and `ext`, with `options.extractable` overriding `ext` when set. Returned CryptoKeys
> remain subject to their native algorithm and key usage restrictions, but do not retain all
> original JOSE metadata.

> [!NOTE]\
> Symmetric JWKs (`kty: "oct"`) return [Uint8Array](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array). Their `alg`, `use`, and `key_ops`
> metadata do not constrain subsequent use of those bytes.

When an existing JWK's `alg`, `use`, and `key_ops` should be checked against the operation, pass
the JWK directly to signing, verification, encryption, or decryption operations. See the direct
JWK examples in [SignJWT](../../../jwt/sign/classes/SignJWT.md) and [jwtVerify](../../../jwt/verify/functions/jwtVerify.md).

This function is exported (as a named export) from the main `'jose'` module entry point as well
as from its subpath export `'jose/key/import'`.

## Type Parameters

| Type Parameter |
| ------ |
| `JWKType` *extends* [`JWK`](../../../types/type-aliases/JWK.md) |

## Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `jwk` | `JWKType` | JSON Web Key. |
| `alg?` | `string` | JSON Web Algorithm identifier to use for importing the key material. Defaults to `jwk.alg`. For AKP keys, it must match the required `jwk.alg`. See [Algorithm Key Requirements](https://github.com/panva/jose/issues/210). |
| `options?` | [`KeyImportOptions`](../interfaces/KeyImportOptions.md) | Key import options, including the `extractable` override for CryptoKey imports. |

## Returns

[`Promise`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Promise)\<[`ImportedJWK`](../type-aliases/ImportedJWK.md)\<`JWKType`\>\>

## Example

Given the base64url-encoded public key bytes in `pub`

```js
const jwk = { kty: 'AKP', alg: 'ML-DSA-44', pub }
const publicKey = await jose.importJWK(jwk)
```
