import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, ArrowUpCircle, Check, ChevronRight, Gem, MoreVertical, Phone, Rocket } from 'lucide-react'
import { SILK } from '@/ui/motion'
import { Count } from '@/web/parts/Count'
import type { ContactItem, SeriesByRange, WebCallRow, WebPage } from '@/web/types'

export interface OverviewProps {
  balance: number | null
  network: string
  series: SeriesByRange
  escrow: number
  spentToday: number
  earnedToday: number
  callsToday: { spent: number; earned: number }
  rows: WebCallRow[]
  contacts: ContactItem[]
  /** Setup steps done out of the total, or null once everything is set up. */
  setup: { done: number; total: number } | null
  onPage: (p: WebPage) => void
  onCall: (handle: string) => void
  onReclaim: (row: WebCallRow) => void
  reclaimBusy: boolean
  faucetUrl: string
  /** Optional account metadata for the redesigned Overview header & Nomino Voice Pass. */
  handle?: string
  nominoId?: string
  rateLabel?: string
}

const AVATAR_TONES = [
  'bg-brandSoft text-brand',
  'bg-goodSoft text-good',
  'bg-chip text-ink',
  'bg-[#e1ebff] text-brand',
  'bg-[#e4f7ee] text-good',
  'bg-chip text-body',
] as const

function initials(name: string): string {
  const clean = name.replace(/^@/, '').trim()
  if (!clean) return '?'
  const parts = clean.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return clean.slice(0, 2).toUpperCase()
}

export function Overview(p: OverviewProps) {
  const filterTabs = ['all', 'outgoing', 'incoming'] as const
  const [filter, setFilter] = useState<(typeof filterTabs)[number]>('all')
  const [copiedId, setCopiedId] = useState(false)

  const filteredRows = p.rows.filter((r) => filter === 'all' || r.kind === filter).slice(0, 7)

  // Compute 5-bar weekly call activity heights from the real 7d series
  const rawSeries = p.series['7d']
  const combined = rawSeries.spent.map((s, i) => s + (rawSeries.earned[i] ?? 0))
  const tail5 = combined.slice(-5)
  const labels5 = rawSeries.labels.slice(-5)
  const maxVal = Math.max(...tail5, 0.001)
  const fallbackBars = [
    { label: 'Mon', h: 28, peak: '' },
    { label: 'Tue', h: 20, peak: '' },
    { label: 'Wed', h: 52, peak: 'blue' },
    { label: 'Thu', h: 38, peak: '' },
    { label: 'Fri', h: 60, peak: 'mint' },
  ]
  const hasRealSeries = tail5.some((v) => v > 0)
  const bars = hasRealSeries
    ? tail5.map((v, i) => ({
        label: (labels5[i] ?? '').slice(0, 3) || `D${i + 1}`,
        h: Math.max(16, Math.round((v / maxVal) * 60)),
        peak: v === maxVal ? 'blue' : i === tail5.length - 1 ? 'mint' : '',
      }))
    : fallbackBars

  // Call mix gauge share (free contacts vs paid calls vs escrow)
  const totalCalls = p.rows.length
  const freeCount = p.rows.filter((r) => r.tone === 'none').length
  const freePct = totalCalls > 0 ? Math.round((freeCount / totalCalls) * 100) : 100

  // Spent & earned split for today
  const totalToday = p.spentToday + p.earnedToday
  const spentPct = totalToday > 0 ? Math.round((p.spentToday / totalToday) * 100) : 50
  const earnedPct = 100 - spentPct

  const displayId = p.nominoId ? p.nominoId.replace(/-/g, ' · ') : 'NOMINO · VOICE · PASS'
  const cleanHandle = p.handle ? `@${p.handle.replace(/^@/, '')}` : ''

  function copyNominoId() {
    if (!p.nominoId || !navigator.clipboard) return
    void navigator.clipboard.writeText(p.nominoId).then(() => {
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 1800)
    })
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Row 1: Context Heading + Quick Contacts Strip */}
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 1.03 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.72, delay: 0.04, ease: SILK }}
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] text-ink sm:text-[32px]">
            Overview{cleanHandle && (
              <>
                , <span className="text-brand">{cleanHandle}</span>
              </>
            )}
          </h1>
          <p className="mt-1 text-[13px] text-mute">Manage your voice calls and Arc USDC balance</p>
        </div>

        <div className="flex items-center gap-2.5 rounded-full border border-[#e4e7ee] bg-white px-3.5 py-2">
          {p.contacts.length === 0 ? (
            <button
              type="button"
              onClick={() => p.onPage('account')}
              className="px-2 text-[12px] font-medium text-mute transition-colors hover:text-ink"
            >
              Add saved contacts for free calls
            </button>
          ) : (
            p.contacts.slice(0, 6).map((c, i) => (
                <button
                  key={`${c.name}-${i}`}
                  type="button"
                  disabled={!c.handle}
                  title={`Call ${c.name}${c.online ? ' (Online)' : ' (Offline)'}`}
                  onClick={() => c.handle && p.onCall(c.handle)}
                  className={`relative grid h-10 w-10 place-items-center rounded-full text-[12px] font-semibold transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 disabled:opacity-60 ${AVATAR_TONES[i % AVATAR_TONES.length]}`}
                >
                  {c.avatarUrl ? (
                    <img src={c.avatarUrl} alt={c.name} className="h-full w-full rounded-full object-cover" />
                  ) : (
                    initials(c.name)
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3 items-center justify-center">
                    {c.online && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex h-2.5 w-2.5 rounded-full border-2 border-white ${
                        c.online ? 'bg-[#10b981]' : 'bg-[#cbd5e1]'
                      }`}
                    />
                  </span>
                </button>
            ))
          )}
          <button
            type="button"
            onClick={() => p.onPage('account')}
            aria-label="Manage contacts"
            className="grid h-7 w-7 place-items-center rounded-full text-mute transition-colors hover:bg-canvas hover:text-ink"
          >
            <ChevronRight size={16} strokeWidth={1.7} />
          </button>
        </div>
      </motion.div>

      {/* Quiet setup reminder if rate confirmation is still pending */}
      {p.setup && (
        <button
          type="button"
          onClick={() => p.onPage('account')}
          className="flex items-center gap-3.5 rounded-2xl border border-[#e4e7ee] bg-white px-5 py-3 text-left transition-colors hover:bg-[#fafbfd]"
        >
          <Rocket size={18} strokeWidth={1.6} className="shrink-0 text-brand" />
          <span className="flex-1">
            <span className="block text-[13px] font-medium text-ink">
              Finish setup · {p.setup.done} of {p.setup.total} steps complete
            </span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-chip">
              <span
                className="block h-full rounded-full bg-brand transition-[width] duration-300"
                style={{ width: `${(p.setup.done / p.setup.total) * 100}%` }}
              />
            </span>
          </span>
          <ArrowRight size={16} strokeWidth={1.6} className="text-mute" />
        </button>
      )}

      {/* Row 2: 3-Column Bento (Wallet Balance | Nomino Voice Pass | Call Mix) */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.18fr)_minmax(0,1.12fr)_minmax(0,0.88fr)]">
        {/* Card 1: Wallet Balance + 5-Bar Trend */}
        <motion.section
          aria-label="Wallet balance"
          initial={{ opacity: 0, y: 22, scale: 1.035 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.78, delay: 0.12, ease: SILK }}
          className="flex min-h-[224px] flex-col justify-between rounded-[20px] border border-[#e4e7ee] bg-white p-5"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-medium text-ink">Wallet Balance</h2>
              <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-good">
                <span className="h-[7px] w-[7px] rounded-full bg-mint" />
                Ready
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              {p.balance === null ? (
                <span aria-label="Balance unavailable" className="text-[28px] font-semibold tracking-[-0.025em]">
                  —
                </span>
              ) : (
                <span className="inline-flex items-baseline gap-1.5">
                  <Count value={p.balance} className="text-[28px] font-semibold tracking-[-0.025em] tabular-nums" />
                  <span className="text-[16px] font-semibold text-ink">USDC</span>
                </span>
              )}
              <span className="text-[12px] text-mute">Total balance</span>
            </div>
          </div>

          <div className="mt-4 flex items-end justify-between gap-3">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <svg width="64" height="24" viewBox="0 0 68 26" fill="none" aria-hidden="true">
                  <path
                    d="M2 20 C 12 20, 16 6, 26 8 C 36 10, 42 22, 52 14 C 58 9, 62 6, 66 4"
                    stroke="#2563eb"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="mono inline-flex items-center gap-1 text-[12px] font-semibold text-good tabular-nums">
                  <ArrowUpCircle size={15} strokeWidth={1.6} />
                  {p.callsToday.spent + p.callsToday.earned} today
                </span>
              </div>
              <span className="text-[11px] leading-[1.35] text-mute">
                Updated every call
                <br />
                {p.escrow > 0 ? `${p.escrow.toFixed(2)} USDC locked` : 'Nothing locked'}
              </span>
            </div>

            <div className="flex items-end gap-2.5" aria-label="Recent 5-day call activity">
              {bars.map((b, idx) => (
                <div key={`${b.label}-${idx}`} className="flex flex-col items-center gap-1.5">
                  <motion.span
                    initial={{ scaleY: 0, opacity: 0.4 }}
                    animate={{ scaleY: 1, opacity: 1 }}
                    transition={{ duration: 0.85, delay: 0.28 + idx * 0.08, ease: SILK }}
                    style={{ height: `${b.h}px`, originY: 1 }}
                    className={`block w-[22px] rounded-[9px] transition-opacity hover:opacity-90 ${
                      b.peak === 'blue' ? 'bg-brand' : b.peak === 'mint' ? 'bg-mint' : 'bg-[#cfe0fa]'
                    }`}
                  />
                  <span className="text-[11px] font-medium text-mute">{b.label}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* Card 2: Luminous Centerpiece — Nomino Voice Pass */}
        <motion.section
          aria-label="Nomino Voice Pass"
          initial={{ opacity: 0, y: 22, scale: 1.04 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          whileHover={p.nominoId ? { y: -3, scale: 1.01 } : undefined}
          whileTap={p.nominoId ? { scale: 0.985 } : undefined}
          transition={{ duration: 0.82, delay: 0.2, ease: SILK }}
          onClick={copyNominoId}
          role={p.nominoId ? 'button' : undefined}
          tabIndex={p.nominoId ? 0 : undefined}
          onKeyDown={(e) => {
            if (p.nominoId && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              copyNominoId()
            }
          }}
          className={`relative flex min-h-[224px] flex-col justify-between overflow-hidden rounded-[20px] bg-[linear-gradient(135deg,#5c96f5_0%,#2563eb_56%,#1c46ad_100%)] p-5 text-white ${
            p.nominoId ? 'cursor-pointer' : ''
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-20 h-[250px] w-[250px] rounded-full bg-mint/15"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 -left-14 h-[200px] w-[200px] rounded-full bg-white/10"
          />

          <div className="relative z-10 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-[0.08em] text-white/85">
              {copiedId ? 'NOMINO ID COPIED' : 'NOMINO VOICE PASS'}
            </span>
            {copiedId ? (
              <Check size={16} className="text-mint" />
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M9 15a4.2 4.2 0 0 0 0-6" stroke="#ffffff" strokeOpacity="0.88" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M12.5 17.5a7.8 7.8 0 0 0 0-11" stroke="#ffffff" strokeOpacity="0.88" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M16 20a11.3 11.3 0 0 0 0-16" stroke="#ffffff" strokeOpacity="0.88" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            )}
          </div>

          <div className="relative z-10 my-2 flex flex-col gap-3">
            <svg width="38" height="26" viewBox="0 0 38 26" fill="none" aria-hidden="true">
              <rect width="38" height="26" rx="5" fill="#fdf0d5" />
              <path d="M13 0v26M25 0v26M0 9h13M25 9h13M0 17h13M25 17h13" stroke="#1d2330" strokeOpacity="0.22" strokeWidth="1" />
            </svg>
            <div className="mono text-[17px] font-medium tracking-[0.06em] text-white">{displayId}</div>
          </div>

          <div className="relative z-10 flex items-end justify-between gap-2">
            <div>
              <div className="text-[11px] text-white/75">{p.rateLabel ?? 'Default rate · $0.00006/min'}</div>
              <div className="mt-0.5 text-[14px] font-semibold text-white">{cleanHandle || 'Your voice pass'}</div>
            </div>
            <svg width="42" height="26" viewBox="0 0 42 26" fill="none" aria-hidden="true">
              <circle cx="15" cy="13" r="11" fill="#3fd6a6" fillOpacity="0.92" />
              <circle cx="27" cy="13" r="11" fill="#ffffff" fillOpacity="0.72" />
            </svg>
          </div>
        </motion.section>

        {/* Card 3: Call Mix 180-deg Segmented Gauge */}
        <motion.section
          aria-label="Call mix"
          initial={{ opacity: 0, y: 22, scale: 1.035 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.82, delay: 0.28, ease: SILK }}
          className="flex min-h-[224px] flex-col justify-between rounded-[20px] border border-[#e4e7ee] bg-white p-5"
        >
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-medium text-ink">Call Mix</h2>
              <button
                type="button"
                onClick={() => p.onPage('calls')}
                aria-label="View call details"
                className="grid h-7 w-7 place-items-center rounded-lg text-mute transition-colors hover:bg-canvas hover:text-ink"
              >
                <MoreVertical size={15} strokeWidth={1.6} />
              </button>
            </div>
            <div className="mt-1.5 flex flex-col gap-1 text-[11px] text-mute">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[7px] w-[7px] rounded-full bg-brand" /> Free contacts
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[7px] w-[7px] rounded-full bg-mint" /> Paid calls
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[7px] w-[7px] rounded-full bg-[#e6c873]" /> Locked escrow
              </span>
            </div>
          </div>

          <div className="relative mt-1 grid place-items-center">
            <svg width="184" height="98" viewBox="0 0 188 100" fill="none" aria-hidden="true">
              <path d="M18 90 A 76 76 0 0 1 170 90" stroke="#eceef3" strokeWidth="14" strokeLinecap="round" />
              <motion.path
                d="M18 90 A 76 76 0 0 1 112 16"
                stroke="#2563eb"
                strokeWidth="14"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 1.05, delay: 0.35, ease: SILK }}
              />
              <motion.path
                d="M126 20 A 76 76 0 0 1 158 49"
                stroke="#3fd6a6"
                strokeWidth="14"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.9, delay: 0.55, ease: SILK }}
              />
              <motion.path
                d="M164 62 A 76 76 0 0 1 169 78"
                stroke="#e6c873"
                strokeWidth="14"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.7, delay: 0.7, ease: SILK }}
              />
            </svg>
            <div className="absolute bottom-1 text-center">
              <div className="text-[22px] font-semibold leading-tight text-ink tabular-nums">{freePct}%</div>
              <div className="text-[11px] text-mute">Free calls</div>
            </div>
          </div>
        </motion.section>
      </div>

      {/* Row 3: Bottom Asymmetric Split (Recent Calls | Spent & Earned + Faucet Promo) */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.48fr)_minmax(0,1fr)]">
        {/* Left Wide Card: Recent Calls */}
        <motion.section
          aria-label="Recent calls"
          initial={{ opacity: 0, y: 22, scale: 1.03 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.84, delay: 0.34, ease: SILK }}
          className="flex flex-col rounded-[20px] border border-[#e4e7ee] bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-ink">Recent Calls</h2>
            <div className="flex items-center gap-1" role="tablist" aria-label="Filter recent calls">
              {filterTabs.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={filter === f}
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1 text-[12px] font-medium capitalize transition-colors ${
                    filter === f ? 'bg-ink text-white' : 'text-mute hover:bg-canvas hover:text-ink'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3.5 flex flex-1 flex-col gap-2.5">
            {filteredRows.length === 0 ? (
              <p className="rounded-2xl bg-canvas px-4 py-10 text-center text-[13px] text-mute">
                No calls yet. Start one with the New call button.
              </p>
            ) : (
              filteredRows.map((r, idx) => (
                <div
                  key={r.id}
                  className="flex min-h-[56px] items-center justify-between gap-3 rounded-[14px] bg-canvas px-3 py-2 transition-colors hover:bg-[#eef1f7]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full text-[12px] font-semibold ${AVATAR_TONES[idx % AVATAR_TONES.length]}`}
                    >
                      {r.avatarUrl ? (
                        <img src={r.avatarUrl} alt={r.name} className="h-full w-full object-cover" />
                      ) : (
                        initials(r.name)
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-ink">{r.name}</div>
                      <div className="truncate text-[12px] text-mute">
                        {r.when} · {r.duration} · <span className="capitalize">{r.kind}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`mono text-[13px] font-medium tabular-nums ${
                        r.tone === 'earn' || r.tone === 'none' ? 'text-good' : 'text-ink'
                      }`}
                    >
                      {r.tone === 'none' ? 'Free' : r.amount}
                    </span>

                    {r.canReclaim && (
                      <button
                        type="button"
                        disabled={p.reclaimBusy}
                        onClick={() => p.onReclaim(r)}
                        className="rounded-full bg-badSoft px-2.5 py-1 text-[11px] font-semibold text-bad disabled:opacity-50"
                      >
                        Reclaim
                      </button>
                    )}

                    {r.handle && (
                      <button
                        type="button"
                        aria-label={`Call ${r.name} again`}
                        onClick={() => p.onCall(r.handle!)}
                        className="grid h-8 w-8 place-items-center rounded-full border border-[#e4e7ee] bg-white text-ink transition-colors hover:bg-ink hover:text-white"
                      >
                        <Phone size={13} strokeWidth={1.7} />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {p.rows.length > 4 && (
            <button
              type="button"
              onClick={() => p.onPage('calls')}
              className="mt-3 inline-flex items-center gap-1.5 self-start text-[12px] font-semibold text-brand hover:underline"
            >
              View all calls <ArrowRight size={13} />
            </button>
          )}
        </motion.section>

        {/* Right Stacked Column: Spent & Earned + Dark Faucet Promo Bar */}
        <div className="flex flex-col gap-4">
          <motion.section
            aria-label="Spent and earned"
            initial={{ opacity: 0, y: 22, scale: 1.03 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.84, delay: 0.4, ease: SILK }}
            className="flex flex-1 flex-col justify-between rounded-[20px] border border-[#e4e7ee] bg-white p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-medium text-ink">Spent &amp; Earned</h2>
              <span className="text-[12px] text-mute">Today</span>
            </div>

            <div className="my-3 flex items-start justify-between gap-3">
              <div>
                <div className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink tabular-nums">
                  {spentPct}%
                </div>
                <div className="mt-0.5 text-[12px] text-mute tabular-nums">
                  Spent · {p.spentToday.toFixed(2)} USDC
                </div>
              </div>
              <div className="text-right">
                <div className="text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink tabular-nums">
                  {earnedPct}%
                </div>
                <div className="mt-0.5 text-[12px] text-mute tabular-nums">
                  Earned · {p.earnedToday.toFixed(2)} USDC
                </div>
              </div>
            </div>

            <div className="flex w-full gap-2" aria-label={`${spentPct}% spent, ${earnedPct}% earned`}>
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.9, delay: 0.48, ease: SILK }}
                style={{ width: `${Math.max(12, Math.min(88, spentPct))}%`, originX: 0 }}
                className="h-5 rounded-[8px] bg-focus"
              />
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.9, delay: 0.56, ease: SILK }}
                style={{ originX: 0 }}
                className="h-5 flex-1 rounded-[8px] bg-mint"
              />
            </div>
          </motion.section>

          <motion.section
            aria-label="Test USDC faucet"
            initial={{ opacity: 0, y: 22, scale: 1.03 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.86, delay: 0.48, ease: SILK }}
            className="flex min-h-[92px] items-center justify-between gap-3.5 rounded-[20px] bg-ink px-5 py-4 text-white"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-mint">
                <Gem size={18} strokeWidth={1.6} />
              </span>
              <div className="min-w-0">
                <div className="text-[15px] font-semibold leading-tight">Need test USDC?</div>
                <div className="mt-0.5 text-[11.5px] leading-snug text-white/70">
                  Grab free testnet USDC from Circle faucet
                </div>
              </div>
            </div>
            <motion.a
              href={p.faucetUrl}
              target="_blank"
              rel="noopener noreferrer"
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              className="inline-flex h-[38px] shrink-0 items-center rounded-full bg-white px-4 text-[13px] font-semibold text-ink transition-colors hover:bg-canvas"
            >
              Get USDC
            </motion.a>
          </motion.section>
        </div>
      </div>
    </div>
  )
}
