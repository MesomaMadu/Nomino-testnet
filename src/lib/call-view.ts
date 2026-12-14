import type { CallState } from '@/hooks/useCall'
import { mmss, shortAddr, usdc } from '@/lib/format'

/** What an in-call screen shows, worked out from the call state. Both the app and the web version draw this their own way. */

export type ActivePhase = 'preparing' | 'calling' | 'incoming' | 'connecting' | 'in-call'
type Tone = 'good' | 'bad' | 'neutral'

const CONNECTION: Record<string, { label: string; tone: Tone }> = {
  none: { label: 'Connecting audio', tone: 'neutral' },
  new: { label: 'Connecting audio', tone: 'neutral' },
  connecting: { label: 'Connecting audio', tone: 'neutral' },
  connected: { label: 'Audio connected', tone: 'good' },
  disconnected: { label: 'Connection unstable', tone: 'bad' },
  failed: { label: 'Audio connection failed', tone: 'bad' },
  closed: { label: 'Audio closed', tone: 'neutral' },
}

const PHASE_LABEL: Record<ActivePhase, string> = {
  preparing: 'Getting ready',
  calling: 'Ringing',
  incoming: 'Incoming call',
  connecting: 'Connecting',
  'in-call': 'In call',
}

export interface CallDescription {
  phase: ActivePhase
  phaseLabel: string
  peer: string
  peerSub?: string | null
  peerAvatarUrl?: string | null
  step: string | null
  clock: string
  showClock: boolean
  connection: { label: string; tone: Tone } | null
  meters: { label: string; value: string }[]
  status: { text: string; alert: boolean } | null
  notice: string | null
  muted: boolean
  isCaller: boolean
}

/** Returns null while there is no call. */
export function describeCall(state: CallState): CallDescription | null {
  if (state.phase === 'idle' || state.phase === 'offline') return null
  const phase = state.phase as ActivePhase
  const live = phase === 'connecting' || phase === 'in-call'
  const caller = state.role === 'caller'
  const left = state.budget > state.paid ? state.budget - state.paid : 0n
  return {
    phase,
    phaseLabel: PHASE_LABEL[phase],
    peer: shortAddr(state.peer),
    step: phase === 'preparing' ? state.step : phase === 'incoming' ? `You earn ${usdc(state.ratePerSecond * 60n, 4)} USDC per minute` : null,
    clock: mmss(state.seconds),
    showClock: live,
    connection: live ? (CONNECTION[state.connection] ?? CONNECTION.none) : null,
    meters: live
      ? [
          { label: 'Rate / min', value: usdc(state.ratePerSecond * 60n, 4) },
          { label: caller ? 'Owed so far' : 'Earned so far', value: usdc(state.paid, 4) },
          { label: caller ? 'Budget left' : 'Budget locked', value: usdc(caller ? left : state.budget, 4) },
        ]
      : [],
    status:
      phase === 'in-call'
        ? caller
          ? { text: state.awaitingSignature ? 'Waiting for your wallet signature. Approve it to keep the call going.' : 'Payments are up to date.', alert: state.awaitingSignature }
          : { text: state.awaitingPayment ? 'Waiting for payment authorisation from the caller.' : 'Payments are up to date.', alert: state.awaitingPayment }
        : null,
    notice: state.notice,
    muted: state.muted,
    isCaller: caller,
  }
}
