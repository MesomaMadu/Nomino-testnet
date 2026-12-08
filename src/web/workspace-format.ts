import { formatId, normalizeId, usdc } from '@shared/nomino-id'
export function labelTarget(value: string) {
  const id = normalizeId(value)
  return id ? formatId(id) : value
}
export function amount(value: string) {
  return usdc(BigInt(value)) + ' USDC'
}
export function minuteRate(value: string) {
  return usdc(BigInt(value) * 60n) + ' USDC / min'
}
export function duration(seconds = 0) {
  const whole = Math.max(0, Math.floor(seconds))
  return String(Math.floor(whole / 60)).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0')
}
export function reasonLabel(reason?: string) {
  switch (reason) {
    case 'no_answer':
      return 'No answer'
    case 'declined':
      return 'Declined'
    case 'busy':
      return 'Busy'
    case 'cancelled':
      return 'Cancelled'
    case 'failed_funds':
      return 'Insufficient funds'
    case 'failed_lock':
      return 'Couldn’t connect, you were not charged'
    case 'network':
      return 'Connection ended'
    case 'missed_vouchers':
      return 'Payment interrupted'
    case 'completed':
      return 'Completed'
    default:
      return 'Call ended'
  }
}
export function safeTxUrl(raw?: string | null) {
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' ? url.href : undefined
  } catch {
    return undefined
  }
}
export function displayDate(iso: string) {
  const date = new Date(iso)
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : ''
}
