import { motion } from 'framer-motion'
import { Search } from 'lucide-react'
import { EASE } from '@/ui/motion'
import { CallsTable } from '@/web/parts/CallsTable'
import { Count } from '@/web/parts/Count'
import type { CallFilter, WebCallRow } from '@/web/types'

export interface CallsPageProps {
  rows: WebCallRow[]
  totals: { spent: number; earned: number; calls: number; talkMinutes: number }
  query: string
  onQuery: (q: string) => void
  filter: CallFilter
  onFilter: (f: CallFilter) => void
  onCall: (handle: string) => void
  onReclaim: (row: WebCallRow) => void
  reclaimBusy: boolean
  /** Shown above the table when a call can be reclaimed. */
  reclaimNote?: React.ReactNode
}

const FILTERS: { id: CallFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'outgoing', label: 'Outgoing' },
  { id: 'incoming', label: 'Incoming' },
  { id: 'missed', label: 'Missed' },
]

export function CallsPage(p: CallsPageProps) {
  const q = p.query.trim().toLowerCase()
  const counts: Record<CallFilter, number> = { all: p.rows.length, outgoing: 0, incoming: 0, missed: 0 }
  p.rows.forEach((r) => (counts[r.kind] += 1))
  const rows = p.rows.filter((r) => (p.filter === 'all' || r.kind === p.filter) && (!q || r.name.toLowerCase().includes(q)))
  const stats = [
    { label: 'Total spent', value: p.totals.spent, decimals: 2, unit: 'USDC', dot: 'bg-brand' },
    { label: 'Total earned', value: p.totals.earned, decimals: 2, unit: 'USDC', dot: 'bg-mint' },
    { label: 'Calls', value: p.totals.calls, decimals: 0, unit: '', dot: 'bg-ink' },
    { label: 'Time talking', value: p.totals.talkMinutes, decimals: 1, unit: 'min', dot: 'bg-[#e6c873]' },
  ]
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.05 + i * 0.07, ease: EASE }}
            whileHover={{ y: -3 }}
            className="rounded-[20px] border border-[#e4e7ee] bg-white p-5 shadow-[0_14px_30px_-20px_rgba(17,21,30,0.42),0_2px_6px_-2px_rgba(17,21,30,0.08)] transition-shadow duration-300 hover:shadow-[0_18px_36px_-18px_rgba(17,21,30,0.52),0_4px_10px_-2px_rgba(17,21,30,0.12)]"
          >
            <div className="flex items-center gap-2 text-[13px] font-medium text-mute">
              <span className={`h-2 w-2 rounded-full ${s.dot}`} />
              {s.label}
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <Count value={s.value} decimals={s.decimals} className="text-[26px] font-semibold tracking-[-0.02em] text-ink tabular-nums" />
              {s.unit && <span className="text-[12px] font-semibold text-mute">{s.unit}</span>}
            </div>
          </motion.div>
        ))}
      </div>

      <section className="rounded-[20px] border border-[#e4e7ee] bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter calls">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={p.filter === f.id}
                onClick={() => p.onFilter(f.id)}
                className={`relative rounded-full px-4 py-2 text-[13px] font-semibold transition-colors ${p.filter === f.id ? 'text-white' : 'bg-canvas text-body hover:bg-chip'}`}
              >
                {p.filter === f.id && (
                  <motion.span layoutId="calls-filter" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 420, damping: 32 }} />
                )}
                <span className="relative">
                  {f.label} <span className="opacity-60">{counts[f.id]}</span>
                </span>
              </button>
            ))}
          </div>
          <label className="flex h-10 w-full items-center gap-2 rounded-full border border-[#e4e7ee] bg-canvas px-3.5 transition focus-within:border-brand focus-within:bg-white sm:w-[260px]">
            <Search size={16} className="text-mute" />
            <input
              aria-label="Search by name"
              placeholder="Search by name"
              value={p.query}
              onChange={(e) => p.onQuery(e.target.value)}
              className="w-full bg-transparent text-[13.5px] text-ink outline-none placeholder:text-mute"
            />
          </label>
        </div>
        {p.reclaimNote}
        <CallsTable rows={rows} expandable onCall={p.onCall} onReclaim={p.onReclaim} reclaimBusy={p.reclaimBusy} empty={p.rows.length === 0 ? undefined : 'No calls match.'} />
      </section>
    </div>
  )
}
