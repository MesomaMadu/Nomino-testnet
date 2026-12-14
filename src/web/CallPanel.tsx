import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUpRight,
  Check,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  ShieldAlert,
  UserRoundX,
} from 'lucide-react'
import { CALL } from '@shared/config/call'
import { Avatar } from '@/ui/kit'
import type { WebCall, WorkspaceProps } from './workspace-types'
import { amount, duration, labelTarget, minuteRate, reasonLabel, safeTxUrl } from './workspace-format'

export type Run = (action?: () => void | Promise<void>, success?: string) => Promise<void>

const SILK: [number, number, number, number] = [0.16, 1, 0.3, 1]

function statusTone(reason?: string): { pill: string; dot: string } {
  switch (reason) {
    case 'completed':
      return {
        pill: 'bg-[#3fd6a6]/15 text-[#7ef2ca] ring-1 ring-[#3fd6a6]/30',
        dot: 'bg-[#3fd6a6]',
      }
    case 'declined':
    case 'failed_funds':
    case 'failed_lock':
    case 'missed_vouchers':
      return {
        pill: 'bg-[#ef4444]/15 text-[#fca5a5] ring-1 ring-[#ef4444]/30',
        dot: 'bg-[#ef4444]',
      }
    default:
      return {
        pill: 'bg-white/10 text-white/85 ring-1 ring-white/15',
        dot: 'bg-[#38bdf8]',
      }
  }
}

export function CallPanel({ call, actions, run }: { call: WebCall; actions: WorkspaceProps; run: Run }) {
  const incoming = call.direction === 'incoming'
  const inviting = call.phase === 'calling' || call.phase === 'ringing'
  const acknowledged = useRef<string | null>(null)
  const [reporting, setReporting] = useState(false)
  const [note, setNote] = useState('')
  const [confirmBlock, setConfirmBlock] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [shownAt] = useState(Date.now)
  const { onDelivered } = actions

  useEffect(() => {
    if (!incoming || call.phase !== 'calling' || !onDelivered) return
    function acknowledge() {
      if (document.visibilityState !== 'visible' || acknowledged.current === call.id) return
      acknowledged.current = call.id
      void run(() => onDelivered!(call.id))
    }
    // A background tab has not yet shown its incoming-call view to the user.
    acknowledge()
    document.addEventListener('visibilitychange', acknowledge)
    return () => document.removeEventListener('visibilitychange', acknowledge)
  }, [incoming, call.phase, call.id, onDelivered, run])

  useEffect(() => {
    if (!inviting) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [inviting])

  if (call.phase === 'ended') {
    const txUrl = safeTxUrl(call.txUrl)
    const peerLabel = labelTarget(call.peer)
    const outcome = reasonLabel(call.reason)
    const tone = statusTone(call.reason)

    const metrics: Array<{ label: string; value: string; accent?: string }> = [
      { label: 'Talk time', value: duration(call.seconds) },
    ]
    if (call.amount != null) {
      metrics.push({ label: 'Total', value: amount(call.amount) })
    }
    if (call.refund != null) {
      metrics.push({ label: 'Refund', value: amount(call.refund), accent: 'text-good' })
    }

    const metricCols =
      metrics.length >= 3 ? 'grid-cols-3' : metrics.length === 2 ? 'grid-cols-2' : 'grid-cols-1'

    return (
      <motion.section
        aria-label="Call summary"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 14 }}
        transition={{ duration: 0.42, ease: SILK }}
        className="relative overflow-hidden rounded-[24px] border border-white/[0.12] bg-[#141923] text-white shadow-[0_24px_56px_-16px_rgba(20,25,35,0.68)]"
      >
        <div className="relative overflow-hidden">
          {/* Calm Nomino-tinted header band */}
          <div className="relative overflow-hidden border-b border-white/[0.08] px-5 pb-4 pt-4">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full blur-3xl"
              style={{
                background:
                  'radial-gradient(circle, rgba(37,99,235,0.28) 0%, rgba(63,214,166,0.16) 58%, transparent 76%)',
              }}
            />

            <div className="relative flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-white/65">
                Call summary
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${tone.pill}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                {outcome}
              </span>
            </div>

            <div className="relative mt-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="shrink-0 rounded-full ring-1 ring-white/20">
                  <Avatar name={peerLabel || '?'} src={call.peerAvatarUrl} size={44} />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-[17px] font-semibold leading-tight tracking-[-0.015em] text-white">
                    {call.peerDisplayName || peerLabel}
                  </h2>
                  <p className="mono mt-0.5 truncate text-[12px] font-normal text-white/60">
                    {peerLabel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void run(actions.onDismiss)}
                disabled={!actions.onDismiss}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.1] px-4 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-white/[0.18] active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Check size={14} strokeWidth={2} />
                Done
              </button>
            </div>
          </div>

          {/* Structured body */}
          <div className="space-y-3 p-5">
            {/* Symmetrical metric tiles (sentence case, quiet borders) */}
            <dl className={`grid gap-2.5 ${metricCols}`}>
              {metrics.map((m) => (
                <div
                  key={m.label}
                  className="rounded-[14px] border border-white/[0.08] bg-white/[0.04] px-3.5 py-3"
                >
                  <dt className="text-[11px] font-normal text-white/55">
                    {m.label}
                  </dt>
                  <dd
                    className={`mt-1 text-[14px] font-semibold tabular-nums ${
                      m.accent ? 'text-[#3fd6a6]' : 'text-white'
                    }`}
                  >
                    {m.value}
                  </dd>
                </div>
              ))}
            </dl>

            {txUrl && (
              <a
                href={txUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-[14px] border border-white/[0.1] bg-white/[0.06] px-4 py-2.5 text-[13px] font-medium text-[#93c5fd] transition-colors duration-150 hover:bg-white/[0.1]"
              >
                <span>View settlement</span>
                <ArrowUpRight size={15} />
              </a>
            )}

            {/* Call again primary CTA */}
            {actions.onCall && call.peer && (
              <button
                type="button"
                onClick={() => {
                  void run(async () => {
                    actions.onDismiss?.()
                    await actions.onCall?.(call.peer)
                  })
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#3fd6a6] text-[13.5px] font-semibold text-[#141923] transition-colors duration-150 hover:bg-[#5ce0b5] active:scale-[0.98]"
              >
                <Phone size={15} strokeWidth={2} />
                Call again
              </button>
            )}

            {/* Safety actions bar */}
            {(actions.onReport || actions.onBlock) && (
              <div
                className={`grid gap-2.5 pt-0.5 ${
                  actions.onReport && actions.onBlock ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {actions.onReport && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      setConfirmBlock(false)
                      setReporting((v) => !v)
                    }}
                    aria-expanded={reporting}
                    className={`flex h-10 items-center justify-center gap-2 rounded-xl border text-[13px] font-semibold transition-colors ${
                      reporting
                        ? 'border-[#38bdf8]/45 bg-[#38bdf8]/15 text-[#7dd3fc]'
                        : 'border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/[0.12]'
                    }`}
                  >
                    <ShieldAlert size={15} />
                    Report
                  </motion.button>
                )}
                {actions.onBlock && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      setReporting(false)
                      setConfirmBlock((v) => !v)
                    }}
                    aria-expanded={confirmBlock}
                    className={`flex h-10 items-center justify-center gap-2 rounded-xl border text-[13px] font-semibold transition-colors ${
                      confirmBlock
                        ? 'border-[#ef4444]/50 bg-[#ef4444]/20 text-[#fca5a5]'
                        : 'border-[#ef4444]/25 bg-[#ef4444]/10 text-[#fca5a5] hover:bg-[#ef4444]/20'
                    }`}
                  >
                    <UserRoundX size={15} />
                    Block
                  </motion.button>
                )}
              </div>
            )}

            {/* Animated Report / Block inline drawer */}
            <AnimatePresence initial={false} mode="wait">
              {reporting && (
                <motion.form
                  key="report-form"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.32, ease: SILK }}
                  className="overflow-hidden"
                  onSubmit={(e) => {
                    e.preventDefault()
                    void run(async () => {
                      await actions.onReport?.(call.id, note.trim())
                      setReporting(false)
                      setNote('')
                    }, 'Report received.')
                  }}
                >
                  <div className="rounded-[18px] border border-white/15 bg-white/[0.06] p-3.5">
                    <label htmlFor="ws-report" className="block text-[12px] font-semibold text-white">
                      What happened?
                    </label>
                    <textarea
                      id="ws-report"
                      rows={3}
                      required
                      maxLength={CALL.REPORT_MAX}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Share a quick note about this call…"
                      className="mt-2 w-full resize-none rounded-xl border border-white/15 bg-[#0a1020] px-3 py-2 text-[13px] text-white outline-none placeholder:text-white/40 focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/25"
                    />
                    <div className="mt-2.5 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setReporting(false)}
                        className="h-9 rounded-full bg-white/10 px-3.5 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/20"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!note.trim()}
                        className="h-9 rounded-full bg-white px-4 text-[12px] font-semibold text-[#060a14] transition-colors hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        Send report
                      </button>
                    </div>
                  </div>
                </motion.form>
              )}

              {confirmBlock && (
                <motion.div
                  key="block-confirm"
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.32, ease: SILK }}
                  className="overflow-hidden"
                >
                  <div className="rounded-[18px] border border-[#ef4444]/30 bg-[#ef4444]/12 p-3.5">
                    <p className="text-[13px] font-semibold text-white">
                      Block future calls from this person?
                    </p>
                    <p className="mt-0.5 text-[12px] text-white/70">
                      {peerLabel} won’t be able to ring you again until unblocked.
                    </p>
                    <div className="mt-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmBlock(false)}
                        className="h-9 rounded-full bg-white/10 px-3.5 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/20"
                      >
                        Cancel
                      </button>
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() =>
                          void run(async () => {
                            await actions.onBlock?.(call.id)
                            setConfirmBlock(false)
                          }, 'Block saved.')
                        }
                        className="h-9 rounded-full bg-[#ef4444] px-4 text-[12px] font-semibold text-white shadow-sm transition-colors hover:bg-[#dc2626]"
                      >
                        Confirm block
                      </motion.button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.section>
    )
  }

  const title =
    inviting && incoming
      ? 'Incoming call'
      : (
          {
            calling: 'Calling…',
            ringing: 'Ringing…',
            connecting: 'Connecting securely…',
            active: 'Call in progress',
          } as const
        )[call.phase]

  return (
    <section
      aria-label="Current call"
      style={{
        background: 'linear-gradient(155deg, #3b82f6 0%, #2563eb 45%, #193c9c 82%, #141923 100%)',
      }}
      className="overflow-hidden rounded-[24px] p-5 text-white shadow-[0_24px_56px_-18px_rgba(37,99,235,0.45)] ring-1 ring-white/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15 ring-1 ring-white/25">
            <PhoneIncoming size={20} />
          </span>
          <div className="min-w-0">
            <h2 aria-live="polite" className="text-[16px] font-bold tracking-[-0.01em] text-white">
              {title}
            </h2>
            <p className="truncate text-[13px] text-white/75">{labelTarget(call.peer)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {inviting && incoming ? (
            <>
              <button
                type="button"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#3fd6a6] px-4 text-[13px] font-semibold text-[#0b2a1e] transition-colors hover:bg-[#5ce0b5] disabled:opacity-45"
                disabled={!actions.onAccept}
                onClick={() => void run(actions.onAccept)}
              >
                <Phone size={15} />
                Accept
              </button>
              <button
                type="button"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#ef4444] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#dc2626] disabled:opacity-45"
                disabled={!actions.onDecline}
                onClick={() => void run(actions.onDecline)}
              >
                Decline
              </button>
            </>
          ) : (
            <>
              {call.phase === 'active' && actions.onMute && (
                <button
                  type="button"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-[13px] font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/25"
                  onClick={() => void run(actions.onMute)}
                  aria-pressed={Boolean(call.muted)}
                >
                  {call.muted ? <MicOff size={15} /> : <Mic size={15} />}
                  {call.muted ? 'Unmute' : 'Mute'}
                </button>
              )}
              <button
                type="button"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#ef4444] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#dc2626] disabled:opacity-45"
                disabled={!actions.onEnd}
                onClick={() => void run(actions.onEnd)}
              >
                <PhoneOff size={15} />
                {inviting ? 'Cancel' : 'End'}
              </button>
            </>
          )}
        </div>
      </div>

      {inviting && (
        <progress
          className="mt-4 h-1.5 w-full overflow-hidden rounded-full accent-[#3fd6a6]"
          aria-label="Ring window remaining"
          value={Math.max(0, CALL.RING_TIMEOUT_MS - (now - (call.createdAt ?? shownAt)))}
          max={CALL.RING_TIMEOUT_MS}
        />
      )}

      {call.phase === 'active' && (
        <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl bg-white/10 px-3.5 py-2.5 ring-1 ring-white/15">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.07em] text-white/70">
              Talk time
            </dt>
            <dd className="mt-1 text-[15px] font-bold tabular-nums text-white">
              {duration(call.seconds)}
            </dd>
          </div>
          <div className="rounded-2xl bg-white/10 px-3.5 py-2.5 ring-1 ring-white/15">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.07em] text-white/70">
              Running cost
            </dt>
            <dd className="mt-1 text-[15px] font-bold tabular-nums text-white">
              {call.amount == null ? 'Pending' : amount(call.amount)}
            </dd>
          </div>
          {call.balanceLeft != null && (
            <div className="rounded-2xl bg-white/10 px-3.5 py-2.5 ring-1 ring-white/15">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.07em] text-white/70">
                Balance left
              </dt>
              <dd className="mt-1 text-[15px] font-bold tabular-nums text-white">
                {amount(call.balanceLeft)}
              </dd>
            </div>
          )}
        </dl>
      )}

      {call.ratePerSecond != null && (
        <p className="mt-3 text-[12px] font-medium text-white/75">
          {BigInt(call.ratePerSecond) === 0n
            ? 'Free contact call'
            : (call.rateIsDefault ? 'Default rate · ' : '') + minuteRate(call.ratePerSecond)}
        </p>
      )}
    </section>
  )
}
