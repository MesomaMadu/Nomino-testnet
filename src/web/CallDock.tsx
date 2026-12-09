import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, ChevronUp, Mic, MicOff, Phone, PhoneOff } from 'lucide-react'
import type { CallDescription } from '@/lib/call-view'
import { Avatar } from '@/ui/kit'

/**
 * The live call on the web: a luminous Nomino-themed panel docked bottom-right
 * that stays on screen while you keep using the dashboard. Incoming calls ring
 * here too, and active/outgoing calls can fold down to a slim bar.
 */

export interface CallDockProps {
  call: CallDescription | null
  onMute: () => void
  onHangup: () => void
  onAccept: () => void
  onDecline: () => void
  footer?: ReactNode
}

const SILK: [number, number, number, number] = [0.16, 1, 0.3, 1]

const DOCK_GRADIENT =
  'linear-gradient(155deg, #3b82f6 0%, #2563eb 42%, #193c9c 78%, #141923 100%)'

const FOLDED_GRADIENT =
  'linear-gradient(135deg, #2563eb 0%, #193c9c 55%, #141923 100%)'

export function CallDock({ call, onMute, onHangup, onAccept, onDecline, footer }: CallDockProps) {
  const [folded, setFolded] = useState(false)
  const ringing = call?.phase === 'incoming'
  const showFolded = folded && call && !ringing

  const dot = {
    good: 'bg-[#3fd6a6] shadow-[0_0_10px_rgba(63,214,166,0.9)]',
    bad: 'bg-[#fb7185] shadow-[0_0_10px_rgba(251,113,133,0.9)]',
    neutral: 'bg-white/60',
  }

  const phaseDot =
    call?.phase === 'in-call'
      ? 'bg-[#3fd6a6] shadow-[0_0_10px_rgba(63,214,166,0.95)]'
      : call?.phase === 'incoming'
        ? 'bg-[#3fd6a6] shadow-[0_0_10px_rgba(63,214,166,0.95)]'
        : 'bg-white/90 shadow-[0_0_8px_rgba(255,255,255,0.75)]'

  const helperStep =
    call?.step ??
    (call?.phase === 'incoming'
      ? 'Nomino voice · Ready to connect'
      : call?.phase === 'connecting'
        ? 'Securing encrypted audio…'
        : call?.phase === 'preparing'
          ? 'Preparing Arc escrow…'
          : 'Waiting for answer…')

  const meterCols =
    call && call.meters.length >= 3
      ? 'grid-cols-3'
      : call && call.meters.length === 2
        ? 'grid-cols-2'
        : 'grid-cols-1'

  return (
    <AnimatePresence>
      {call && (
        <motion.aside
          key="dock"
          aria-label="Call"
          className="fixed bottom-6 right-5 z-40 w-[calc(100vw-2.5rem)] max-w-[384px]"
          initial={{ opacity: 0, y: 28, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ duration: 0.52, ease: SILK }}
        >
          <motion.div
            layout
            transition={{ duration: 0.42, ease: SILK }}
            style={{ background: showFolded ? FOLDED_GRADIENT : DOCK_GRADIENT }}
            className="relative overflow-hidden rounded-[26px] text-white ring-1 ring-white/20 shadow-[0_32px_72px_-18px_rgba(37,99,235,0.48),0_18px_36px_-16px_rgba(20,25,35,0.45),inset_0_1px_0_rgba(255,255,255,0.28)]"
          >
            {/* Living Nomino ambient light orbs */}
            <motion.span
              aria-hidden="true"
              className="pointer-events-none absolute -right-14 -top-16 h-48 w-48 rounded-full bg-[#3fd6a6]/30 blur-3xl"
              animate={{ scale: [1, 1.16, 1], opacity: [0.35, 0.58, 0.35] }}
              transition={{ duration: 6.4, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-full bg-[#93c5fd]/25 blur-3xl"
              animate={{ scale: [1, 1.12, 1], opacity: [0.22, 0.42, 0.22] }}
              transition={{ duration: 7.2, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
            />

            {showFolded ? (
              <motion.div layout className="relative flex items-center gap-3 p-3.5 pr-4">
                <div className="relative shrink-0">
                  <div className="rounded-full ring-2 ring-white/30">
                    <Avatar name={call.peer || '?'} src={call.peerAvatarUrl} size={40} />
                  </div>
                  <motion.span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-[#193c9c] ${phaseDot}`}
                    animate={{ scale: [1, 1.22, 1] }}
                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold tracking-[-0.01em] text-white">
                    {call.peer}
                  </div>
                  <div className="text-[12px] font-medium tabular-nums text-white/75">
                    {call.showClock ? call.clock : call.phaseLabel}
                  </div>
                </div>
                <motion.button
                  type="button"
                  aria-label="Expand call"
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setFolded(false)}
                  className="grid h-9 w-9 place-items-center rounded-full bg-white/15 ring-1 ring-white/20 transition-colors hover:bg-white/25"
                >
                  <ChevronUp size={18} />
                </motion.button>
                <motion.button
                  type="button"
                  aria-label="Hang up"
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.92 }}
                  onClick={onHangup}
                  className="grid h-9 w-9 place-items-center rounded-full bg-[#ef4444] shadow-[0_8px_20px_-4px_rgba(239,68,68,0.65)] transition-colors hover:bg-[#dc2626]"
                >
                  <PhoneOff size={16} />
                </motion.button>
              </motion.div>
            ) : (
              <motion.div layout className="relative p-5">
                {/* Top bar: frosted status pill + fold button */}
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-[12px] font-semibold tracking-[-0.01em] text-white ring-1 ring-white/20 backdrop-blur-md">
                    <motion.span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${phaseDot}`}
                      animate={{ opacity: [1, 0.4, 1], scale: [1, 1.18, 1] }}
                      transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                    />
                    {call.phaseLabel}
                  </span>

                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-[#3fd6a6]/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#b7f7e0] ring-1 ring-[#3fd6a6]/30">
                      Arc Voice
                    </span>
                    {!ringing && call.phase !== 'preparing' && (
                      <motion.button
                        type="button"
                        aria-label="Fold call"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.92 }}
                        onClick={() => setFolded(true)}
                        className="grid h-8 w-8 place-items-center rounded-full bg-white/15 ring-1 ring-white/20 transition-colors hover:bg-white/25"
                      >
                        <ChevronDown size={17} />
                      </motion.button>
                    )}
                  </div>
                </div>

                {/* Peer hero with breathing acoustic rings */}
                <div className="mt-5 flex items-center gap-4">
                  <div className="relative grid shrink-0 place-items-center">
                    {call.phase !== 'in-call' ? (
                      <>
                        {[0, 0.9].map((d) => (
                          <motion.span
                            key={d}
                            aria-hidden="true"
                            className="pointer-events-none absolute h-[64px] w-[64px] rounded-full border border-[#3fd6a6]/60 bg-[#3fd6a6]/20"
                            animate={{ scale: [1, 1.72], opacity: [0.65, 0] }}
                            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeOut', delay: d }}
                          />
                        ))}
                      </>
                    ) : (
                      <motion.span
                        aria-hidden="true"
                        className="pointer-events-none absolute h-[72px] w-[72px] rounded-full bg-[#3fd6a6]/25 blur-sm"
                        animate={{ scale: [1, 1.12, 1], opacity: [0.45, 0.78, 0.45] }}
                        transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                      />
                    )}
                    <div className="relative rounded-full ring-2 ring-white/35 shadow-[0_12px_28px_-8px_rgba(10,18,45,0.45)]">
                      <Avatar name={call.peer || '?'} src={call.peerAvatarUrl} size={62} />
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[20px] font-bold tracking-[-0.02em] text-white">
                      {call.peer}
                    </div>
                    {call.showClock ? (
                      <div className="mt-1 text-[32px] font-bold leading-none tracking-[-0.03em] tabular-nums text-white">
                        {call.clock}
                      </div>
                    ) : (
                      <div className="mt-1.5 flex items-center gap-2 text-[13px] font-medium text-white/80">
                        <span className="inline-flex items-end gap-[2.5px]" aria-hidden="true">
                          {[0, 0.18, 0.36].map((d, idx) => (
                            <motion.span
                              key={idx}
                              className="w-[2.5px] rounded-full bg-[#3fd6a6]"
                              animate={{ height: [5, 13, 6] }}
                              transition={{
                                duration: 1.35,
                                repeat: Infinity,
                                ease: 'easeInOut',
                                delay: d,
                              }}
                            />
                          ))}
                        </span>
                        <span className="truncate">{helperStep}</span>
                      </div>
                    )}
                  </div>
                </div>

                {call.connection && (
                  <p className="mt-3.5 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white/85 ring-1 ring-white/15">
                    <motion.span
                      className={`h-2 w-2 rounded-full ${dot[call.connection.tone]}`}
                      animate={call.connection.tone === 'good' ? { opacity: [1, 0.45, 1] } : undefined}
                      transition={{ duration: 2.2, repeat: Infinity }}
                    />
                    {call.connection.label}
                  </p>
                )}

                {/* Symmetrical frosted metric cards */}
                {call.meters.length > 0 && (
                  <div className={`mt-4 grid gap-2.5 ${meterCols}`}>
                    {call.meters.map((m, i) => (
                      <motion.div
                        key={m.label}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.08 + i * 0.06, duration: 0.42, ease: SILK }}
                        className={`rounded-2xl bg-white/[0.12] px-3.5 py-2.5 ring-1 ring-white/20 backdrop-blur-md ${
                          call.meters.length === 1
                            ? 'flex items-center justify-between text-left'
                            : 'text-left'
                        }`}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/70">
                          {m.label}
                        </div>
                        <div
                          className={`text-[14px] font-bold tracking-[-0.01em] tabular-nums text-white ${
                            call.meters.length === 1 ? '' : 'mt-1'
                          }`}
                        >
                          {m.value}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}

                {call.status && (
                  <p
                    role="status"
                    className={`mt-3 rounded-2xl px-3.5 py-2.5 text-[12px] leading-snug ${
                      call.status.alert
                        ? 'bg-[#fef3c7] font-semibold text-[#78350f]'
                        : 'bg-white/[0.12] text-white/85 ring-1 ring-white/15'
                    }`}
                  >
                    {call.status.text}
                  </p>
                )}
                {call.notice && (
                  <p
                    role="status"
                    className="mt-3 rounded-2xl bg-white/[0.12] px-3.5 py-2.5 text-[12px] leading-snug text-white/85 ring-1 ring-white/15"
                  >
                    {call.notice}
                  </p>
                )}
                {footer}

                {/* Balanced tactile action controls */}
                <div className="mt-5 flex items-center gap-2.5 border-t border-white/15 pt-4">
                  {ringing ? (
                    <>
                      <motion.button
                        type="button"
                        aria-label="Decline"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={onDecline}
                        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#ef4444] px-4 text-[14px] font-semibold text-white shadow-[0_12px_24px_-8px_rgba(239,68,68,0.7)] transition-colors hover:bg-[#dc2626]"
                      >
                        <PhoneOff size={18} />
                        Decline
                      </motion.button>
                      <motion.button
                        type="button"
                        aria-label="Answer"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={onAccept}
                        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#3fd6a6] px-4 text-[14px] font-semibold text-[#0b2a1e] shadow-[0_12px_24px_-8px_rgba(63,214,166,0.7)] transition-colors hover:bg-[#5ce0b5]"
                      >
                        <motion.span
                          animate={{ scale: [1, 1.12, 1] }}
                          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                        >
                          <Phone size={18} />
                        </motion.span>
                        Answer
                      </motion.button>
                    </>
                  ) : (
                    <>
                      {(call.phase === 'in-call' || call.phase === 'connecting') && (
                        <motion.button
                          type="button"
                          aria-label={call.muted ? 'Unmute' : 'Mute'}
                          aria-pressed={call.muted}
                          whileHover={{ scale: 1.02 }}
                          whileTap={{ scale: 0.96 }}
                          onClick={onMute}
                          className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors ${
                            call.muted
                              ? 'bg-white text-ink shadow-sm'
                              : 'bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25'
                          }`}
                        >
                          {call.muted ? <MicOff size={18} /> : <Mic size={18} />}
                          {call.muted ? 'Unmute' : 'Mute'}
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        aria-label={call.phase === 'in-call' ? 'Hang up' : 'Cancel the call'}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={onHangup}
                        className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#ef4444] px-4 text-[14px] font-semibold text-white shadow-[0_12px_24px_-8px_rgba(239,68,68,0.7)] transition-colors hover:bg-[#dc2626]"
                      >
                        <PhoneOff size={18} />
                        {call.phase === 'in-call' ? 'End call' : 'Cancel call'}
                      </motion.button>
                    </>
                  )}
                </div>
              </motion.div>
            )}
          </motion.div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
