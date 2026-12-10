import { motion } from 'framer-motion'
import { ArrowDownToLine, Check, Copy, KeyRound, Lock, Plus, RotateCcw, Timer, TriangleAlert } from 'lucide-react'
import { EASE } from '@/ui/motion'
import { Count } from '@/web/parts/Count'
import { Tilt } from '@/web/parts/Tilt'

export interface WalletActivity {
  id: string
  title: string
  when: string
  amount: string
  tone: 'pay' | 'earn'
}

export interface WalletPageProps {
  addressShort: string
  copied: boolean
  onCopy: () => void
  balance: number | null
  network: string
  escrow: number
  inCall: boolean
  activity: WalletActivity[]
  onAddFunds: () => void
  onReceive: () => void
  onExport: () => void
  wrongChain: boolean
  switching: boolean
  onSwitch: () => void
}

const rise = (i: number) => ({ initial: { opacity: 0, y: 20 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: 0.05 + i * 0.08, ease: EASE } })

const PROTECTION = [
  { Icon: Lock, title: 'Free contact calls', body: 'A contact can call you for free once you save their Nomino ID or handle.' },
  { Icon: Timer, title: 'Arc Testnet', body: 'This wallet uses test USDC. Its balance comes directly from Arc Testnet.' },
  { Icon: RotateCcw, title: 'Paid calls', body: 'Paid calls are awaiting testnet verification. Free calls do not lock a budget.' },
]

export function WalletPage(p: WalletPageProps) {
  const action =
    'flex h-12 items-center justify-center gap-2 rounded-full bg-white/10 px-5 text-[14px] font-semibold text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-white/20'
  return (
    <div className="flex flex-col gap-6">
      {p.wrongChain && (
        <motion.div {...rise(0)} className="flex flex-wrap items-center gap-4 rounded-2xl bg-[#fff1f0] px-5 py-3.5 shadow-[inset_0_0_0_1px_#f7c9c4]">
          <TriangleAlert size={20} className="text-bad" />
          <span className="flex-1 text-[14px] font-medium">Your wallet is on a different network. Switch to {p.network} to make calls.</span>
          <button type="button" disabled={p.switching} onClick={p.onSwitch} className="h-10 rounded-full bg-ink px-5 text-[14px] font-semibold text-white disabled:opacity-50">
            {p.switching ? 'Switching...' : `Switch to ${p.network}`}
          </button>
        </motion.div>
      )}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <motion.div {...rise(1)}>
          <Tilt
            className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#1d2330] via-[#1e2c4d] to-[#1b4a7a] p-7 text-white shadow-[0_28px_60px_-34px_rgba(21,40,80,0.7),inset_0_1px_0_rgba(255,255,255,0.12)]"
            max={3}
          >
            <motion.span
              aria-hidden="true"
              className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#3fd6a6]/30 blur-3xl"
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.span
              aria-hidden="true"
              className="absolute -bottom-20 left-10 h-56 w-56 rounded-full bg-[#3b82f6]/40 blur-3xl"
              animate={{ scale: [1.1, 0.95, 1.1] }}
              transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
            />
            <div className="relative flex items-start justify-between gap-3">
              <div className="text-[14px] text-white/70">Available balance</div>
              <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold ring-1 ring-white/15">{p.network}</span>
            </div>
            <div className="relative mt-3 flex items-baseline gap-2.5">
              {p.balance === null ? <span aria-label="Balance unavailable" className="text-[52px] font-bold leading-none tracking-[-0.04em]">—</span> : <Count value={p.balance} className="text-[52px] font-bold leading-none tracking-[-0.04em]" />}
              <span className="text-xl font-medium text-white/70">USDC</span>
            </div>
            {p.addressShort && (
              <button
                type="button"
                aria-label="Copy address"
                onClick={p.onCopy}
                className="mono relative mt-5 inline-flex h-10 items-center gap-2.5 rounded-full bg-white/10 px-4 text-[13px] ring-1 ring-white/15 transition hover:bg-white/20"
              >
                {p.addressShort}
                <motion.span key={String(p.copied)} initial={{ scale: 0.5, rotate: -30 }} animate={{ scale: 1, rotate: 0 }}>
                  {p.copied ? <Check size={15} className="text-[#8fe3c6]" /> : <Copy size={15} />}
                </motion.span>
              </button>
            )}
            <div className="relative mt-7 flex flex-wrap gap-2.5">
              <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={p.onAddFunds} className={action}>
                <Plus size={17} /> Add funds
              </motion.button>
              <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={p.onReceive} className={action}>
                <ArrowDownToLine size={17} /> Receive
              </motion.button>
              <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={p.onExport} className={action}>
                <KeyRound size={17} /> Export key
              </motion.button>
            </div>
          </Tilt>
        </motion.div>

        <motion.div {...rise(2)} className="flex flex-col gap-4">
          <div className="rounded-[20px] border border-[#e4e7ee] bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[13px] font-medium text-mute">Locked in escrow</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <Count value={p.escrow} className="text-[30px] font-semibold tracking-[-0.03em] text-ink" />
                  <span className="text-[13px] font-semibold text-body">USDC</span>
                </div>
              </div>
              {p.inCall ? (
                <span className="flex items-center gap-2 rounded-full bg-goodSoft px-3 py-1.5 text-[12px] font-semibold text-good">
                  <motion.span className="h-2 w-2 rounded-full bg-good" animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1.4, repeat: Infinity }} />
                  In a live call
                </span>
              ) : (
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brandSoft text-brand">
                  <Lock size={22} />
                </span>
              )}
            </div>
          </div>
          <div className="rounded-[20px] border border-[#e4e7ee] bg-white p-5">
            <h3 className="text-[15px] font-semibold text-ink">How escrow protects you</h3>
            <ul className="mt-3 flex flex-col gap-3.5">
              {PROTECTION.map(({ Icon, title, body }, i) => (
                <motion.li
                  key={title}
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.25 + i * 0.08, duration: 0.4, ease: EASE }}
                  className="flex gap-3"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-canvas text-brand">
                    <Icon size={17} />
                  </span>
                  <span>
                    <span className="block text-[14px] font-semibold text-ink">{title}</span>
                    <span className="block text-[13px] leading-snug text-mute">{body}</span>
                  </span>
                </motion.li>
              ))}
            </ul>
          </div>
        </motion.div>
      </div>

      <motion.section {...rise(3)} aria-label="Activity" className="rounded-[20px] border border-[#e4e7ee] bg-white p-5">
        <h2 className="mb-3 text-[15px] font-semibold text-ink">Activity</h2>
        <div className="rounded-2xl bg-canvas px-4 py-1">
          {p.activity.length === 0 && <p className="py-6 text-center text-sm text-mute">Your payments will show up here.</p>}
          {p.activity.map((a, i) => (
            <motion.div
              key={a.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + Math.min(i, 8) * 0.04, duration: 0.35 }}
              className={`flex items-center justify-between gap-3 py-3.5 ${i < p.activity.length - 1 ? 'border-b border-hair' : ''}`}
            >
              <div className="min-w-0">
                <div className="truncate text-[14px] font-semibold">{a.title}</div>
                <div className="text-[12px] text-mute">{a.when}</div>
              </div>
              <b className={`shrink-0 tabular-nums ${a.tone === 'earn' ? 'text-good' : ''}`}>{a.amount} USDC</b>
            </motion.div>
          ))}
        </div>
      </motion.section>
    </div>
  )
}
