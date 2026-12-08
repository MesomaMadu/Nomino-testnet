import type { Recent } from './workspace-types'
import type { RangeId, Series, SeriesByRange } from '@/web/types'

/** Running totals of what was spent and earned, bucketed for the chart. All amounts are plain USDC numbers. */

const HOUR = 3_600_000
const DAY = 24 * HOUR
const usdcOf = (raw: string) => Number(BigInt(raw)) / 1_000_000

const hhmm = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const dayLabel = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })

function bucketed(calls: Recent[], start: number, step: number, count: number, label: (d: Date) => string): Series {
  const spent = Array<number>(count).fill(0)
  const earned = Array<number>(count).fill(0)
  for (const c of calls) {
    if (!c.seconds) continue
    const i = Math.min(count - 1, Math.floor((new Date(c.at).getTime() - start) / step))
    if (i < 0 || i >= count) continue
    if (c.direction === 'outgoing') spent[i] += usdcOf(c.amount ?? '0')
    else earned[i] += usdcOf(c.amount ?? '0')
  }
  const run = (xs: number[]) => xs.reduce<number[]>((acc, x) => [...acc, (acc[acc.length - 1] ?? 0) + x], [])
  return { labels: Array.from({ length: count }, (_, i) => label(new Date(start + i * step))), spent: run(spent), earned: run(earned) }
}

export function buildSeries(calls: Recent[], range: RangeId, now: number): Series {
  if (range === '24h') return bucketed(calls, now - 23 * HOUR, HOUR, 24, hhmm)
  if (range === '7d') return bucketed(calls, now - 6 * DAY, DAY, 7, (d) => d.toLocaleDateString('en-GB', { weekday: 'short' }))
  if (range === '30d') return bucketed(calls, now - 29 * DAY, DAY, 30, dayLabel)
  const first = calls.reduce((min, c) => Math.min(min, new Date(c.at).getTime()), now)
  const span = Math.max(now - first, 7 * DAY)
  return bucketed(calls, now - span, span / 12, 12, dayLabel)
}

export function buildAllSeries(calls: Recent[], now: number): SeriesByRange {
  return { '24h': buildSeries(calls, '24h', now), '7d': buildSeries(calls, '7d', now), '30d': buildSeries(calls, '30d', now), all: buildSeries(calls, 'all', now) }
}
