import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, useMe } from '@/lib/api'
import { parseAmount } from '@/onchain-money'
import { CHAIN_ID, MAX_BUDGET, MIN_BUDGET } from '@/lib/escrow'
import { durationLabel, mmss, rateLabel, shortAddr, usdc } from '@/lib/format'
import { EscrowFacts } from '@/components/EscrowFacts'
import { setFlag, useFlag } from '@/lib/flags'
import type { useCall } from '@/hooks/useCall'
import { ActiveCallView, StartCallView } from '@/ui/app-screens'
import { Fade } from '@/ui/motion'

interface Profile {
  handle: string
  ratePerSecond: string
  available: boolean
}

const CONNECTION: Record<string, { label: string; tone: 'good' | 'bad' | 'neutral' }> = {
  none: { label: 'Connecting audio', tone: 'neutral' },
  new: { label: 'Connecting audio', tone: 'neutral' },
  connecting: { label: 'Connecting audio', tone: 'neutral' },
  connected: { label: 'Audio connected', tone: 'good' },
  disconnected: { label: 'Connection unstable', tone: 'bad' },
  failed: { label: 'Audio connection failed', tone: 'bad' },
  closed: { label: 'Audio closed', tone: 'neutral' },
}

const PHASE_LABEL: Record<string, string> = {
  preparing: 'Getting ready',
  calling: 'Ringing',
  incoming: 'Incoming call',
  connecting: 'Connecting',
  'in-call': 'In call',
}

/**
 * The call flow as a full-screen sheet: the new-call form while idle, the live call screen otherwise.
 * All call logic lives in useCall; this only reads the form and passes formatted values to the views.
 */
export function CallSheet({
  call,
  initialHandle,
  onClose,
  onStarted,
  onMinimize,
}: {
  call: ReturnType<typeof useCall>
  initialHandle: string
  onClose: () => void
  /** The call has been started: the sheet hands over to the live call screen. */
  onStarted: () => void
  onMinimize: () => void
}) {
  const { state, startCall, accept, decline, hangup, toggleMute } = call
  const { data: me } = useMe()
  const cfg = me?.platform
  const [handle, setHandle] = useState(initialHandle)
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
  const block = cfg?.blockSeconds ?? state.blockSeconds
  // The budget must cover at least a few blocks at the callee's rate (server rule).
  const floor = profile ? BigInt(profile.ratePerSecond) * BigInt(block) * BigInt(cfg?.minBudgetBlocks ?? 2) : 0n
  const budgetOk = budgetRaw !== null && budgetRaw >= MIN_BUDGET && budgetRaw <= MAX_BUDGET && budgetRaw >= floor
  const canStart = phase === 'idle' && secure && ack && Boolean(cfg?.escrow) && budgetOk && profile?.available === true

  if (phase === 'idle' || phase === 'offline') {
    const rate = profile ? BigInt(profile.ratePerSecond) : null
    const lasts = rate && rate > 0n && budgetRaw && budgetOk ? durationLabel(Number(budgetRaw / rate)) : null
    const chips = ['5', '10', '20'].filter((c) => BigInt(c) * 1_000_000n >= MIN_BUDGET && BigInt(c) * 1_000_000n <= MAX_BUDGET)
    return (
      <Fade id="form">
        <StartCallView
          handle={handle}
          onHandle={setHandle}
          target={
            handleOk && profile && rate !== null
              ? {
                  name: `@${profile.handle}`,
                  sub: profile.available ? 'Taking calls' : 'Not taking calls',
                  available: profile.available,
                  rate: rateLabel(rate),
                  perMinute: usdc(rate * 60n, 4),
                }
              : null
          }
          budget={budget}
          onBudget={setBudget}
          budgetError={
            budget && !budgetOk
              ? `Budget must be between ${usdc(floor > MIN_BUDGET ? floor : MIN_BUDGET, 2)} and ${usdc(MAX_BUDGET, 0)} USDC${profile ? ' for this person' : ''}.`
              : null
          }
          chips={chips}
          lasts={lasts}
          blockSeconds={block}
          ringSeconds={cfg?.ringTimeoutSeconds ?? 30}
          relayOnly={call.relayOnly}
          onRelayOnly={call.setRelayOnly}
          ack={ack}
          onAck={(v) => setFlag('billingAck', v)}
          secure={secure}
          escrowReady={!cfg || Boolean(cfg.escrow)}
          canStart={canStart}
          onStart={() => {
            if (budgetRaw === null || !profile) return
            void startCall(handle, budgetRaw, BigInt(profile.ratePerSecond))
            onStarted()
          }}
          onClose={onClose}
          footer={
            <EscrowFacts action="Your wallet will first ask you to approve exactly your budget in USDC, then to lock it in this escrow contract. During the call it asks you to sign one payment authorisation per block, for that block's amount only." />
          }
        />
      </Fade>
    )
  }

  const active = phase as 'preparing' | 'calling' | 'incoming' | 'connecting' | 'in-call'
  const live = active === 'connecting' || active === 'in-call'
  const caller = state.role === 'caller'
  const conn = CONNECTION[state.connection] ?? CONNECTION.none
  const left = state.budget > state.paid ? state.budget - state.paid : 0n
  return (
    <Fade id="call">
      <ActiveCallView
        phase={active}
        phaseLabel={PHASE_LABEL[active]}
        peer={shortAddr(state.peer)}
        step={active === 'preparing' ? state.step : active === 'incoming' ? `You earn ${usdc(state.ratePerSecond * 60n, 4)} USDC per minute` : null}
        clock={mmss(state.seconds)}
        showClock={live}
        connection={live ? conn : null}
        meters={
          live
            ? [
                { label: 'Rate / min', value: usdc(state.ratePerSecond * 60n, 4) },
                { label: caller ? 'Owed so far' : 'Earned so far', value: usdc(state.paid, 4) },
                { label: caller ? 'Budget left' : 'Budget locked', value: usdc(caller ? left : state.budget, 4) },
              ]
            : []
        }
        status={
          active === 'in-call'
            ? caller
              ? {
                  text: state.awaitingSignature ? 'Waiting for your wallet signature. Approve it to keep the call going.' : 'Payments are up to date.',
                  alert: state.awaitingSignature,
                }
              : { text: state.awaitingPayment ? 'Waiting for payment authorisation from the caller.' : 'Payments are up to date.', alert: state.awaitingPayment }
            : null
        }
        notice={state.notice}
        muted={state.muted}
        onMute={toggleMute}
        onHangup={hangup}
        onAccept={() => void accept()}
        onDecline={decline}
        onMinimize={onMinimize}
        footer={
          active === 'preparing' ? (
            <EscrowFacts action="Check the wallet prompt: it should name this contract and chain. Approvals are for the exact budget, never unlimited." />
          ) : active === 'in-call' && caller ? (
            <EscrowFacts action="Each wallet prompt during the call is a payment authorisation (an EIP-712 voucher) for one block, capped at the amount shown above." />
          ) : null
        }
      />
    </Fade>
  )
}
