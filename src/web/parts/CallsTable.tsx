import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowDownLeft, ArrowUpRight, ExternalLink, PhoneMissed, Phone } from 'lucide-react'
import { Pill } from '@/ui/kit'
import { EASE } from '@/ui/motion'
import type { WebCallRow } from '@/web/types'

/** The call history table used on the Overview and Calls pages. */

const KIND_ICON = { outgoing: ArrowUpRight, incoming: ArrowDownLeft, missed: PhoneMissed } as const
const KIND_TONE = { outgoing: 'bg-[#e8f0ff] text-brand', incoming: 'bg-goodSoft text-good', missed: 'bg-chip text-mute' } as const

function StatusPill({ row }: { row: WebCallRow }) {
  if (row.canReclaim) return <Pill tone="bad">Unsettled</Pill>
  if (row.kind === 'missed') return <Pill>Missed</Pill>
  if (row.state === 'settled') return <Pill tone="good">Settled</Pill>
  return <Pill tone="brand">{row.state.charAt(0).toUpperCase() + row.state.slice(1)}</Pill>
}

export function CallsTable({
  rows,
  onCall,
  onReclaim,
  reclaimBusy,
  expandable = false,
  empty = 'No calls yet. Start one with the New call button.',
}: {
  rows: WebCallRow[]
  onCall: (handle: string) => void
  onReclaim: (row: WebCallRow) => void
  reclaimBusy: boolean
  expandable?: boolean
  empty?: string
}) {
  const [open, setOpen] = useState<string | null>(null)
  // Written out in full (not built from pieces) so Tailwind can see the class names.
  const cols = 'md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1fr)_150px]'
  return (
    <div role="table" aria-label="Calls">
      <div role="row" className={`hidden gap-3 px-4 pb-2 text-[12px] font-medium text-mute md:grid ${cols}`}>
        <span role="columnheader">Name</span>
        <span role="columnheader">Date</span>
        <span role="columnheader">Duration</span>
        <span role="columnheader">Amount</span>
        <span role="columnheader">Status</span>
        <span role="columnheader" className="text-right">
          <span className="sr-only">Actions</span>
        </span>
      </div>
      {rows.length === 0 && <p className="rounded-2xl bg-canvas px-4 py-8 text-center text-sm text-mute">{empty}</p>}
      <AnimatePresence initial={false} mode="popLayout">
        {rows.map((r, i) => {
          const Icon = KIND_ICON[r.kind]
          const isOpen = open === r.id
          return (
            <motion.div
              key={r.id}
              layout
              role="rowgroup"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.35, delay: Math.min(i, 8) * 0.045, ease: EASE }}
              className="border-t border-hair first:border-t-0"
            >
              <div
                role="row"
                tabIndex={expandable ? 0 : undefined}
                onClick={() => expandable && setOpen(isOpen ? null : r.id)}
                onKeyDown={(e) => expandable && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(isOpen ? null : r.id))}
                aria-expanded={expandable ? isOpen : undefined}
                className={`group grid items-center gap-3 rounded-2xl px-4 py-3.5 text-[14px] transition-colors hover:bg-[#f4f7fc] ${cols} ${expandable ? 'cursor-pointer' : ''} grid-cols-[1fr_auto]`}
              >
                <span role="cell" className="flex min-w-0 items-center gap-3">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${KIND_TONE[r.kind]}`}>
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{r.name}</span>
                    <span className="block text-[12px] capitalize text-mute">{r.kind}</span>
                  </span>
                </span>
                <span role="cell" className="hidden text-body md:block">
                  {r.when}
                </span>
                <span role="cell" className="hidden tabular-nums text-body md:block">
                  {r.duration}
                </span>
                <span
                  role="cell"
                  className={`text-right font-semibold tabular-nums md:text-left ${r.tone === 'earn' ? 'text-good' : r.tone === 'none' ? 'font-normal text-mute' : ''}`}
                >
                  {r.amount}
                </span>
                <span role="cell" className="hidden md:block">
                  <StatusPill row={r} />
                </span>
                <span role="cell" className="hidden items-center justify-end gap-1.5 md:flex">
                  {r.canReclaim && (
                    <button
                      type="button"
                      disabled={reclaimBusy}
                      onClick={(e) => {
                        e.stopPropagation()
                        onReclaim(r)
                      }}
                      className="rounded-full bg-badSoft px-3 py-1.5 text-[12px] font-semibold text-bad transition hover:brightness-95 disabled:opacity-50"
                    >
                      Reclaim
                    </button>
                  )}
                  {r.handle && (
                    <motion.button
                      type="button"
                      aria-label={`Call ${r.name} again`}
                      whileTap={{ scale: 0.88 }}
                      onClick={(e) => {
                        e.stopPropagation()
                        onCall(r.handle!)
                      }}
                      className="grid h-9 w-9 place-items-center rounded-full bg-white text-brand opacity-70 shadow-[inset_0_0_0_1px_#dfe6f3] transition hover:bg-brand hover:text-white hover:opacity-100 group-hover:opacity-100"
                    >
                      <Phone size={15} />
                    </motion.button>
                  )}
                </span>
              </div>
              <AnimatePresence initial={false}>
                {expandable && isOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.25, ease: EASE }}
                    className="overflow-hidden"
                  >
                    <div className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-canvas px-4 py-3 text-[13px]">
                      <span className="mr-2 text-mute">Onchain record</span>
                      {r.links.length === 0 && <span className="text-mute">Nothing onchain yet.</span>}
                      {r.links.map((l) => (
                        <a
                          key={l.url}
                          href={l.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 font-medium text-brand shadow-[inset_0_0_0_1px_#dfe6f3] transition hover:bg-brandSoft"
                        >
                          {l.label} <ExternalLink size={12} />
                        </a>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}
