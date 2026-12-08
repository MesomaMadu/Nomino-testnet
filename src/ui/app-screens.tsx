import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BreathingAura, EASE, LivingVoiceOrb, Reveal } from '@/ui/motion'
import { Mic, MicOff, PhoneOff, Phone as PhoneIcon, Volume1, Volume2 } from 'lucide-react'
import { Avatar, BG, Icon, IconButton, Pill, PrimaryButton, Screen } from '@/ui/kit'

/** Home, Calls, Wallet, Start-a-call and In-call screens (pure views, formatted data comes in as props). */

const tile = 'rounded-card bg-white p-4'

export interface RecentContact {
  name: string
  sub: string
  onCall: () => void
}

export function HomeView({
  dateLabel,
  greeting,
  handle,
  live,
  escrow,
  spent,
  spentNote,
  recent,
  onMenu,
  menu,
  children,
}: {
  dateLabel: string
  greeting: string
  handle: string
  live: { peer: string; time: string; onOpen: () => void } | null
  escrow: string
  spent: string
  spentNote: string
  recent: RecentContact[]
  onMenu: () => void
  menu: ReactNode
  children?: ReactNode
}) {
  return (
    <Screen bg="#ffffff" padBottom>
      <div className="relative overflow-hidden">
        <BreathingAura variant="mint" />
        <div className="relative z-30 flex items-center justify-between px-5 pt-7">
          <IconButton label="Menu" onClick={onMenu}>
            <Icon name="settings" />
          </IconButton>
          {menu}
        </div>
        <Reveal delay={0.04} className="relative z-10 px-5 pt-9">
        <div className="text-sm text-body">{dateLabel}</div>
        <h1 className="mt-1 text-[34px] font-semibold leading-[1.1] tracking-[-0.02em]">
          {greeting}
          <br />
          <span className="text-[#6b7280]">{handle},</span>
        </h1>
      </Reveal>

      {live && (
        <motion.button
          type="button"
          onClick={live.onOpen}
          className="mx-5 mt-7 flex w-[calc(100%-2.5rem)] items-center gap-3 rounded-card bg-white p-4 text-left shadow-tile"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          <Avatar name={live.peer} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] text-mute">Live call</div>
            <div className="truncate font-semibold">
              {live.peer} · {live.time}
            </div>
          </div>
          <Pill tone="good">live</Pill>
        </motion.button>
      )}

      <Reveal delay={0.12} className={`mx-5 grid grid-cols-2 gap-3 ${live ? 'mt-3' : 'mt-7'}`}>
        <div className={tile}>
          <div className="text-[13px] text-mute">Locked in escrow</div>
          <div className="mt-3.5 text-[26px] font-semibold tabular-nums">{escrow}</div>
          <div className="text-[13px] text-mute">USDC</div>
        </div>
        <div className={tile}>
          <div className="text-[13px] text-mute">Spent today</div>
          <div className="mt-3.5 text-[26px] font-semibold tabular-nums">{spent}</div>
          <div className="text-[13px] text-mute">USDC · {spentNote}</div>
        </div>
      </Reveal>

      <Reveal delay={0.2} className="mx-5 mb-3 mt-[26px] flex items-center justify-between">
        <h2 className="text-lg font-semibold">Recent</h2>
      </Reveal>
      {recent.length === 0 ? (
        <p className="relative z-10 mx-5 rounded-card bg-white/70 p-4 text-sm text-mute">People you call will show up here. Tap the call button to start.</p>
      ) : (
        <div className="relative z-10 flex flex-col gap-2.5 px-5 pb-2">
          {recent.slice(0, 7).map((r, i) => (
            <motion.button
              key={`${r.name}-${i}`}
              type="button"
              onClick={r.onCall}
              className="flex w-full items-center gap-3.5 rounded-card border border-hair/70 bg-white px-4 py-3.5 text-left shadow-[0_2px_10px_rgba(29,35,48,0.03)]"
              initial={{ opacity: 0, y: 18, scale: 1.02 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: 0.62, delay: 0.16 + i * 0.06, ease: EASE }}
            >
              <Avatar name={r.name} size={42} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold text-ink">{r.name}</div>
                <div className="truncate text-[13px] text-mute">{r.sub}</div>
              </div>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brandSoft text-brand">
                <Icon name="phone" size={17} />
              </span>
            </motion.button>
          ))}
        </div>
      )}
      {children && (
        <Reveal delay={0.4} className="relative z-10 mt-6 flex flex-col gap-3 px-5">
          {children}
        </Reveal>
      )}
      </div>
    </Screen>
  )
}

export type CallFilter = 'all' | 'outgoing' | 'incoming' | 'missed'

export interface CallRowView {
  id: string
  name: string
  when: string
  kind: 'outgoing' | 'incoming' | 'missed'
  detail: string
  amount: string
  tone: 'pay' | 'earn' | 'none'
  unsettled: boolean
  canReclaim: boolean
  explorerUrl: string | null
}

const FILTERS: { id: CallFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'outgoing', label: 'Outgoing' },
  { id: 'incoming', label: 'Incoming' },
  { id: 'missed', label: 'Missed' },
]

export function CallsView({
  rows,
  filter,
  onFilter,
  query,
  onQuery,
  onReclaim,
  reclaimBusy,
  note,
}: {
  rows: CallRowView[]
  filter: CallFilter
  onFilter: (f: CallFilter) => void
  query: string
  onQuery: (q: string) => void
  onReclaim: (id: string) => void
  reclaimBusy: boolean
  note?: ReactNode
}) {
  return (
    <Screen bg={BG.canvas} padBottom>
      <div className="flex items-center justify-between gap-3 px-5 pt-8">
        <h1 className="text-[32px] font-semibold tracking-[-0.02em]">Calls</h1>
        <label className="flex h-11 w-[150px] items-center gap-2 rounded-full bg-white px-3.5 text-mute">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <input
            aria-label="Search calls"
            placeholder="Search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            className="w-full min-w-0 bg-transparent text-sm text-ink outline-none"
          />
        </label>
      </div>
      <div className="flex gap-2 overflow-x-auto px-5 pt-5 text-sm" role="tablist" aria-label="Filter calls">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            onClick={() => onFilter(f.id)}
            className={`relative h-9 shrink-0 rounded-full bg-white px-4 transition-colors ${filter === f.id ? 'font-medium text-white' : 'text-body'}`}
          >
            {filter === f.id && (
              <motion.span layoutId="filter-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />
            )}
            <span className="relative">{f.label}</span>
          </button>
        ))}
      </div>
      {note}
      <ul className="relative flex flex-col gap-3 px-5 pt-4">
        {rows.length === 0 && <li className="rounded-card bg-white p-4 text-sm text-mute">No calls here yet.</li>}
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map((r, i) => (
            <motion.li
              key={r.id}
              layout
              className="rounded-card bg-white p-4"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.35, delay: Math.min(i, 6) * 0.05, ease: EASE }}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-lg font-semibold">
                  {r.name}
                  {r.unsettled && (
                    <span className="ml-1.5 align-middle">
                      <Pill tone="bad">Reclaim</Pill>
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-[13px] text-mute">{r.when}</span>
              </div>
              <div className="my-3 h-px bg-hair" />
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-mute">{r.detail}</span>
                <span className="flex items-center gap-2">
                  {r.canReclaim && (
                    <button
                      type="button"
                      disabled={reclaimBusy}
                      onClick={() => onReclaim(r.id)}
                      className="rounded-full bg-badSoft px-3 py-1 text-xs font-semibold text-bad disabled:opacity-50"
                    >
                      Reclaim budget
                    </button>
                  )}
                  <span className={r.tone === 'earn' ? 'font-semibold text-good' : r.tone === 'pay' ? 'font-semibold' : 'text-mute'}>{r.amount}</span>
                  {r.explorerUrl && (
                    <a href={r.explorerUrl} target="_blank" rel="noopener noreferrer" aria-label="View settlement on explorer" className="text-mute">
                      <Icon name="arrow" size={16} />
                    </a>
                  )}
                </span>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Screen>
  )
}

export interface ActivityRow {
  id: string
  title: string
  when: string
  amount: string
  tone: 'pay' | 'earn'
}

export function WalletView({
  addressShort,
  copied,
  onCopy,
  balance,
  network,
  escrow,
  inCall,
  activity,
  onAddFunds,
  onExport,
  onReceive,
  wrongChain,
  switching,
  onSwitch,
  children,
}: {
  addressShort: string
  copied: boolean
  onCopy: () => void
  balance: string
  network: string
  escrow: string
  inCall: boolean
  activity: ActivityRow[]
  onAddFunds: () => void
  onExport: () => void
  onReceive: () => void
  wrongChain: boolean
  switching: boolean
  onSwitch: () => void
  children?: ReactNode
}) {
  const action = 'flex h-[76px] flex-col items-center justify-center gap-1.5 rounded-card bg-white text-sm font-medium'
  return (
    <Screen bg={BG.canvas} padBottom>
      <div className="flex items-center justify-between gap-3 px-5 pt-8">
        <h1 className="text-[32px] font-semibold tracking-[-0.02em]">Wallet</h1>
        {addressShort && (
          <button type="button" aria-label="Copy address" onClick={onCopy} className="mono flex h-10 items-center gap-2 rounded-full bg-white px-3.5 text-sm font-medium">
            {addressShort}
            <Icon name={copied ? 'check' : 'copy'} size={16} />
          </button>
        )}
      </div>
      <motion.div
        className="mx-5 mt-5 rounded-sheet p-[22px]"
        style={{ background: 'linear-gradient(150deg,#d6f6e6,#dce8ff 70%)' }}
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, delay: 0.05, ease: EASE }}
      >
        <div className="text-sm text-body">Available balance</div>
        <div className="mt-1.5 text-[42px] font-bold tracking-[-0.03em] tabular-nums">
          {balance} <span className="text-lg font-medium tracking-normal">USDC</span>
        </div>
        <span className="mt-2 inline-block rounded-full bg-white/70 px-3 py-1 text-[13px] text-body">{network}</span>
      </motion.div>
      {wrongChain && (
        <div className="mx-5 mt-3">
          <PrimaryButton disabled={switching} onClick={onSwitch}>
            {switching ? 'Switching...' : 'Switch to Arc Testnet'}
          </PrimaryButton>
        </div>
      )}
      <Reveal delay={0.14} className="mx-5 mt-3 grid grid-cols-3 gap-3">
        <button type="button" onClick={onAddFunds} className={action}>
          <Icon name="plus" />
          Add funds
        </button>
        <button type="button" onClick={onReceive} className={action}>
          <Icon name="back" />
          Receive
        </button>
        <button type="button" onClick={onExport} className={action}>
          <Icon name="download" />
          Export key
        </button>
      </Reveal>
      <Reveal delay={0.2} className="mx-5 mt-3 flex items-center justify-between rounded-card bg-white p-4">
        <div>
          <div className="text-[13px] text-mute">Locked in escrow</div>
          <div className="mt-0.5 text-xl font-semibold tabular-nums">{escrow} USDC</div>
        </div>
        {inCall && <Pill tone="good">In a live call</Pill>}
      </Reveal>
      <Reveal delay={0.26}>
        <h2 className="mx-5 mb-2.5 mt-[22px] text-lg font-semibold">Activity</h2>
        <div className="mx-5 rounded-card bg-white px-4 py-1">
          {activity.length === 0 && <p className="py-4 text-sm text-mute">Your payments will show up here.</p>}
          {activity.map((a, i) => (
            <div key={a.id} className={`flex items-center justify-between gap-3 py-3.5 ${i < activity.length - 1 ? 'border-b border-hair' : ''}`}>
              <div className="min-w-0">
                <div className="truncate font-medium">{a.title}</div>
                <div className="text-[13px] text-mute">{a.when}</div>
              </div>
              <b className={`shrink-0 tabular-nums ${a.tone === 'earn' ? 'text-good' : ''}`}>{a.amount}</b>
            </div>
          ))}
        </div>
      </Reveal>
      {children && <div className="mt-3 flex flex-col gap-3 px-5">{children}</div>}
    </Screen>
  )
}

export interface CallTarget {
  name: string
  sub: string
  available: boolean
  rate: string
  perMinute: string
}

const STEP_RING = ['border-[#3b82f6]', 'border-[#c9dcff]', 'border-[#d5d8e0]', 'border-[#d5d8e0]']

export function StartCallView({
  handle,
  onHandle,
  target,
  budget,
  onBudget,
  budgetError,
  chips,
  lasts,
  blockSeconds,
  ringSeconds,
  relayOnly,
  onRelayOnly,
  ack,
  onAck,
  secure,
  escrowReady,
  canStart,
  onStart,
  onClose,
  footer,
}: {
  handle: string
  onHandle: (h: string) => void
  target: CallTarget | null
  budget: string
  onBudget: (v: string) => void
  budgetError: string | null
  chips: string[]
  lasts: string | null
  blockSeconds: number
  ringSeconds: number
  relayOnly: boolean
  onRelayOnly: (v: boolean) => void
  ack: boolean
  onAck: (v: boolean) => void
  secure: boolean
  escrowReady: boolean
  canStart: boolean
  onStart: () => void
  onClose: () => void
  footer?: ReactNode
}) {
  const label = target?.name ?? 'they'
  const steps: [string, string, string][] = [
    ['Step 1', 'Lock budget in escrow', budget ? `${budget} USDC` : 'your budget'],
    ['Step 2', `${target ? `${target.name}’s` : 'Their'} phone rings`, `${ringSeconds} s max`],
    ['Step 3', `You talk, signed every ${blockSeconds} s`, 'per second'],
    ['Step 4', `${target ? target.name : 'They'} ${target ? 'is' : 'are'} paid, rest refunded`, 'automatic'],
  ]
  return (
    <Screen bg={BG.white}>
      <div className="px-5 pb-40 pt-7">
        <div className="flex items-center justify-between">
          <span className="text-[26px] font-bold tracking-[-0.03em]">New call</span>
          <IconButton label="Close" onClick={onClose} soft>
            <Icon name="close" size={24} />
          </IconButton>
        </div>

        <label htmlFor="handle" className="mb-2 mt-5 block text-[13px] font-medium text-body">
          Who do you want to call
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-[18px] top-1/2 -translate-y-1/2 text-base text-mute">@</span>
          <input
            id="handle"
            className="field !pl-9"
            placeholder="username"
            value={handle}
            onChange={(e) => onHandle(e.target.value.trim().toLowerCase())}
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
          />
        </div>

        <AnimatePresence initial={false}>
          {target && (
            <motion.div key={target.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }}>
              <div className="mt-4 flex items-center justify-between rounded-2xl bg-canvas px-4 py-3.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={target.name} size={40} />
                  <div>
                    <div className="text-[15px] font-semibold">{target.name}</div>
                    <div className={`text-[13px] ${target.available ? 'text-brand' : 'text-bad'}`}>{target.sub}</div>
                  </div>
                </div>
                <div className="text-right text-[13px] text-mute">
                  <span className="text-[15px] font-semibold text-ink tabular-nums">{target.perMinute}</span>
                  <br />
                  USDC / min
                </div>
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                <Pill tone="brand">Wallet verified</Pill>
                <Pill tone="good">Escrow secured</Pill>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <h2 className="mb-3 mt-6 text-[15px] font-semibold">How billing works</h2>
        <ol className="text-[15px]">
          {steps.map(([n, text, right], i) => (
            <motion.li
              key={n}
              className="flex gap-3.5"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35, delay: 0.15 + i * 0.07, ease: EASE }}
            >
              <div className="flex flex-col items-center">
                <span className={`h-4 w-4 rounded-full border-[3px] bg-white ${STEP_RING[i]}`} />
                {i < steps.length - 1 && <span className="h-[30px] w-0.5 bg-[#e5e7ee]" />}
              </div>
              <div className="-mt-0.5 flex flex-1 justify-between gap-3">
                <div>
                  <div className="text-[13px] text-mute">{n}</div>
                  {text}
                </div>
                <span className="shrink-0 font-semibold">{right}</span>
              </div>
            </motion.li>
          ))}
        </ol>

        <label htmlFor="budget" className="mb-2 mt-6 block text-[13px] font-medium text-body">
          Budget to lock (USDC)
        </label>
        <input id="budget" className="field tabular-nums" inputMode="decimal" placeholder="10.00" value={budget} onChange={(e) => onBudget(e.target.value)} />
        <div className="mt-2.5 flex gap-2">
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onBudget(c)}
              className={`h-9 rounded-full px-4 text-sm ${budget === c ? 'bg-ink font-medium text-white' : 'bg-chip text-ink'}`}
            >
              {c}
            </button>
          ))}
        </div>
        {budgetError && (
          <p role="alert" className="mt-2 text-[13px] text-bad">
            {budgetError}
          </p>
        )}

        <div className="mt-5 rounded-sheet p-[18px] text-center" style={{ background: 'linear-gradient(160deg,#d6f6e6,#f5f6f9 70%)' }}>
          <div className="text-sm text-body">Rate</div>
          <div className="text-4xl font-bold tracking-[-0.02em] tabular-nums">
            {target ? target.rate : '0.0000'} <span className="text-lg font-medium tracking-normal">USDC/sec</span>
          </div>
          {lasts && (
            <span className="mt-1.5 inline-block rounded-full bg-chip px-3 py-1 text-[13px] text-body">
              {budget} USDC lasts about {lasts}
            </span>
          )}
        </div>

        <div className="mt-[18px] flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-semibold">Private audio</div>
            <div className="max-w-[220px] text-[13px] text-mute">Route audio through a relay to hide your IP address.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={relayOnly}
            onClick={() => onRelayOnly(!relayOnly)}
            className={`h-11 rounded-full px-6 text-[15px] font-medium ${relayOnly ? 'bg-ink text-white' : 'bg-chip text-ink'}`}
          >
            {relayOnly ? 'On' : 'Off'}
          </button>
        </div>

        <p className="mt-5 text-[13px] leading-normal text-mute">
          Billed in blocks of {blockSeconds} seconds, paid in advance. A call that ends mid-block pays for the full block. The part of your budget you do not use comes back to you.
        </p>
        {!ack && (
          <label className="mt-3 flex items-start gap-2.5 text-[13px]">
            <input type="checkbox" className="mt-0.5 h-4 w-4" checked={false} onChange={(e) => onAck(e.target.checked)} />
            <span>I understand a call that ends mid-block pays for the full block with {label === 'they' ? 'the other person' : label}.</span>
          </label>
        )}
        {!secure && <p className="mt-3 rounded-2xl bg-canvas p-3 text-sm">Microphone access needs a secure page (HTTPS). Open this site over HTTPS to make or answer calls.</p>}
        {!escrowReady && <p className="mt-3 rounded-2xl bg-canvas p-3 text-sm">The escrow contract is not deployed yet, so calls are switched off.</p>}
        {footer}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-[430px] gap-3 bg-gradient-to-t from-white from-70% to-white/0 px-5 pb-7 pt-6">
        <PrimaryButton disabled={!canStart} onClick={onStart}>
          {budget ? `Lock ${budget} USDC & call` : 'Lock budget & call'}
        </PrimaryButton>
      </div>
    </Screen>
  )
}

export interface Meter {
  label: string
  value: string
}

export function ActiveCallView({
  phaseLabel,
  peer,
  step,
  clock,
  showClock,
  connection,
  meters,
  status,
  notice,
  phase,
  muted,
  onMute,
  speaker,
  onSpeaker,
  onHangup,
  onAccept,
  onDecline,
  onMinimize,
  footer,
}: {
  phaseLabel: string
  peer: string
  step: string | null
  clock: string
  showClock: boolean
  connection: { label: string; tone: 'good' | 'bad' | 'neutral' } | null
  meters: Meter[]
  status: { text: string; alert: boolean } | null
  notice: string | null
  phase: 'preparing' | 'calling' | 'incoming' | 'connecting' | 'in-call'
  muted: boolean
  onMute: () => void
  speaker?: boolean
  onSpeaker?: () => void
  onHangup: () => void
  onAccept: () => void
  onDecline: () => void
  onMinimize: () => void
  footer?: ReactNode
}) {
  const dot = { good: 'bg-[#3fd6a6]', bad: 'bg-[#ff6b6b]', neutral: 'bg-white/70' }
  const round = 'grid h-16 w-16 place-items-center rounded-full transition duration-150 active:scale-90'
  const orbState = muted ? 'muted' : phase === 'in-call' ? 'active' : 'ringing'
  return (
    <Screen bg="#ffffff">
      <div className="flex min-h-dvh flex-col px-4 pb-8 pt-5">
        {/* Luminous Feathered Electric-Blue Living Call Field (Image 4 Reference) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.55, ease: EASE }}
          className="relative flex flex-1 flex-col items-center justify-between overflow-hidden rounded-[36px] px-5 pb-6 pt-5 text-white shadow-[0_18px_52px_-10px_rgba(37,99,235,0.42),0_0_28px_2px_rgba(96,195,255,0.28)]"
          style={{
            background:
              'linear-gradient(180deg, #77c6ff 0%, #3b82f6 38%, #1d4ed8 72%, #0c226d 100%)',
          }}
        >
          {/* Breathing luminous sheen inside the blue field */}
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 left-1/2 h-64 w-80 -translate-x-1/2 rounded-full bg-white/25 blur-3xl"
            animate={{ scale: [1, 1.15, 1], opacity: [0.55, 0.85, 0.55] }}
            transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut' }}
          />

          {/* Top Bar: Phase Pill & Minimize Button */}
          <div className="relative z-10 flex w-full items-center justify-between">
            <span className="rounded-full bg-white/20 px-3.5 py-1.5 text-[12.5px] font-semibold text-white backdrop-blur-md">
              {phaseLabel}
            </span>
            {phase !== 'incoming' && phase !== 'preparing' && (
              <button
                type="button"
                aria-label="Minimise call"
                onClick={onMinimize}
                className="grid h-10 w-10 place-items-center rounded-full bg-white/20 text-white backdrop-blur-md transition hover:bg-white/30"
              >
                <Icon name="down" />
              </button>
            )}
          </div>

          {/* Peer Name, Live Clock & Connection Status */}
          <div className="relative z-10 mt-3 flex flex-col items-center text-center">
            <div className="text-[22px] font-semibold tracking-[-0.02em] text-white/95">{peer}</div>
            {showClock && (
              <div className="mt-1 text-[17px] font-medium tracking-[0.02em] text-white/80 tabular-nums">{clock}</div>
            )}
            <motion.p
              key={step ?? connection?.label ?? phaseLabel}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE }}
              className="mt-5 max-w-[270px] text-[22px] font-medium leading-snug tracking-[-0.02em] text-white"
            >
              {step ?? (connection ? connection.label : phase === 'in-call' ? 'Direct encrypted voice active' : 'Connecting…')}
            </motion.p>
            {connection && (
              <span className="mt-2.5 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[12px] font-medium text-white/90 backdrop-blur-sm">
                <span className={`h-2 w-2 rounded-full ${dot[connection.tone]}`} />
                {muted ? 'Microphone muted' : 'End-to-end encrypted'}
              </span>
            )}
          </div>

          {/* Center Living Breathing Voice Orb */}
          <div className="relative z-10 my-2">
            <LivingVoiceOrb state={orbState} size={116} />
          </div>

          {/* Compact Translucent Metrics & Status */}
          <div className="relative z-10 w-full">
            {meters.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {meters.map((m, i) => (
                  <motion.div
                    key={m.label}
                    className="rounded-2xl border border-white/15 bg-white/12 px-2.5 py-2.5 text-center backdrop-blur-md"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.08 + i * 0.06, ease: EASE }}
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-white/70">{m.label}</div>
                    <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-white">{m.value}</div>
                  </motion.div>
                ))}
              </div>
            )}
            {status && (
              <p
                role="status"
                className={`mt-2.5 rounded-2xl px-3.5 py-2.5 text-center text-[12.5px] font-medium backdrop-blur-md ${
                  status.alert ? 'bg-bad/85 text-white' : 'bg-white/15 text-white/90'
                }`}
              >
                {status.text}
              </p>
            )}
            {notice && (
              <p role="status" className="mt-2 rounded-2xl bg-white/15 px-3.5 py-2 text-center text-[12.5px] text-white/90">
                {notice}
              </p>
            )}
            {footer}
          </div>
        </motion.div>

        {/* Crisp White Bottom Action Tray — Exact Circular Mute / Red Hang-up / Speaker */}
        <div className="flex items-center justify-center gap-6 pt-6">
          {phase === 'incoming' ? (
            <>
              <motion.button
                type="button"
                aria-label="Decline"
                onClick={onDecline}
                whileTap={{ scale: 0.9 }}
                className={`${round} bg-gradient-to-b from-[#ff5e57] to-[#e03131] text-white shadow-[0_12px_28px_-6px_rgba(224,49,49,0.5)]`}
              >
                <PhoneOff size={24} />
              </motion.button>
              <motion.button
                type="button"
                aria-label="Answer"
                onClick={onAccept}
                whileTap={{ scale: 0.9 }}
                animate={{ scale: [1, 1.06, 1] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                className={`${round} bg-gradient-to-b from-[#3fd6a6] to-[#0f7a4d] text-white shadow-[0_12px_28px_-6px_rgba(15,122,77,0.48)]`}
              >
                <PhoneIcon size={24} />
              </motion.button>
            </>
          ) : (
            <>
              {(phase === 'in-call' || phase === 'connecting') && (
                <button
                  type="button"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  aria-pressed={muted}
                  onClick={onMute}
                  className={`${round} ${muted ? 'bg-ink text-white' : 'bg-[#eef0f5] text-ink hover:bg-[#e4e7ee]'}`}
                >
                  {muted ? <MicOff size={22} /> : <Mic size={22} />}
                </button>
              )}
              <button
                type="button"
                aria-label={phase === 'in-call' ? 'Hang up' : 'Cancel the call'}
                onClick={onHangup}
                className={`${round} bg-gradient-to-b from-[#ff5e57] to-[#e03131] text-white shadow-[0_12px_28px_-6px_rgba(224,49,49,0.52)]`}
              >
                <PhoneOff size={24} />
              </button>
              {(phase === 'in-call' || phase === 'connecting') && onSpeaker && (
                <button
                  type="button"
                  aria-label={speaker ? 'Switch to earpiece' : 'Switch to speaker'}
                  aria-pressed={!!speaker}
                  onClick={onSpeaker}
                  className={`${round} ${speaker ? 'bg-ink text-white' : 'bg-[#eef0f5] text-ink hover:bg-[#e4e7ee]'}`}
                >
                  {speaker ? <Volume2 size={22} /> : <Volume1 size={22} />}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Screen>
  )
}
