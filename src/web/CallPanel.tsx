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
        pill: 'bg-goodSoft text-good ring-1 ring-good/20',
        dot: 'bg-[#0f7a4d]',
      }
    case 'declined':
    case 'failed_funds':
    case 'failed_lock':
    case 'missed_vouchers':
      return {
        pill: 'bg-badSoft text-bad ring-1 ring-bad/20',
        dot: 'bg-[#b42318]',
      }
    default:
      return {
        pill: 'bg-white/90 text-ink ring-1 ring-ink/10',
        dot: 'bg-[#3b82f6]',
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
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.96 }}
        transition={{ duration: 0.5, ease: SILK }}
        className="overflow-hidden rounded-[26px] border border-ink/[0.08] bg-white shadow-[0_32px_72px_-20px_rgba(20,25,35,0.24),0_8px_20px_-8px_rgba(37,99,235,0.12)]"
      >
        {/* Top themed mint-to-blue header band */}
        <div
          className="relative overflow-hidden border-b border-ink/[0.06] px-5 pb-4 pt-4"
          style={{
            background: 'linear-gradient(155deg, #e3f9ee 0%, #eaf1ff 58%, #dce9ff 100%)',
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/55 blur-2xl"
          />

          <div className="relative flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-brand">
              Call summary
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone.pill}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
              {outcome}
            </span>
          </div>

          <div className="relative mt-3.5 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="shrink-0 rounded-full ring-2 ring-white shadow-sm">
                <Avatar name={peerLabel || '?'} size={46} />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[18px] font-bold leading-tight tracking-[-0.02em] text-ink">
                  {outcome}
                </h2>
                <p className="mt-0.5 truncate text-[13px] font-semibold text-brand">{peerLabel}</p>
              </div>
            </div>

            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => void run(actions.onDismiss)}
              disabled={!actions.onDismiss}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#2b3446] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check size={14} strokeWidth={2.5} />
              Done
            </motion.button>
          </div>
        </div>

        {/* Structured body */}
        <div className="space-y-3.5 p-5">
          {/* Symmetrical metric tiles */}
          <dl className={`grid gap-2.5 ${metricCols}`}>
            {metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-[18px] bg-canvas px-4 py-3 ring-1 ring-ink/[0.05]"
              >
                <dt className="text-[10px] font-semibold uppercase tracking-[0.07em] text-mute">
                  {m.label}
                </dt>
                <dd
                  className={`mt-1 text-[16px] font-bold tracking-[-0.02em] tabular-nums ${
                    m.accent ?? 'text-ink'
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
              className="flex items-center justify-between rounded-[16px] bg-brandSoft/80 px-4 py-2.5 text-[13px] font-semibold text-brand transition-colors hover:bg-brandSoft"
            >
              <span>View settlement</span>
              <ArrowUpRight size={15} />
            </a>
          )}

          {/* Call again primary CTA */}
          {actions.onCall && call.peer && (
            <motion.button
              type="button"
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                void run(async () => {
                  actions.onDismiss?.()
                  await actions.onCall?.(call.peer)
                })
              }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#2b3446]"
            >
              <Phone size={15} strokeWidth={2.1} />
              Call again
            </motion.button>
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
                      ? 'border-brand/35 bg-brandSoft text-brand'
                      : 'border-line/80 bg-white text-ink hover:bg-canvas'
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
                      ? 'border-bad/40 bg-badSoft text-bad'
                      : 'border-bad/20 bg-badSoft/55 text-bad hover:bg-badSoft'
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
                <div className="rounded-[18px] border border-hair bg-canvas p-3.5">
                  <label htmlFor="ws-report" className="block text-[12px] font-semibold text-ink">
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
                    className="mt-2 w-full resize-none rounded-xl border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none placeholder:text-mute/70 focus:border-brand focus:ring-2 focus:ring-brand/20"
                  />
                  <div className="mt-2.5 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setReporting(false)}
                      className="h-9 rounded-full bg-white px-3.5 text-[12px] font-semibold text-body ring-1 ring-line transition-colors hover:text-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!note.trim()}
                      className="h-9 rounded-full bg-ink px-4 text-[12px] font-semibold text-white transition-colors hover:bg-[#2b3446] disabled:cursor-not-allowed disabled:opacity-45"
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
                <div className="rounded-[18px] border border-bad/20 bg-badSoft/70 p-3.5">
                  <p className="text-[13px] font-semibold text-ink">
                    Block future calls from this person?
                  </p>
                  <p className="mt-0.5 text-[12px] text-body">
                    {peerLabel} won’t be able to ring you again until unblocked.
                  </p>
                  <div className="mt-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmBlock(false)}
                      className="h-9 rounded-full bg-white px-3.5 text-[12px] font-semibold text-body ring-1 ring-line transition-colors hover:text-ink"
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
                      className="h-9 rounded-full bg-bad px-4 text-[12px] font-semibold text-white shadow-sm transition-colors hover:bg-[#991b1b]"
                    >
                      Confirm block
                    </motion.button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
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
