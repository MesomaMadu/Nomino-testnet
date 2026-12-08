import { Amount, usdcDecimalsFor } from '@/onchain-money'
import { CHAIN_ID } from '@/lib/escrow'

/** Display helpers shared by the screens. Amounts are raw 6-decimal USDC units. */
export const usdc = (raw: bigint, digits = 2) => Amount.fromRaw(raw, usdcDecimalsFor(CHAIN_ID)).toFixed(digits)

/** Two decimals, but a tiny non-zero amount keeps four so it does not read as 0.00. */
export const money = (raw: bigint) => usdc(raw, raw > 0n && raw < 10_000n ? 4 : 2)

/** A per-second rate with trailing zeros trimmed, never fewer than four decimals. */
export function rateLabel(raw: bigint): string {
  const six = usdc(raw, 6)
  const trimmed = six.replace(/0+$/, '')
  const decimals = trimmed.split('.')[1]?.length ?? 0
  return decimals >= 4 ? trimmed : usdc(raw, 4)
}

export const shortAddr = (a: string | null | undefined) => (a && a.startsWith('0x') ? `${a.slice(0, 6)}...${a.slice(-4)}` : (a ?? ''))

export const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

const hhmm = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** "Today · 08:15", "Yesterday · 19:30" or "09 Nov · 14:10". */
export function whenLabel(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((dayStart(now) - dayStart(d)) / 86_400_000)
  if (diffDays === 0) return `Today · ${hhmm(d)}`
  if (diffDays === 1) return `Yesterday · ${hhmm(d)}`
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} · ${hhmm(d)}`
}

export function greetingFor(now = new Date()): string {
  const h = now.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export const dateLabelFor = (now = new Date()) => now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })

/** "39 min", "1 h 05 min" or "45 s". */
export function durationLabel(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.floor(seconds))} s`
  const m = Math.floor(seconds / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
}
