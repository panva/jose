# Function: EmbeddedJWK()

## [💗 Help the project](https://github.com/sponsors/panva)

Support from the community to continue maintaining and improving this module is welcome. If you find the module useful, please consider supporting the project by [becoming a sponsor](https://github.com/sponsors/panva).

▸ **EmbeddedJWK**(`protectedHeader?`, `token?`): [`Promise`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Promise)\<[`CryptoKey`](https://developer.mozilla.org/docs/Web/API/CryptoKey)\>

Resolves a verification key from an embedded "jwk" (JSON Web Key) Header Parameter. This key
resolver opts JWS and JWT verification into trusting a public key supplied by the token. Use the
verification function's `algorithms` option to restrict accepted algorithms.

This function is exported (as a named export) from the main `'jose'` module entry point as well
as from its subpath export `'jose/jwk/embedded'`.

## Parameters

| Parameter | Type | Description |
| ------ | ------ | ------ |
| `protectedHeader?` | [`JWSHeaderParameters`](../../../types/interfaces/JWSHeaderParameters.md) | JWS Protected Header. |
| `token?` | [`FlattenedJWSInput`](../../../types/interfaces/FlattenedJWSInput.md) | The consumed JWS token. |

## Returns

[`Promise`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Promise)\<[`CryptoKey`](https://developer.mozilla.org/docs/Web/API/CryptoKey)\>

The public key from the JWS "jwk" (JSON Web Key) Header Parameter.

## Example

```js
const alg = 'ML-DSA-44'
const { publicKey, privateKey } = await jose.generateKeyPair(alg)
const jwk = await jose.exportJWK(publicKey)

const jwt = await new jose.SignJWT()
  .setProtectedHeader({ alg, jwk })
  .setIssuer('urn:example:issuer')
  .setAudience('urn:example:audience')
  .setIssuedAt()
  .sign(privateKey)

const { payload, protectedHeader } = await jose.jwtVerify(jwt, jose.EmbeddedJWK, {
  issuer: 'urn:example:issuer',
  audience: 'urn:example:audience',
})

console.log(protectedHeader)
console.log(payload)
```
