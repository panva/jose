// @ts-ignore
export const isBun = typeof Bun !== 'undefined'

// @ts-ignore
export const isElectron = typeof process !== 'undefined' && process.versions?.electron !== undefined

// @ts-ignore
export const isDeno = typeof Deno !== 'undefined'

export const isBrowser =
  typeof navigator !== 'undefined' && navigator.userAgent?.startsWith?.('Mozilla/5.0 ')

export const isWorkerd =
  typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers'

export const isLlrt = typeof process !== 'undefined' && process.release?.name === 'llrt'

// @ts-ignore
export const isNode =
  !isBun && !isElectron && !isDeno && !isLlrt && !isWorkerd && typeof process !== 'undefined'

const BOWSER = 'https://cdn.jsdelivr.net/npm/bowser@2.14.1/src/bowser.js'

let parsedUserAgent: any
async function parseUserAgent() {
  const { default: Bowser } = await import(BOWSER)
  parsedUserAgent || (parsedUserAgent = Bowser.parse(window.navigator.userAgent))
  return parsedUserAgent
}

async function isEngine(engine: string) {
  const userAgentData = await parseUserAgent()
  return userAgentData.engine.name === engine
}

export const isBlink = isBrowser && (await isEngine('Blink'))

export const isWebKit = isBrowser && (await isEngine('WebKit'))

export const isGecko = isBrowser && (await isEngine('Gecko'))

function isNodeVersionAtLeast(major: number, minor: number) {
  const parts = process.versions.node.split('.').map((i) => parseInt(i, 10))
  return parts[0] > major || (parts[0] === major && parts[1] >= minor)
}

function workerdSupports(operation: string, algorithm: AlgorithmIdentifier): boolean {
  return (
    'supports' in SubtleCrypto &&
    typeof SubtleCrypto.supports === 'function' &&
    SubtleCrypto.supports(operation, algorithm)
  )
}

function workerdSupportsHpke(kem: string): boolean {
  return (
    workerdSupports('generateKey', kem) &&
    workerdSupports('digest', { name: 'cSHAKE256', outputLength: 256 } as AlgorithmIdentifier)
  )
}

export function supported(algorithm: string): boolean {
  if (/^ML-DSA-/.test(algorithm)) {
    if (isWorkerd) return workerdSupports('generateKey', algorithm)
    if (isBun || isDeno || isLlrt || isElectron || isBlink) return true
    return isNode && isNodeVersionAtLeast(24, 7)
  }

  switch (algorithm) {
    case 'HPKE-9':
    case 'HPKE-9-KE':
      if (isWorkerd) return workerdSupportsHpke('MLKEM768-X25519')
      return (
        isNode &&
        (process.versions.node.startsWith('24.')
          ? isNodeVersionAtLeast(24, 22)
          : isNodeVersionAtLeast(26, 10))
      )
    case 'HPKE-12':
    case 'HPKE-12-KE':
      if (isWorkerd) return workerdSupportsHpke('ML-KEM-768')
      return isDeno || (isNode && isNodeVersionAtLeast(24, 7))
    case 'HPKE-13':
    case 'HPKE-13-KE':
      if (isWorkerd) return workerdSupportsHpke('ML-KEM-1024')
      return isDeno || (isNode && isNodeVersionAtLeast(24, 7))
  }

  // Blink does not support AES-192.
  if (isBlink && /A192/.test(algorithm)) return false

  return true
}
