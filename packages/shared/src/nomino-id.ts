import { CALL } from './config/call.ts'

// Standard totally anti-symmetric Damm quasigroup table (detects 100% of single-digit errors & adjacent digit swaps)
const DAMM = [
  [0, 3, 1, 7, 5, 9, 8, 6, 4, 2],
  [7, 0, 9, 2, 1, 5, 4, 8, 6, 3],
  [4, 2, 0, 6, 8, 7, 1, 3, 5, 9],
  [1, 7, 5, 0, 9, 8, 3, 4, 2, 6],
  [6, 1, 2, 3, 0, 4, 5, 9, 7, 8],
  [3, 6, 7, 4, 2, 0, 9, 5, 8, 1],
  [5, 8, 6, 9, 7, 2, 0, 1, 3, 4],
  [8, 9, 4, 5, 3, 6, 2, 0, 1, 7],
  [9, 4, 3, 8, 6, 1, 7, 2, 0, 5],
  [2, 5, 8, 1, 4, 3, 6, 7, 9, 0],
] as const

function legacyCheckCharacter(body: string) {
  const total = [...body].reduce((sum, c, i) => sum + CALL.LEGACY_ID_ALPHABET.indexOf(c) * (2 * i + 1), 0)
  return CALL.LEGACY_ID_ALPHABET[total % CALL.LEGACY_ID_ALPHABET.length]
}

export function checkCharacter(body: string) {
  let interim = 0
  for (const ch of body) {
    const d = ch.charCodeAt(0) - 48
    if (d < 0 || d > 9) return legacyCheckCharacter(body)
    interim = DAMM[interim][d]
  }
  return String(interim)
}

export function normalizeId(input: string): string | null {
  const cleaned = input.toUpperCase().replace(/[-\s·]/g, '')
  if (cleaned.length !== CALL.NOMINO_ID_RANDOM_CHARS + 1) return null

  // Pure numeric Nomino ID (standard)
  if (/^\d+$/.test(cleaned)) {
    return checkCharacter(cleaned.slice(0, -1)) === cleaned[cleaned.length - 1] ? cleaned : null
  }

  // Backward-compatible legacy Crockford IDs for previously registered accounts
  const legacy = cleaned.replace(/O/g, '0').replace(/[IL]/g, '1')
  if ([...legacy].some((c) => !CALL.LEGACY_ID_ALPHABET.includes(c))) return null
  if (/^\d+$/.test(legacy) && checkCharacter(legacy.slice(0, -1)) === legacy[legacy.length - 1]) {
    return legacy
  }
  return legacyCheckCharacter(legacy.slice(0, -1)) === legacy[legacy.length - 1] ? legacy : null
}

export function formatId(id: string) {
  return id.match(/.{1,4}/g)?.join('-') ?? id
}

export function dialTarget(raw: string) {
  const input = raw.trim()
  if (/^@[a-z0-9_]{3,20}$/i.test(input)) return input.toLowerCase()
  return normalizeId(input)
}

export function generateId() {
  const digits: string[] = []
  while (digits.length < CALL.NOMINO_ID_RANDOM_CHARS) {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    for (const b of bytes) {
      // Rejection sampling avoids modulo bias across 0..9
      if (b < 250 && digits.length < CALL.NOMINO_ID_RANDOM_CHARS) {
        digits.push(String(b % 10))
      }
    }
  }
  const body = digits.join('')
  return body + checkCharacter(body)
}

export function usdc(units: bigint) {
  const decimal = (units % CALL.USDC_SCALE).toString().padStart(6, '0').replace(/0+$/, '')
  return (units / CALL.USDC_SCALE).toString() + (decimal ? '.' + decimal : '')
}

export function rateFromMinute(raw: string) {
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(raw)) return null
  const [whole, fraction = ''] = raw.split('.')
  const units = BigInt(whole) * CALL.USDC_SCALE + BigInt(fraction.padEnd(6, '0'))
  const rate = (units + 30n) / 60n
  return rate >= CALL.MIN_RATE_PER_SECOND && rate <= CALL.MAX_RATE_PER_SECOND ? rate : null
}
