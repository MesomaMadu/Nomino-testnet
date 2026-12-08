import { CALL } from './config/call.ts'

export function checkCharacter(body: string) {
  const total = [...body].reduce((sum, c, i) => sum + CALL.ID_ALPHABET.indexOf(c) * (2 * i + 1), 0)
  return CALL.ID_ALPHABET[total % CALL.ID_ALPHABET.length]
}

export function normalizeId(input: string): string | null {
  const id = input.toUpperCase().replace(/[-\s]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (id.length !== CALL.NOMINO_ID_RANDOM_CHARS + 1 || [...id].some((c) => !CALL.ID_ALPHABET.includes(c)))
    return null
  return checkCharacter(id.slice(0, -1)) === id[id.length - 1] ? id : null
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
  const random = crypto.getRandomValues(new Uint8Array(CALL.NOMINO_ID_RANDOM_CHARS))
  const body = Array.from(random, (n) => CALL.ID_ALPHABET[n & 31]).join('')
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
