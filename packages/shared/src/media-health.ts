import { CALL } from './config/call.ts'

export type Health = 'healthy' | 'degraded' | 'reconnecting' | 'interrupted'
export interface Sample {
  at: number
  connected: boolean
  interrupted: boolean
  received?: number
  lost?: number
  sent?: number
  playback?: number
  jitterMs?: number
  rttMs?: number
}

// Do not interpret silence, DTX or a user's mute button as a broken connection.
export function assess(previous: Sample | undefined, current: Sample) {
  const delta = (field: 'received' | 'lost' | 'sent' | 'playback') =>
    previous?.[field] == null || current[field] == null ? undefined : current[field] - previous[field]
  const received = delta('received')
  const lost = Math.max(0, delta('lost') ?? 0)
  const loss = lost / Math.max(1, lost + Math.max(0, received ?? 0))
  const stalled = (received ?? 0) > 0 && delta('playback') === 0
  const asymmetric = received === 0 && (delta('sent') ?? 0) > 0 && (current.rttMs ?? 0) > 800
  const poor = loss > .08 || (current.jitterMs ?? 0) > 65 || (current.rttMs ?? 0) > 650
  const weak = poor || loss > .03 || (current.jitterMs ?? 0) > 30 || (current.rttMs ?? 0) > 300
  const status: Health = current.interrupted || stalled ? 'interrupted' :
    !current.connected || asymmetric ? 'reconnecting' : weak ? 'degraded' : 'healthy'
  return { status, bitrate: poor ? 12000 : weak ? 20000 : 36000, buffer: poor ? 160 : weak ? 90 : 40 }
}

export class Recovery {
  since?: number
  lastRestart = 0
  attempts = 0
  update(status: Health, now: number) {
    if (status === 'healthy' || status === 'degraded') {
      this.since = undefined
      this.attempts = 0
      return 'continue'
    }
    this.since ??= now
    if (now - this.since >= CALL.RECOVERY_MS) return 'end'
    if (status === 'reconnecting' && now - Math.max(this.since, this.lastRestart) >= CALL.ICE_RESTART_MS &&
        this.attempts < CALL.MAX_ICE_RESTARTS) {
      this.lastRestart = now
      this.attempts++
      return 'restart'
    }
    return 'wait'
  }
}
