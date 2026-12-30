# Function: exportJWK()

## [💗 Help the project](https://github.com/sponsors/panva)

Support from the community to continue maintaining and improving this module is welcome. If you find the module useful, please consider supporting the project by [becoming a sponsor](https://github.com/sponsors/panva).

▸ **exportJWK**(`key`): [`Promise`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Promise)\<[`JWK`](../../../types/type-aliases/JWK.md)\>

Exports key material to JWK. CryptoKey inputs must be extractable.

This is not a lossless serialization of an original JWK and its metadata. The exported JWK omits
`ext`, `key_ops`, and `use`. It also omits `alg`, except for AKP keys, where it is required by
the key type definition. Symmetric JWKs contain only `kty: "oct"` and the base64url-encoded key
value `k`.

Applications must manage any policy metadata they need to persist. For locally generated
material, add metadata according to the application's intended policy.

This function is exported (as a named export) from the main `'jose'` module entry point as well
as from its subpath export `'jose/key/export'`.

## Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `key` | [`Uint8Array`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array) \| [`CryptoKey`](https://developer.mozilla.org/docs/Web/API/CryptoKey) \| [`KeyObject`](../../../types/interfaces/KeyObject.md) | Key to export. |

## Returns

[`Promise`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Promise)\<[`JWK`](../../../types/type-aliases/JWK.md)\>

## Example

```js
const { publicKey, privateKey } = await jose.generateKeyPair('ML-DSA-44', {
  extractable: true,
})
const privateJwk = await jose.exportJWK(privateKey)
const publicJwk = await jose.exportJWK(publicKey)

console.log(privateJwk)
console.log(publicJwk)
```
