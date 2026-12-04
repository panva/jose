import assert from 'node:assert/strict'
import test from 'node:test'
import fc from 'fast-check'

import { calculateJwkThumbprint, calculateJwkThumbprintUri, type JWK } from '../../src/index.js'
import { errorLike } from '../_errors.js'

const digestAlgorithms = ['sha256', 'sha384', 'sha512'] as const
const base64urlCharacters =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.split('')
const irrelevantMetadata = fc.dictionary(
  fc.string({ minLength: 1, maxLength: 16 }).map((name) => `metadata:${name}`),
  fc.jsonValue({ maxDepth: 3 }),
  { maxKeys: 6 },
)

async function checkThumbprintProperties(jwk: JWK, changedMember: keyof JWK) {
  const entries = Object.entries(jwk)
  const shuffledEntries = fc.shuffledSubarray(entries, {
    minLength: entries.length,
    maxLength: entries.length,
  })
  const current = jwk[changedMember]

  if (typeof current !== 'string' || current.length === 0) {
    throw new TypeError('changedMember must identify a non-empty string JWK member')
  }

  const replacementCharacter = fc.constantFrom(
    ...base64urlCharacters.filter((character) => character !== current[0]),
  )

  for (const digestAlgorithm of digestAlgorithms) {
    const thumbprint = await calculateJwkThumbprint(jwk, digestAlgorithm)
    const uri = await calculateJwkThumbprintUri(jwk, digestAlgorithm)

    await fc.assert(
      fc.asyncProperty(
        shuffledEntries,
        irrelevantMetadata,
        fc.boolean(),
        replacementCharacter,
        async (requiredEntries, metadata, metadataFirst, replacement) => {
          const metadataEntries = Object.entries(metadata)
          const reordered = Object.fromEntries(
            metadataFirst
              ? [...metadataEntries, ...requiredEntries]
              : [...requiredEntries, ...metadataEntries],
          ) as JWK
          const changed = {
            ...jwk,
            [changedMember]: `${replacement}${current.slice(1)}`,
          }

          if (
            (await calculateJwkThumbprint(reordered, digestAlgorithm)) !== thumbprint ||
            (await calculateJwkThumbprintUri(reordered, digestAlgorithm)) !== uri
          ) {
            throw new Error('JWK member order or irrelevant metadata changed the thumbprint')
          }

          if (
            (await calculateJwkThumbprint(changed, digestAlgorithm)) === thumbprint ||
            (await calculateJwkThumbprintUri(changed, digestAlgorithm)) === uri
          ) {
            throw new Error('Changing required JWK key material did not change the thumbprint')
          }
        },
      ),
      { numRuns: 25 },
    )
  }
}

const jwk = {
  kty: 'RSA',
  n: '0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw',
  e: 'AQAB',
  alg: 'RS256',
}

test('https://www.rfc-editor.org/info/rfc7638/#section-3.1', async () => {
  assert.strictEqual(
    await calculateJwkThumbprint(jwk),
    'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
  )
  assert.strictEqual(
    await calculateJwkThumbprint(jwk, null as never),
    await calculateJwkThumbprint(jwk),
  )
  assert.strictEqual(
    await calculateJwkThumbprint(jwk, 'sha256'),
    'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
  )
  assert.strictEqual(
    await calculateJwkThumbprint(jwk, 'sha384'),
    'R9_OfJjSjaw8Fuum86UzK5ixTdN9bo9BaqPSiseq89DWfmqCdpSgUHus-cxDUNc8',
  )
  assert.strictEqual(
    await calculateJwkThumbprint(jwk, 'sha512'),
    'DpvEwocfn3FjeWWQjcJHzWrpKTIymKwgoL1xVgQcud48-qZDSRCr1zfWZQdHAJn_ciqXqPTSARyg-L-NyNGpVA',
  )
})

test('https://www.rfc-editor.org/info/rfc9278/', async () => {
  assert.strictEqual(
    await calculateJwkThumbprintUri(jwk),
    'urn:ietf:params:oauth:jwk-thumbprint:sha-256:NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
  )
  assert.strictEqual(
    await calculateJwkThumbprintUri(jwk, null as never),
    await calculateJwkThumbprintUri(jwk),
  )
  assert.strictEqual(
    await calculateJwkThumbprintUri(jwk, 'sha256'),
    'urn:ietf:params:oauth:jwk-thumbprint:sha-256:NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
  )
  assert.strictEqual(
    await calculateJwkThumbprintUri(jwk, 'sha384'),
    'urn:ietf:params:oauth:jwk-thumbprint:sha-384:R9_OfJjSjaw8Fuum86UzK5ixTdN9bo9BaqPSiseq89DWfmqCdpSgUHus-cxDUNc8',
  )
  assert.strictEqual(
    await calculateJwkThumbprintUri(jwk, 'sha512'),
    'urn:ietf:params:oauth:jwk-thumbprint:sha-512:DpvEwocfn3FjeWWQjcJHzWrpKTIymKwgoL1xVgQcud48-qZDSRCr1zfWZQdHAJn_ciqXqPTSARyg-L-NyNGpVA',
  )
})

for (const [algorithm, expected] of [
  ['sha3-256', 'OxvsYwfbJzpVoasK4e0ajHAApL0JyLLZxbmJJynhQ3A'],
  ['sha3-384', 'OccHG5o6l_kqrdFPEeYDH7nZZ00tGIjmF9jLOjs6yC3zJ_Kdz_0xSdRDF4ndj4I6'],
  [
    'sha3-512',
    'K6Hw6BLuA3BghBPNoNHWzmmYhPvdqpuo4539Tx_Kq91RpN2b20fwUfDQQGzqS38S1S88gIj0a-1w78MDeWjzpg',
  ],
] as const) {
  test(`JWK Thumbprint and URI using ${algorithm}`, async (t) => {
    try {
      await crypto.subtle.digest(algorithm.toUpperCase(), new Uint8Array())
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') {
        throw error
      }
      t.skip(`${algorithm} is unavailable in this runtime`)
      return
    }

    assert.strictEqual(await calculateJwkThumbprint(jwk, algorithm), expected)
    assert.strictEqual(
      await calculateJwkThumbprintUri(jwk, algorithm),
      `urn:ietf:params:oauth:jwk-thumbprint:${algorithm}:${expected}`,
    )
  })
}

test('JWK Thumbprint digest algorithm must be a supported name', async () => {
  for (const algorithm of ['sha3-224', 'SHA3-256', 'constructor', { toString: () => 'sha3-256' }]) {
    await assert.rejects(calculateJwkThumbprint(jwk, algorithm as never), TypeError)
    await assert.rejects(calculateJwkThumbprintUri(jwk, algorithm as never), TypeError)
  }
})

test('Key must be one of type CryptoKey, KeyObject, or JSON Web Key.', async () => {
  await assert.rejects(calculateJwkThumbprint(true), (error) => {
    assert.ok(error instanceof TypeError)
    assert.match(error.message, /Key must be one of type CryptoKey, KeyObject, or JSON Web Key./)
    return true
  })
  await assert.rejects(calculateJwkThumbprint(null), (error) => {
    assert.ok(error instanceof TypeError)
    assert.match(error.message, /Key must be one of type CryptoKey, KeyObject, or JSON Web Key./)
    return true
  })
  await assert.rejects(calculateJwkThumbprint(Boolean), (error) => {
    assert.ok(error instanceof TypeError)
    assert.match(error.message, /Key must be one of type CryptoKey, KeyObject, or JSON Web Key./)
    return true
  })
  await assert.rejects(calculateJwkThumbprint([]), (error) => {
    assert.ok(error instanceof TypeError)
    assert.match(error.message, /Key must be one of type CryptoKey, KeyObject, or JSON Web Key./)
    return true
  })
  await assert.rejects(calculateJwkThumbprint(''), (error) => {
    assert.ok(error instanceof TypeError)
    assert.match(error.message, /Key must be one of type CryptoKey, KeyObject, or JSON Web Key./)
    return true
  })
  const nullPrototype = Object.create(null)
  nullPrototype.crv = 'P-256'
  nullPrototype.kty = 'EC'
  nullPrototype.x = 'q3zAwR_kUwtdLEwtB2oVfucXiLHmEhu9bJUFYjJxYGs'
  nullPrototype.y = '8h0D-ONoU-iZqrq28TyUxEULxuGwJZGMJYTMbeMshvI'
  await assert.doesNotReject(calculateJwkThumbprint(nullPrototype))
})

test('JWK kty must be recognized', async () => {
  await assert.rejects(
    calculateJwkThumbprint({ kty: 'unrecognized' }),
    errorLike({
      code: 'ERR_JOSE_NOT_SUPPORTED',
      message: '"kty" (Key Type) Parameter missing or unsupported',
    }),
  )
})

test('EC JWK', async () => {
  const ec = {
    crv: 'P-256',
    kty: 'EC',
    x: 'q3zAwR_kUwtdLEwtB2oVfucXiLHmEhu9bJUFYjJxYGs',
    y: '8h0D-ONoU-iZqrq28TyUxEULxuGwJZGMJYTMbeMshvI',
  }

  await assert.rejects(
    calculateJwkThumbprint({ ...ec, crv: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"crv" (Curve) Parameter missing or invalid',
    }),
  )
  await assert.rejects(
    calculateJwkThumbprint({ ...ec, x: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"x" (X Coordinate) Parameter missing or invalid',
    }),
  )
  await assert.rejects(
    calculateJwkThumbprint({ ...ec, y: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"y" (Y Coordinate) Parameter missing or invalid',
    }),
  )
  assert.strictEqual(
    await calculateJwkThumbprint(ec),
    'ZrBaai73Hi8Fg4MElvDGzIne2NsbI75RHubOViHYE5Q',
  )
  await checkThumbprintProperties(ec, 'x')
})

test('OKP JWK', async () => {
  const okp = {
    crv: 'Ed25519',
    kty: 'OKP',
    x: '5fL1GDeyNTIxtuzTeFnvZTo4Oz0EkMfAdhIJA-EFn0w',
  }

  await assert.rejects(
    calculateJwkThumbprint({ ...okp, crv: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"crv" (Subtype of Key Pair) Parameter missing or invalid',
    }),
  )
  await assert.rejects(
    calculateJwkThumbprint({ ...okp, x: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"x" (Public Key) Parameter missing or invalid',
    }),
  )
  assert.strictEqual(
    await calculateJwkThumbprint(okp),
    '1OzNmMHhNzbSJyoePAtdoVedRZlFvER3K3RAzCrfX0k',
  )
  await checkThumbprintProperties(okp, 'x')
})

test('RSA JWK', async () => {
  const rsa = {
    e: 'AQAB',
    kty: 'RSA',
    n: 'ok6WYUlmj2J1p-Sm0kwaZlAbWetUooe2LR6iAOJfntavWlyBO0shK_550YG3lQ6R1YeKisNAqbQ1pjqo3vwvR_v_AWtZ1gY1h6KX4DhCv0nNMexZ4g67LxEweoQ4_InMMiwMyQ3CRVJ3P1w0TQZYqzfSye-llY39tyzHeHeuotgrZrM427iUuIJdN38nZ2vW9VpK3bo_Nsvl12ZBe6x7DBzWEFHqQDFyjy8lH8EZyxqDArLA7T5OAcEdkm3RI8jBbsrUD9IySCE5SdEU3n0VGNGkT88DFU85QGvLpL2ITbGX0amaJvxYjIRhIYTfZS6Mqoxr6K1LIwP8pu0VD2Ca5Q',
  }

  await assert.rejects(
    calculateJwkThumbprint({ ...rsa, e: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"e" (Exponent) Parameter missing or invalid',
    }),
  )
  await assert.rejects(
    calculateJwkThumbprint({ ...rsa, n: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"n" (Modulus) Parameter missing or invalid',
    }),
  )
  assert.strictEqual(
    await calculateJwkThumbprint(rsa),
    'dQiQXSGtV4XcPK143Cu2-ZSsQtVNjQZrleUMs9nLnKQ',
  )
  await checkThumbprintProperties(rsa, 'n')
})

test('oct JWK', async () => {
  const oct = {
    k: 'FyCq1CKBflh3I5gikEjpYrdOXllzxB_yc02za8ERknI',
    kty: 'oct',
  }

  await assert.rejects(
    calculateJwkThumbprint({ ...oct, k: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"k" (Key Value) Parameter missing or invalid',
    }),
  )
  assert.strictEqual(
    await calculateJwkThumbprint(oct),
    'prDKy90VJzrDTpm8-W2Q_pv_kzrX_zyZ7ANjRAasDxc',
  )
  await checkThumbprintProperties(oct, 'k')
})

test('empty octet sequence JWK', async () => {
  assert.strictEqual(
    await calculateJwkThumbprint({ kty: 'oct', k: '' }),
    '5exvXhSI3US_SE4QpsoFa894lp-yiLtLfAFfvolC8XM',
  )
})

test('JWK thumbprints use a single data snapshot', async () => {
  let reads = 0
  const thumbprint = await calculateJwkThumbprint({
    get k() {
      return reads++ === 0 ? '' : 'FyCq1CKBflh3I5gikEjpYrdOXllzxB_yc02za8ERknI'
    },
    kty: 'oct',
  })

  assert.strictEqual(reads, 1)
  assert.strictEqual(thumbprint, '5exvXhSI3US_SE4QpsoFa894lp-yiLtLfAFfvolC8XM')
})

test('AKP JWK', async () => {
  const akp = {
    kty: 'AKP',
    alg: 'ML-DSA-44',
    pub: 'unH59k4RuutY-pxvu24U5h8YZD2rSVtHU5qRZsoBmBMcRPgmu9VuNOVdteXi1zNIXjnqJg_GAAxepLqA00Vc3lO0bzRIKu39VFD8Lhuk8l0V-cFEJC-zm7UihxiQMMUEmOFxe3x1ixkKZ0jqmqP3rKryx8tSbtcXyfea64QhT6XNje2SoMP6FViBDxLHBQo2dwjRls0k5a-XSQSu2OTOiHLoaWsLe8pQ5FLNfTDqmkrawDEdZyxr3oSWJAsHQxRjcIiVzZuvwxYy1zl2STiP2vy_fTBaPemkleynQzqPg7oPCyXEE8bjnJbrfWkbNNN8438e6tHPIX4l7zTuzz98YPhLjt_d6EBdT4MldsYe-Y4KLyjaGHcAlTkk9oa5RhRwW89T0z_t1DSO3dvfKLUGXh8gd1BD6Fz5MfgpF5NjoafnQEqDjsAAhrCXY4b-Y3yYJEdX4_dp3dRGdHG_rWcPmgX4JG7lCnser4f8QGnDriqiAzJYEXeS8LzUngg_0bx0lqv_KcyU5IaLISFO0xZSU5mmEPvdSoDnyAcV8pV44qhLtAvd29n0ehG259oRihtljTWeiu9V60a1N2tbZVl5mEqSK-6_xZvNYA1TCdzNctvweH24unV7U3wer9XA9Q6kvJWDVJ4oKaQsKMrCSMlteBJMRxWbGK7ddUq6F7GdQw-3j2M-qdJvVKm9UPjY9rc1lPgol25-oJxTu7nxGlbJUH-4m5pevAN6NyZ6lfhbjWTKlxkrEKZvQXs_Yf6cpXEwpI_ZJeriq1UC1XHIpRkDwdOY9MH3an4RdDl2r9vGl_IwlKPNdh_5aF3jLgn7PCit1FNJAwC8fIncAXgAlgcXIpRXdfJk4bBiO89GGccSyDh2EgXYdpG3XvNgGWy7npuSoNTE7WIyblAk13UQuO4sdCbMIuriCdyfE73mvwj15xgb07RZRQtFGlFTmnFcIdZ90zDrWXDbANntv7KCKwNvoTuv64bY3HiGbj-NQ-U9eMylWVpvr4hrXcES8c9K3PqHWADZC0iIOvlzFv4VBoc_wVflcOrL_SIoaNFCNBAZZq-2v5lAgpJTqVOtqJ_HVraoSfcKy5g45p-qULunXj6Jwq21fobQiKubBKKOZwcJFyJD7F4ACKXOrz-HIvSHMCWW_9dVrRuCpJw0s0aVFbRqopDNhu446nqb4_EDYQM1tTHMozPd_jKxRRD0sH75X8ZoToxFSpLBDbtdWcenxj-zBf6IGWfZnmaetjKEBYJWC7QDQx1A91pJVJCEgieCkoIfTqkeQuePpIyu48g2FG3P1zjRF-kumhUTfSjo5qS0YiZQy0E1BMs6M11EvuxXRsHClLHoy5nLYI2Sj4zjVjYyxSHyPRPGGo9hwB34yWxzYNtPPGiqXS_dNCpi_zRZwRY4lCGrQ-hYTEWIK1Dm5OlttvC4_eiQ1dv63NiGkLRJ5kJA3bICN0fzCDY-MBqnd1cWn8YVBijVkgtaoascjL9EywDgJdeHnXK0eeOvUxHHhXJVkNqcibn8O4RQdpVU60TSA-uiu675ytIjcBHC6kTv8A8pmkj_4oypPd-F92YIJC741swkYQoeIHj8rE-ThcMUkF7KqC5VORbZTRp8HsZSqgiJcIPaouuxd1-8Rxrid3fXkE6p8bkrysPYoxWEJgh7ZFsRCPDWX-yTeJwFN0PKFP1j0F6YtlLfK5wv-c4F8ZQHA_-yc_gODicy7KmWDZgbTP07e7gEWzw4MFRrndjbDQ',
  }

  await assert.rejects(
    calculateJwkThumbprint({ ...akp, alg: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"alg" (Algorithm) Parameter missing or invalid',
    }),
  )

  await assert.rejects(
    calculateJwkThumbprint({ ...akp, pub: undefined }),
    errorLike({
      code: 'ERR_JWK_INVALID',
      message: '"pub" (Public key) Parameter missing or invalid',
    }),
  )

  assert.strictEqual(
    await calculateJwkThumbprint(akp),
    'T4xl70S7MT6Zeq6r9V9fPJGVn76wfnXJ21-gyo0Gu6o',
  )
  await checkThumbprintProperties(akp, 'pub')
})
