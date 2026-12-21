export type Phase = 'calling' | 'ringing' | 'connecting' | 'active' | 'ended'
export type Role = 'caller' | 'callee' | 'server'
export type EndReason =
  | 'completed'
  | 'declined'
  | 'cancelled'
  | 'no_answer'
  | 'busy'
  | 'failed_funds'
  | 'failed_lock'
  | 'missed_vouchers'
  | 'network'
export type Event =
  | 'delivered'
  | 'answer'
  | 'decline'
  | 'cancel'
  | 'timeout'
  | 'busy'
  | 'lab_limit'
  | 'verified'
  | 'lock_timeout'
  | EndReason
export interface Transition {
  state: Phase
  reason?: EndReason
}
export function transition(state: Phase, actor: Role, event: Event): Transition | null {
  const waiting = state === 'calling' || state === 'ringing'
  if (state === 'calling' && actor === 'callee' && event === 'delivered') return { state: 'ringing' }
  if (waiting && actor === 'callee' && event === 'answer') return { state: 'connecting' }
  if (waiting && actor === 'callee' && event === 'decline') return { state: 'ended', reason: 'declined' }
  if (waiting && actor === 'caller' && event === 'cancel') return { state: 'ended', reason: 'cancelled' }
  if (waiting && actor === 'server' && event === 'timeout') return { state: 'ended', reason: 'no_answer' }
  if (waiting && actor === 'server' && event === 'busy') return { state: 'ended', reason: 'busy' }
  if (state === 'connecting' && actor === 'server' && event === 'verified') return { state: 'active' }
  if (
    state === 'connecting' &&
    ((event === 'lock_timeout' && actor === 'server') || (event === 'failed_lock' && actor !== 'caller'))
  )
    return { state: 'ended', reason: 'failed_lock' }
  if (state === 'active' && actor === 'server' && event === 'lab_limit')
    return { state: 'ended', reason: 'completed' }
  if (state === 'active' && event === 'completed' && actor !== 'server')
    return { state: 'ended', reason: 'completed' }
  if (state === 'active' && (event === 'network' || (event === 'missed_vouchers' && actor === 'callee')))
    return { state: 'ended', reason: event }
  return null
}
