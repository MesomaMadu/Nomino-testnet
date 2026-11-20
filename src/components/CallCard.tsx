import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react'
import { api, useMe } from '@/lib/api'
import { Amount, parseAmount, usdcDecimalsFor } from '@/onchain-money'
import { CHAIN_ID, MAX_BUDGET, MIN_BUDGET } from '@/lib/escrow'
import { EscrowFacts } from '@/components/EscrowFacts'
import { setFlag, useFlag } from '@/lib/flags'
import type { useCall } from '@/hooks/useCall'

const usdc = (raw: bigint, digits = 2) => Amount.fromRaw(raw, usdcDecimalsFor(CHAIN_ID)).toFixed(digits)
const short = (a: string | null) => (a && a.startsWith('0x') ? `${a.slice(0, 6)}...${a.slice(-4)}` : (a ?? ''))
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

const CONNECTION: Record<string, { label: string; tone: string }> = {
  none: { label: 'Connecting audio', tone: 'bg-[var(--subtle)]' },
  new: { label: 'Connecting audio', tone: 'bg-[var(--subtle)]' },
  connecting: { label: 'Connecting audio', tone: 'bg-[var(--subtle)]' },
  connected: { label: 'Audio connected', tone: 'bg-[var(--success)]' },
  disconnected: { label: 'Connection unstable', tone: 'bg-[var(--danger)]' },
  failed: { label: 'Audio connection failed', tone: 'bg-[var(--danger)]' },
  closed: { label: 'Audio closed', tone: 'bg-[var(--subtle)]' },
}

function Meter({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface-muted)] p-3 text-center">
      <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">{label}</p>
      <p className="mt-1 text-sm font-semibold tabular-nums">{value}</p>
    </div>
  )
}

function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <audio ref={ref} autoPlay />
}

interface Profile {
  handle: string
  ratePerSecond: string
  available: boolean
}

export function CallCard({ call }: { call: ReturnType<typeof useCall> }) {
  const { state, remoteStream, startCall, accept, decline, hangup, toggleMute } = call
  const { data: me } = useMe()
  const cfg = me?.platform
  const [handle, setHandle] = useState('')
  const [budget, setBudget] = useState('')
  const { phase } = state
  const ack = useFlag('billingAck')
  const secure = window.isSecureContext

  const handleOk = /^[a-z0-9_]{3,20}$/.test(handle)
  const { data: profile } = useQuery({
    queryKey: ['profile', handle],
    queryFn: () => api<Profile>(`/users/${handle}`),
    enabled: handleOk,
    retry: false,
    refetchInterval: 5000,
  })

  let budgetRaw: bigint | null = null
  try {
    budgetRaw = budget ? parseAmount(CHAIN_ID, budget).raw : null
  } catch {
    budgetRaw = null
  }
  const min = MIN_BUDGET
  const max = MAX_BUDGET
  const block = cfg?.blockSeconds ?? state.blockSeconds
  // The budget must cover at least a few blocks at the callee's rate (server rule).
  const floor = profile ? BigInt(profile.ratePerSecond) * BigInt(block) * BigInt(cfg?.minBudgetBlocks ?? 2) : 0n
  const budgetOk = budgetRaw !== null && budgetRaw >= min && budgetRaw <= max && budgetRaw >= floor
  const canStart = phase === 'idle' && secure && ack && Boolean(cfg?.escrow) && budgetOk && profile?.available === true

  const perMinute = profile ? usdc(BigInt(profile.ratePerSecond) * 60n, 4) : null

  return (
    <section className="card p-6">
      <div className="flex items-center justify-between">
        <h2 className="display text-xl font-semibold">Call</h2>
        <span className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <span className={`h-2 w-2 rounded-full ${phase === 'offline' ? 'bg-[var(--subtle)]' : 'bg-[var(--success)]'}`} />
          {phase === 'offline' ? 'Connecting...' : 'Online'}
        </span>
      </div>

      {(phase === 'idle' || phase === 'offline') && (
        <>
          <label className="mt-4 block text-sm font-medium" htmlFor="handle">
            Who do you want to call (handle)
          </label>
          <input
            id="handle"
            className="field mt-1"
            placeholder="alice"
            value={handle}
            onChange={(e) => setHandle(e.target.value.trim().toLowerCase())}
            spellCheck={false}
            autoComplete="off"
          />
          {handleOk && profile && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              {profile.available ? 'Taking calls' : 'Not taking calls'}
              {' · '}
              {perMinute} USDC per minute
            </p>
          )}

          <label className="mt-4 block text-sm font-medium" htmlFor="budget">
            Budget to lock (USDC, {usdc(min, 0)} to {usdc(max, 0)})
          </label>
          <input
            id="budget"
            className="field mt-1 tabular-nums"
            inputMode="decimal"
            placeholder="2.00"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
          />
          {budget && !budgetOk && (
            <p className="mt-1 text-xs text-[var(--danger)]">
              Budget must be between {usdc(floor > min ? floor : min, 2)} and {usdc(max, 0)} USDC for this person.
            </p>
          )}

          <p className="mt-4 text-xs text-[var(--muted)] text-pretty">
            Billed in blocks of {block} seconds, paid in advance. A call that ends mid-block pays for the full block.
            The part of your budget you do not use comes back to you.
          </p>

          <label className="mt-3 flex items-start gap-2 text-xs text-[var(--muted)]">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={call.relayOnly}
              onChange={(e) => call.setRelayOnly(e.target.checked)}
            />
            <span className="text-pretty">
              Hide my IP address from the other person (relay only). Needs a relay server; without one the call is ended instead of connecting directly.
            </span>
          </label>

          {!ack && (
            <label className="mt-3 flex items-start gap-2 text-xs">
              <input type="checkbox" className="mt-0.5" checked={false} onChange={(e) => setFlag('billingAck', e.target.checked)} />
              <span className="text-pretty">I have read the billing note above and understand a call that ends mid-block pays for the full block.</span>
            </label>
          )}

          {!secure && (
            <p className="mt-3 rounded-2xl bg-[var(--surface-muted)] p-3 text-sm">
              Microphone access needs a secure page (HTTPS). Open this site over HTTPS to make or answer calls.
            </p>
          )}

          <EscrowFacts action="Your wallet will first ask you to approve exactly your budget in USDC, then to lock it in this escrow contract. During the call it asks you to sign one payment authorisation per block, for that block's amount only." />

          {cfg && !cfg.escrow && (
            <p className="mt-3 rounded-2xl bg-[var(--surface-muted)] p-3 text-sm">
              The escrow contract is not deployed yet, so calls are switched off.
            </p>
          )}

          <button
            className="btn-primary mt-4 inline-flex items-center justify-center gap-2"
            disabled={!canStart}
            onClick={() => budgetRaw !== null && profile && void startCall(handle, budgetRaw, BigInt(profile.ratePerSecond))}
          >
            <Phone size={16} /> Lock budget and call
          </button>
        </>
      )}

      {phase !== 'idle' && phase !== 'offline' && (
        <div className="mt-4 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">
            {phase === 'preparing' && 'Getting ready'}
            {phase === 'calling' && 'Ringing'}
            {phase === 'incoming' && 'Incoming call'}
            {phase === 'connecting' && 'Connecting'}
            {phase === 'in-call' && 'In call'}
          </p>
          <p className="mono mt-2 text-sm">{short(state.peer)}</p>

          {phase === 'preparing' && (
            <>
              <p className="mt-4 text-sm text-[var(--ink-2)]">{state.step}</p>
              <EscrowFacts action="Check the wallet prompt: it should name this contract and chain. Approvals are for the exact budget, never unlimited." />
            </>
          )}

          {phase === 'incoming' && (
            <p className="mt-2 text-sm text-[var(--muted)]">
              You earn {usdc(state.ratePerSecond * 60n, 4)} USDC per minute
            </p>
          )}

          {(phase === 'connecting' || phase === 'in-call') && (
            <>
              <p className="display mt-3 text-5xl font-bold tabular-nums">{clock(state.seconds)}</p>
              <p className="mt-2 flex items-center justify-center gap-2 text-xs text-[var(--muted)]">
                <span className={`h-2 w-2 rounded-full ${(CONNECTION[state.connection] ?? CONNECTION.none).tone}`} />
                {(CONNECTION[state.connection] ?? CONNECTION.none).label}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <Meter label="Rate / min" value={usdc(state.ratePerSecond * 60n, 4)} />
                <Meter label={state.role === 'caller' ? 'Owed so far' : 'Earned so far'} value={usdc(state.paid, 4)} />
                <Meter
                  label={state.role === 'caller' ? 'Budget left' : 'Budget locked'}
                  value={usdc(state.role === 'caller' ? (state.budget > state.paid ? state.budget - state.paid : 0n) : state.budget, 4)}
                />
              </div>
              {phase === 'in-call' && (
                <p
                  className={`mt-3 rounded-2xl p-3 text-sm ${state.awaitingSignature || state.awaitingPayment ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface-muted)] text-[var(--ink-2)]'}`}
                  role="status"
                >
                  {state.role === 'caller'
                    ? state.awaitingSignature
                      ? 'Waiting for your wallet signature. Approve it to keep the call going.'
                      : 'Payments are up to date.'
                    : state.awaitingPayment
                      ? 'Waiting for payment authorisation from the caller.'
                      : 'Payments are up to date.'}
                </p>
              )}
              {phase === 'in-call' && state.role === 'caller' && (
                <EscrowFacts action="Each wallet prompt during the call is a payment authorisation (an EIP-712 voucher) for one block, capped at the amount shown above." />
              )}
            </>
          )}

          <div className="mt-6 flex items-center justify-center gap-3">
            {phase === 'incoming' ? (
              <>
                <button
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--danger)] text-white"
                  onClick={decline}
                  aria-label="Decline"
                >
                  <PhoneOff size={20} />
                </button>
                <button
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--success)] text-white"
                  onClick={() => void accept()}
                  aria-label="Answer"
                >
                  <Phone size={20} />
                </button>
              </>
            ) : (
              <>
                {(phase === 'in-call' || phase === 'connecting') && (
                  <button
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--surface-muted)]"
                    onClick={toggleMute}
                    aria-label={state.muted ? 'Unmute' : 'Mute'}
                  >
                    {state.muted ? <MicOff size={20} /> : <Mic size={20} />}
                  </button>
                )}
                <button
                  className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--danger)] text-white"
                  onClick={hangup}
                  aria-label={phase === 'in-call' ? 'Hang up' : 'Cancel the call'}
                >
                  <PhoneOff size={20} />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {state.notice && (
        <p className="mt-4 rounded-2xl bg-[var(--surface-muted)] p-3 text-sm text-[var(--ink-2)]" role="status">
          {state.notice}
        </p>
      )}
      <RemoteAudio stream={remoteStream} />
    </section>
  )
}
