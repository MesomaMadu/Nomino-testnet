import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Lock, Phone, ShieldCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { dialTarget, formatId } from '@shared/nomino-id'
import { api } from '@/lib/api'
import { ESCROW_ADDRESS } from '@/lib/escrow'
import { Avatar } from '@/ui/kit'
import { EASE } from '@/ui/motion'
import { CallDock } from './CallDock'
import { amount, duration, labelTarget, minuteRate } from './workspace-format'
import type { UserLookup, WebCall, WorkspaceProps } from './workspace-types'
import { CallPanel } from './CallPanel'

export async function perform(action?: () => unknown, success?: string) {
  try { await action?.(); if (success) toast.success(success) }
  catch (e) { toast.error(e instanceof Error ? e.message : 'Please try again.') }
}

const BUDGET_CHIPS = ['5', '10', '20'] as const

export function LiveCallDialog({ initial, onClose, actions }: { initial: string; onClose: () => void; actions: WorkspaceProps }) {
  const [value, setValue] = useState(initial)
  const [budget, setBudget] = useState('10')
  const [relayOnly, setRelayOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lookupRecord, setLookupRecord] = useState<{ target: string; data: UserLookup | null } | null>(null)

  const trimmed = value.trim()
  // Accept "@handle", plain "handle" (since the input displays a leading @), or a 12-character Nomino ID
  const target =
    dialTarget(trimmed) ??
    (/^[a-z0-9_]{3,20}$/i.test(trimmed) ? dialTarget(`@${trimmed}`) : null)
  const escrowConfigured = Boolean(ESCROW_ADDRESS)

  useEffect(() => {
    if (!target) return
    let cancelled = false
    const timer = setTimeout(() => {
      void api<UserLookup>(`/web/lookup/${encodeURIComponent(target)}`)
        .then((res) => {
          if (!cancelled) setLookupRecord({ target, data: res })
        })
        .catch(() => {
          if (!cancelled) setLookupRecord({ target, data: null })
        })
    }, 260)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [target])

  const lookup = target && lookupRecord?.target === target ? lookupRecord.data : null
  const lookupState: 'idle' | 'loading' | 'done' = !target
    ? 'idle'
    : lookupRecord?.target === target
      ? lookupRecord.data !== null
        ? 'done'
        : 'idle'
      : 'loading'

  const matchedContact = useMemo(() => {
    if (!target) return null
    const clean = trimmed.replace(/^@/, '').toLowerCase()
    return (
      actions.contacts?.find(
        (c) =>
          c.nominoId.toLowerCase() === target.toLowerCase() ||
          (c.handle && c.handle.toLowerCase() === clean),
      ) ?? null
    )
  }, [actions.contacts, target, trimmed])

  const notAvailable = lookupState === 'done' && lookup !== null && !lookup.exists
  const isSelf = lookupState === 'done' && Boolean(lookup?.isSelf)
  const peerAvatarUrl = lookup?.avatarUrl ?? matchedContact?.avatarUrl ?? null

  const displayPeer = lookup?.exists
    ? lookup.displayName || (lookup.handle ? `@${lookup.handle}` : formatId(lookup.nominoId ?? target ?? ''))
    : matchedContact
      ? matchedContact.handle
        ? `@${matchedContact.handle}`
        : matchedContact.displayName || formatId(matchedContact.nominoId)
      : target
        ? labelTarget(target)
        : ''

  const isFreeContact = Boolean(lookup?.isContact || matchedContact)
  const balanceUsdc = actions.balance != null ? Number(actions.balance) / 1e6 : null
  const needsUsdcFunding = Boolean(target && !notAvailable && !isSelf && !isFreeContact && balanceUsdc !== null && balanceUsdc <= 0)
  const ratePerSec = isFreeContact
    ? '0.0000'
    : lookup?.ratePerSecond
      ? (Number(lookup.ratePerSecond) / 1e6).toFixed(6)
      : '0.000001'
  const ratePerMin = isFreeContact
    ? '0.0000'
    : lookup?.ratePerSecond
      ? ((Number(lookup.ratePerSecond) * 60) / 1e6).toFixed(5)
      : '0.00006'
  const canDial = Boolean(target && !busy && !notAvailable && !isSelf && lookupState !== 'loading')

  function openFaucetToFund() {
    if (actions.account?.address && navigator.clipboard) {
      void navigator.clipboard.writeText(actions.account.address).catch(() => {})
      toast.success('Wallet address copied — paste it at Circle Faucet (Arc Testnet).')
    }
    window.open('https://faucet.circle.com', '_blank', 'noopener,noreferrer')
  }

  async function submit() {
    if (!target || !canDial) return
    if (needsUsdcFunding) {
      openFaucetToFund()
      return
    }
    setBusy(true)
    try {
      await actions.onCall?.(lookup?.nominoId ?? target)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Call could not start.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    function close(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  const steps: [string, string][] = [
    ['Lock your budget in escrow', isFreeContact ? 'Free contact' : budget ? `${budget} USDC` : 'your budget'],
    [`${displayPeer ? `${displayPeer}’s` : 'Their'} phone rings`, '30 s max'],
    ['You talk, signed every 3 s', isFreeContact ? 'free' : 'billed live'],
    [`${displayPeer || 'They'} ${displayPeer ? 'is' : 'are'} paid, the rest comes back`, 'automatic'],
  ]

  const input =
    'h-12 w-full rounded-2xl border-[1.5px] border-line bg-white px-4 text-[15px] text-ink outline-none transition focus:border-[#3b82f6] focus:shadow-[0_0_0_3px_rgba(59,130,246,0.18)]'

  return (
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <button type="button" aria-label="Close" className="absolute inset-0 cursor-default bg-[#0e1626]/45 backdrop-blur-sm" onClick={onClose} />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-labelledby="call-title"
        className="relative grid w-full max-w-[880px] overflow-hidden rounded-[28px] bg-white shadow-[0_50px_120px_-30px_rgba(10,20,50,0.55)] md:grid-cols-[1.06fr_1fr]"
        initial={{ opacity: 0, y: 36, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 280, damping: 28 }}
      >
        {/* Left Column: Crisp White Dial & Budget Form */}
        <form
          className="flex flex-col p-7"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="flex items-center justify-between">
            <h2 id="call-title" className="text-[26px] font-bold tracking-[-0.03em] text-ink">
              New call
            </h2>
            <button
              type="button"
              aria-label="Close dialog"
              onClick={onClose}
              className="grid h-10 w-10 place-items-center rounded-full bg-canvas text-ink transition hover:bg-chip"
            >
              <X size={20} />
            </button>
          </div>

          <label htmlFor="dial" className="mb-2 mt-6 block text-[13px] font-medium text-body">
            Who do you want to call
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-mute">@</span>
            <input
              autoFocus
              id="dial"
              className={`${input} pl-9`}
              placeholder="Search for ID or @"
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                setError('')
              }}
              spellCheck={false}
              autoCapitalize="none"
              autoComplete="off"
            />
          </div>

          {value && !target && (
            <p className="mt-2 text-[13px] text-mute">Enter a valid @handle or a 12-digit Nomino ID.</p>
          )}

          <AnimatePresence initial={false}>
            {target && (
              <motion.div
                key={target}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.24, ease: EASE }}
                className="overflow-hidden"
              >
                {lookupState === 'loading' ? (
                  <div className="mt-3.5 flex items-center gap-3 rounded-2xl bg-canvas px-4 py-3.5 text-[13px] font-medium text-mute">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand border-t-transparent" />
                    Checking Nomino directory…
                  </div>
                ) : notAvailable ? (
                  <div className="mt-3.5 rounded-2xl border border-[#f5c2c7] bg-badSoft px-4 py-3.5">
                    <div className="text-[14px] font-semibold text-bad">User not available</div>
                    <div className="mt-0.5 text-[12px] text-bad/85">
                      No Nomino account matches {labelTarget(target)}. Check the spelling and try again.
                    </div>
                  </div>
                ) : isSelf ? (
                  <div className="mt-3.5 rounded-2xl bg-canvas px-4 py-3.5 text-[13px] font-medium text-mute">
                    That is your own Nomino account.
                  </div>
                ) : (
                  <div className="mt-3.5 flex items-center justify-between rounded-2xl bg-canvas px-4 py-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative">
                        <Avatar name={displayPeer} src={peerAvatarUrl} size={42} />
                        {lookup?.online && (
                          <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-canvas bg-[#10b981]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-semibold text-ink">{displayPeer}</div>
                        <div className="text-[13px] font-medium text-brand">
                          {lookup?.online ? 'Online now' : 'Offline'} ·{' '}
                          {isFreeContact ? 'Saved contact' : 'Per-second USDC'}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-[12px] text-mute">
                      <span className="text-[15px] font-semibold tabular-nums text-ink">{ratePerMin}</span>
                      <br />
                      USDC / min
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <label htmlFor="live-budget" className="mb-2 mt-5 block text-[13px] font-medium text-body">
            Budget to lock (USDC)
          </label>
          <input
            id="live-budget"
            className={`${input} tabular-nums`}
            inputMode="decimal"
            placeholder="10"
            value={isFreeContact ? '0' : budget}
            disabled={isFreeContact}
            onChange={(e) => setBudget(e.target.value)}
          />
          <div className="mt-2.5 flex gap-2">
            {BUDGET_CHIPS.map((c) => (
              <motion.button
                key={c}
                type="button"
                whileTap={{ scale: 0.92 }}
                disabled={isFreeContact}
                onClick={() => setBudget(c)}
                className={`h-9 rounded-full px-4 text-[13px] font-semibold transition-colors disabled:opacity-45 ${
                  !isFreeContact && budget === c ? 'bg-ink text-white' : 'bg-chip text-ink hover:bg-line'
                }`}
              >
                {c}
              </motion.button>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl bg-canvas px-4 py-3.5">
            <div>
              <div className="flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                <ShieldCheck size={16} className="text-good" /> Private audio
              </div>
              <div className="text-[12px] text-mute">Route audio through a relay to hide your IP address.</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={relayOnly}
              aria-label="Private audio"
              onClick={() => setRelayOnly((v) => !v)}
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${relayOnly ? 'bg-ink' : 'bg-[#cfd5e2]'}`}
            >
              <motion.span
                className="absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow"
                animate={{ x: relayOnly ? 24 : 0 }}
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              />
            </button>
          </div>

          <div className="mt-4 rounded-2xl bg-canvas px-4 py-3 text-[12px] leading-relaxed text-mute">
            {isFreeContact ? (
              'Saved contacts connect free with no wallet approval needed.'
            ) : needsUsdcFunding ? (
              <span className="font-medium text-[#b45309]">
                Fund Arc Testnet USDC in your wallet to call users outside your saved contacts. Tap below to copy your address and open Circle Faucet.
              </span>
            ) : (
              'Calling unsaved users uses direct peer-to-peer audio settled in Arc Testnet USDC per second. Any unused budget returns automatically.'
            )}
            <div className="mt-1 text-[11px] font-medium text-body">
              {escrowConfigured
                ? 'Arc Testnet · Direct P2P & Escrow protected'
                : 'Arc Testnet · Direct P2P voice calling'}
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-3 text-[13px] font-medium text-bad">
              {error}
            </p>
          )}

          <motion.button
            type="submit"
            disabled={!canDial}
            whileHover={canDial ? { scale: 1.01 } : undefined}
            whileTap={canDial ? { scale: 0.98 } : undefined}
            className={`mt-5 flex h-14 w-full items-center justify-center gap-2.5 rounded-full text-[15px] font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              needsUsdcFunding ? 'bg-brand hover:bg-[#1d4ed8]' : 'bg-ink hover:bg-inkHover'
            }`}
          >
            <Phone size={18} />
            {busy
              ? 'Calling…'
              : notAvailable
                ? 'User not available'
                : needsUsdcFunding
                  ? 'Fund USDC to call (Circle Faucet)'
                  : isFreeContact
                    ? displayPeer
                      ? `Call ${displayPeer}`
                      : 'Enter a handle or ID to call'
                    : displayPeer
                      ? `Call ${displayPeer} (${budget || '10'} USDC)`
                      : 'Start call'}
          </motion.button>
        </form>

        {/* Right Column: Luminous Mint-to-Blue Billing Timeline & Rate Card */}
        <div
          className="relative hidden flex-col justify-between overflow-hidden p-7 md:flex"
          style={{ background: 'linear-gradient(165deg,#d6f6e6 0%,#d4e4ff 60%,#c9dcff 100%)' }}
        >
          <motion.span
            aria-hidden="true"
            className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/40 blur-2xl"
            animate={{ scale: [1, 1.14, 1] }}
            transition={{ duration: 7, repeat: Infinity }}
          />
          <div className="relative">
            <h3 className="text-[15px] font-bold text-ink">How billing works</h3>
            <ol className="mt-4">
              {steps.map(([text, right], i) => (
                <motion.li
                  key={i}
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.1 + i * 0.07, duration: 0.36, ease: EASE }}
                  className="flex gap-3.5"
                >
                  <div className="flex flex-col items-center">
                    <span
                      className={`h-4 w-4 rounded-full border-[3px] bg-white ${
                        ['border-[#3b82f6]', 'border-[#9ec1ff]', 'border-[#c4d3ee]', 'border-[#c4d3ee]'][i]
                      }`}
                    />
                    {i < steps.length - 1 && <span className="h-[34px] w-0.5 bg-white/75" />}
                  </div>
                  <div className="-mt-0.5 flex flex-1 justify-between gap-3 text-[14px] text-ink">
                    <span>{text}</span>
                    <span className="shrink-0 font-semibold">{right}</span>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>

          <motion.div
            layout
            className="relative rounded-[22px] bg-white/75 p-5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur"
          >
            <div className="flex items-center justify-center gap-1.5 text-[13px] text-body">
              <Lock size={14} /> Rate
            </div>
            <div className="mt-1 text-[38px] font-bold leading-none tracking-[-0.03em] tabular-nums text-ink">{ratePerSec}</div>
            <div className="mt-1 text-[13px] font-medium text-body">USDC per second</div>
            <span className="mt-3 inline-block rounded-full bg-white px-3.5 py-1 text-[13px] font-medium text-ink shadow-xs">
              {isFreeContact ? 'Saved contact · Free' : `${budget || '10'} USDC · Arc Testnet`}
            </span>
          </motion.div>

          <p className="relative mt-5 text-[12px] leading-relaxed text-body">
            Billed in blocks of 3 seconds, paid in advance. Saved contacts connect free with zero lockup, and any unused budget returns automatically when the call ends.
          </p>
        </div>
      </motion.section>
    </motion.div>
  )
}

export function LiveCallDock({ call, actions }: { call: WebCall; actions: WorkspaceProps }) {
  const { onDelivered } = actions
  const incoming = call.direction === 'incoming'
  const inviting = call.phase === 'calling' || call.phase === 'ringing'
  const acknowledged = useRef('')
  useEffect(() => {
    if (!incoming || call.phase !== 'calling') return
    function deliver() {
      if (document.visibilityState !== 'visible' || acknowledged.current === call.id) return
      acknowledged.current = call.id
      void perform(() => onDelivered?.(call.id))
    }
    deliver()
    document.addEventListener('visibilitychange', deliver)
    return () => document.removeEventListener('visibilitychange', deliver)
  }, [onDelivered, call.id, call.phase, incoming])
  if (call.phase === 'ended')
    return (
      <aside className="fixed bottom-6 right-5 z-40 w-[calc(100vw-2.5rem)] max-w-[384px]">
        <CallPanel call={call} actions={actions} run={perform} />
      </aside>
    )
  const phase = call.phase === 'active' ? 'in-call' : inviting ? (incoming ? 'incoming' : 'calling') : 'connecting'
  const rateLabel =
    call.ratePerSecond == null
      ? 'Arc Testnet'
      : BigInt(call.ratePerSecond) === 0n
        ? 'Free'
        : minuteRate(call.ratePerSecond)
  const meters = [
    { label: 'Rate', value: rateLabel },
    { label: 'Total', value: amount(call.amount ?? '0') },
    ...(call.balanceLeft != null ? [{ label: 'Left', value: amount(call.balanceLeft) }] : []),
  ]
  return (
    <CallDock
      call={{
        phase,
        phaseLabel:
          phase === 'incoming'
            ? 'Incoming call'
            : call.phase === 'ringing'
              ? 'Ringing'
              : call.phase === 'active'
                ? 'In call'
                : call.phase === 'connecting'
                  ? 'Connecting securely…'
                  : 'Calling…',
        peer: call.peerDisplayName || labelTarget(call.peer),
        peerSub: call.peerDisplayName ? labelTarget(call.peer) : null,
        peerAvatarUrl: call.peerAvatarUrl ?? null,
        clock: duration(call.seconds),
        showClock: call.phase === 'active',
        step:
          call.phase === 'ringing'
            ? 'Phone is ringing…'
            : call.phase === 'connecting'
              ? 'Securing encrypted audio…'
              : call.phase === 'calling'
                ? 'Waiting for answer…'
                : null,
        connection: null,
        meters,
        status: null,
        notice: null,
        muted: !!call.muted,
        isCaller: !incoming,
      }}
      onAccept={() => void perform(actions.onAccept)}
      onDecline={() => void perform(actions.onDecline)}
      onHangup={() => void perform(actions.onEnd)}
      onMute={() => void perform(actions.onMute)}
    />
  )
}
