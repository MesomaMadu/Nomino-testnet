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
    { label: 'Total spent', value: p.totals.spent, decimals: 2, unit: 'USDC', tone: 'bg-[#d6efdc]' },
    { label: 'Total earned', value: p.totals.earned, decimals: 2, unit: 'USDC', tone: 'bg-[#f6efcf]' },
    { label: 'Calls', value: p.totals.calls, decimals: 0, unit: '', tone: 'bg-[#e7e1f6]' },
    { label: 'Time talking', value: p.totals.talkMinutes, decimals: 1, unit: 'min', tone: 'bg-[#dbe9fb]' },
  ]
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.05 + i * 0.07, ease: EASE }}
            whileHover={{ y: -4 }}
            className={`rounded-[20px] p-4 shadow-[0_14px_34px_-24px_rgba(30,50,90,0.5),inset_0_1px_0_rgba(255,255,255,0.7)] ${s.tone}`}
          >
            <div className="text-[13px] text-body">{s.label}</div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <Count value={s.value} decimals={s.decimals} className="text-[26px] font-bold tracking-[-0.02em]" />
              {s.unit && <span className="text-[12px] font-semibold text-body">{s.unit}</span>}
            </div>
          </motion.div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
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
                <motion.span layoutId="calls-filter" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 450, damping: 34 }} />
              )}
              <span className="relative">
                {f.label} <span className="opacity-60">{counts[f.id]}</span>
              </span>
            </button>
          ))}
        </div>
        <label className="flex h-10 w-full items-center gap-2 rounded-full bg-canvas px-3.5 transition focus-within:bg-white focus-within:shadow-[0_0_0_2px_#3b82f6] sm:w-[260px]">
          <Search size={16} className="text-mute" />
          <input
            aria-label="Search by name"
            placeholder="Search by name"
            value={p.query}
            onChange={(e) => p.onQuery(e.target.value)}
            className="w-full bg-transparent text-[14px] outline-none placeholder:text-mute"
          />
        </label>
      </div>
      {p.reclaimNote}
      <CallsTable rows={rows} expandable onCall={p.onCall} onReclaim={p.onReclaim} reclaimBusy={p.reclaimBusy} empty={p.rows.length === 0 ? undefined : 'No calls match.'} />
    </div>
  )
}
