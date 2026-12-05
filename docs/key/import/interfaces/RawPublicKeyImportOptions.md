# Interface: RawPublicKeyImportOptions

## [💗 Help the project](https://github.com/sponsors/panva)

Support from the community to continue maintaining and improving this module is welcome. If you find the module useful, please consider supporting the project by [becoming a sponsor](https://github.com/sponsors/panva).

Raw public key import options.

## Properties

### crv?

• `optional` **crv?**: `string`

EC curve or OKP key subtype. Required for ECDH-ES and its Key Wrapping variants.

***

### extractable?

• `optional` **extractable?**: `boolean`

Whether the imported CryptoKey is extractable. Overrides JWK "ext" when set. Without either,
defaults to false for private keys, true otherwise.
