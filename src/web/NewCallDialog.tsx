import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Lock, Phone, ShieldCheck, X } from 'lucide-react'
import type { CallForm } from '@/hooks/useCallForm'
import { Avatar } from '@/ui/kit'
import { EASE } from '@/ui/motion'

/** The web version's "new call" dialog: who and how much on the left, how billing works and the rate on the right. */

export function NewCallDialog({ open, form: f, onClose, footer }: { open: boolean; form: CallForm; onClose: () => void; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const steps: [string, string][] = [
    ['Lock your budget in escrow', f.budget ? `${f.budget} USDC` : 'your budget'],
    [`${f.target ? `${f.target.name}’s` : 'Their'} phone rings`, `${f.ringSeconds} s max`],
    [`You talk, signed every ${f.blockSeconds} s`, 'billed live'],
    [`${f.target ? f.target.name : 'They'} ${f.target ? 'is' : 'are'} paid, the rest comes back`, 'automatic'],
  ]
  const input =
    'h-12 w-full rounded-2xl border-[1.5px] border-line bg-white px-4 text-[15px] outline-none transition focus:border-[#3b82f6] focus:shadow-[0_0_0_3px_rgba(59,130,246,0.2)]'

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-[#0e1626]/45 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="New call"
            className="relative grid w-full max-w-[880px] overflow-hidden rounded-[28px] bg-white shadow-[0_50px_120px_-30px_rgba(10,20,50,0.6)] md:grid-cols-[1.05fr_1fr]"
            initial={{ opacity: 0, y: 40, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          >
            <div className="flex flex-col p-7">
              <div className="flex items-center justify-between">
                <h2 className="text-[26px] font-bold tracking-[-0.03em]">New call</h2>
                <button type="button" aria-label="Close dialog" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full bg-canvas transition hover:bg-chip">
                  <X size={20} />
                </button>
              </div>

              <label htmlFor="web-handle" className="mb-2 mt-6 block text-[13px] font-medium text-body">
                Who do you want to call
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute">@</span>
                <input
                  id="web-handle"
                  autoFocus
                  className={`${input} pl-9`}
                  placeholder="username"
                  value={f.handle}
                  onChange={(e) => f.setHandle(e.target.value.trim().toLowerCase())}
                  spellCheck={false}
                  autoCapitalize="none"
                  autoComplete="off"
                />
              </div>
              <AnimatePresence initial={false}>
                {f.target && (
                  <motion.div
                    key={f.target.name}
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25, ease: EASE }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3.5 flex items-center justify-between rounded-2xl bg-canvas px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={f.target.name} size={42} />
                        <div>
                          <div className="text-[15px] font-semibold">{f.target.name}</div>
                          <div className={`text-[13px] ${f.target.available ? 'text-brand' : 'text-bad'}`}>{f.target.sub}</div>
                        </div>
                      </div>
                      <div className="text-right text-[12px] text-mute">
                        <span className="text-[15px] font-semibold tabular-nums text-ink">{f.target.perMinute}</span>
                        <br />
                        USDC / min
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <label htmlFor="web-budget" className="mb-2 mt-5 block text-[13px] font-medium text-body">
                Budget to lock (USDC)
              </label>
              <input id="web-budget" className={`${input} tabular-nums`} inputMode="decimal" placeholder="10.00" value={f.budget} onChange={(e) => f.setBudget(e.target.value)} />
              <div className="mt-2.5 flex gap-2">
                {f.chips.map((c) => (
                  <motion.button
                    key={c}
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    onClick={() => f.setBudget(c)}
                    className={`h-9 rounded-full px-4 text-[13px] font-semibold transition-colors ${f.budget === c ? 'bg-ink text-white' : 'bg-chip text-ink hover:bg-line'}`}
                  >
                    {c}
                  </motion.button>
                ))}
              </div>
              {f.budgetError && (
                <p role="alert" className="mt-2 text-[13px] text-bad">
                  {f.budgetError}
                </p>
              )}

              <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl bg-canvas px-4 py-3.5">
                <div>
                  <div className="flex items-center gap-1.5 text-[14px] font-semibold">
                    <ShieldCheck size={16} className="text-good" /> Private audio
                  </div>
                  <div className="text-[12px] text-mute">Route audio through a relay to hide your IP address.</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={f.relayOnly}
                  aria-label="Private audio"
                  onClick={() => f.setRelayOnly(!f.relayOnly)}
                  className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${f.relayOnly ? 'bg-ink' : 'bg-[#cfd5e2]'}`}
                >
                  <motion.span
                    className="absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow"
                    animate={{ x: f.relayOnly ? 24 : 0 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  />
                </button>
              </div>

              {!f.ack && (
                <label className="mt-4 flex items-start gap-2.5 text-[13px]">
                  <input type="checkbox" className="mt-0.5 h-4 w-4" checked={false} onChange={(e) => f.setAck(e.target.checked)} />
                  <span>I understand a call that ends mid-block pays for the full block with {f.target ? f.target.name : 'the other person'}.</span>
                </label>
              )}
              {!f.secure && (
                <p className="mt-3 rounded-2xl bg-canvas p-3 text-[13px]">Microphone access needs a secure page (HTTPS). Open this site over HTTPS to make or answer calls.</p>
              )}
              {!f.escrowReady && <p className="mt-3 rounded-2xl bg-canvas p-3 text-[13px]">The escrow contract is not deployed yet, so calls are switched off.</p>}
              {footer}

              <motion.button
                type="button"
                disabled={!f.canStart}
                onClick={f.start}
                whileHover={f.canStart ? { scale: 1.015 } : undefined}
                whileTap={f.canStart ? { scale: 0.98 } : undefined}
                className="mt-6 flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-ink text-[16px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Phone size={18} /> {f.budget ? `Lock ${f.budget} USDC & call` : 'Lock budget & call'}
              </motion.button>
            </div>

            <div
              className="relative hidden flex-col justify-between overflow-hidden p-7 md:flex"
              style={{ background: 'linear-gradient(165deg,#d6f6e6 0%,#d4e4ff 60%,#c9dcff 100%)' }}
            >
              <motion.span
                aria-hidden="true"
                className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/40 blur-2xl"
                animate={{ scale: [1, 1.15, 1] }}
                transition={{ duration: 7, repeat: Infinity }}
              />
              <div className="relative">
                <h3 className="text-[15px] font-bold">How billing works</h3>
                <ol className="mt-4">
                  {steps.map(([text, right], i) => (
                    <motion.li
                      key={i}
                      initial={{ opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.15 + i * 0.08, duration: 0.4, ease: EASE }}
                      className="flex gap-3.5"
                    >
                      <div className="flex flex-col items-center">
                        <span className={`h-4 w-4 rounded-full border-[3px] bg-white ${['border-[#3b82f6]', 'border-[#9ec1ff]', 'border-[#c4d3ee]', 'border-[#c4d3ee]'][i]}`} />
                        {i < steps.length - 1 && <span className="h-[34px] w-0.5 bg-white/70" />}
                      </div>
                      <div className="-mt-0.5 flex flex-1 justify-between gap-3 text-[14px]">
                        <span>{text}</span>
                        <span className="shrink-0 font-semibold">{right}</span>
                      </div>
                    </motion.li>
                  ))}
                </ol>
              </div>
              <motion.div layout className="relative rounded-[22px] bg-white/70 p-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur">
                <div className="flex items-center justify-center gap-1.5 text-[13px] text-body">
                  <Lock size={14} /> Rate
                </div>
                <div className="mt-1 text-[38px] font-bold leading-none tracking-[-0.03em] tabular-nums">{f.target ? f.target.rate : '0.0000'}</div>
                <div className="mt-1 text-[13px] font-medium text-body">USDC per second</div>
                <AnimatePresence>
                  {f.lasts && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <span className="mt-3 inline-block rounded-full bg-white px-3 py-1 text-[13px] font-medium">
                        {f.budget} USDC lasts about {f.lasts}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
              <p className="relative mt-5 text-[12px] leading-relaxed text-body">
                Billed in blocks of {f.blockSeconds} seconds, paid in advance. A call that ends mid-block pays for the full block. The part of your budget you don’t use comes back
                to you.
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
