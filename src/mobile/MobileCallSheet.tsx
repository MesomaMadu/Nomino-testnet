import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ActiveCallView } from '@/ui/app-screens'
import { Avatar, BG, OutlineButton, Pill, PrimaryButton, Screen } from '@/ui/kit'
import { amount, duration, labelTarget, reasonLabel } from '@/web/workspace-format'
import type { WebCall } from '@/web/workspace-types'

export function MobileCallSheet({
  call,
  notice,
  onDelivered,
  onAccept,
  onDecline,
  onMute,
  speaker,
  onSpeaker,
  onEnd,
  onMinimize,
  onDismiss,
  onCallBack,
  onReport,
  onBlock,
}: {
  call: WebCall
  notice: string | null
  onDelivered: (callId: string) => void
  onAccept: () => Promise<void>
  onDecline: () => void
  onMute: () => void
  speaker: boolean
  onSpeaker: () => void
  onEnd: () => void
  onMinimize: () => void
  onDismiss: () => void
  onCallBack: (peer: string) => void
  onReport: (callId: string, note: string) => Promise<void>
  onBlock: (callId: string) => Promise<void>
}) {
  const incoming = call.direction === 'incoming'
  const acknowledged = useRef('')
  const [reporting, setReporting] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!incoming || call.phase !== 'calling') return
    function deliver() {
      if (document.visibilityState !== 'visible' || acknowledged.current === call.id) return
      acknowledged.current = call.id
      try {
        onDelivered(call.id)
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Could not acknowledge ring.')
      }
    }
    deliver()
    document.addEventListener('visibilitychange', deliver)
    return () => document.removeEventListener('visibilitychange', deliver)
  }, [call.id, call.phase, incoming, onDelivered])

  if (call.phase === 'ended') {
    const peer = labelTarget(call.peer)
    return (
      <Screen bg={BG.hero}>
        <div className="flex min-h-dvh flex-col px-6 pb-8 pt-12">
          <div className="flex flex-col items-center text-center">
            <Avatar name={peer} src={call.peerAvatarUrl} size={84} />
            <h1 className="mt-4 text-2xl font-semibold">{call.peerDisplayName || peer}</h1>
            <div className="mt-2">
              <Pill tone={call.reason === 'completed' ? 'good' : 'neutral'}>{reasonLabel(call.reason)}</Pill>
            </div>
            <div className="mt-6 grid w-full grid-cols-2 gap-3">
              <div className="rounded-card bg-white p-4">
                <div className="text-xs uppercase tracking-wide text-mute">Duration</div>
                <div className="mt-1 text-xl font-bold tabular-nums">{duration(call.seconds)}</div>
              </div>
              <div className="rounded-card bg-white p-4">
                <div className="text-xs uppercase tracking-wide text-mute">Charge</div>
                <div className="mt-1 text-xl font-bold tabular-nums">{amount(call.amount ?? '0')}</div>
              </div>
            </div>
          </div>

          {reporting && (
            <form
              className="mt-5 rounded-card bg-white p-4"
              onSubmit={(e) => {
                e.preventDefault()
                setBusy(true)
                void onReport(call.id, note)
                  .then(() => {
                    toast.success('Report submitted.')
                    setReporting(false)
                    setNote('')
                  })
                  .catch((err) => toast.error(err instanceof Error ? err.message : 'Could not submit report.'))
                  .finally(() => setBusy(false))
              }}
            >
              <label htmlFor="report-note" className="block text-sm font-semibold">
                Report note (optional)
              </label>
              <textarea
                id="report-note"
                rows={3}
                maxLength={500}
                className="field mt-2 !h-auto py-3"
                placeholder="Describe what happened"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="mt-3 flex gap-2">
                <PrimaryButton type="submit" disabled={busy}>
                  Submit report
                </PrimaryButton>
              </div>
            </form>
          )}

          <div className="mt-auto flex flex-col gap-3 pt-8">
            <PrimaryButton onClick={onDismiss}>Done</PrimaryButton>
            <OutlineButton
              onClick={() => {
                const target = call.peer
                onDismiss()
                onCallBack(target)
              }}
            >
              Call again
            </OutlineButton>
            <div className="flex justify-center gap-6 pt-2 text-sm font-medium">
              <button type="button" className="text-body" onClick={() => setReporting((v) => !v)}>
                Report
              </button>
              <button
                type="button"
                disabled={busy}
                className="text-bad"
                onClick={() => {
                  setBusy(true)
                  void onBlock(call.id)
                    .then(() => {
                      toast.success('Caller blocked.')
                      onDismiss()
                    })
                    .catch((err) => toast.error(err instanceof Error ? err.message : 'Could not block caller.'))
                    .finally(() => setBusy(false))
                }}
              >
                Block
              </button>
            </div>
          </div>
        </div>
      </Screen>
    )
  }

  const inviting = call.phase === 'calling' || call.phase === 'ringing'
  const phase = call.phase === 'active' ? 'in-call' : inviting ? (incoming ? 'incoming' : 'calling') : 'connecting'
  const phaseLabel =
    phase === 'incoming'
      ? 'Incoming call'
      : call.phase === 'ringing'
        ? 'Ringing…'
        : call.phase === 'active'
          ? 'In call'
          : call.phase === 'connecting'
            ? 'Connecting securely…'
            : 'Calling…'
  const step =
    phase === 'incoming'
      ? call.ratePerSecond === '0'
        ? 'Free contact call'
        : 'Incoming voice call'
      : call.phase === 'connecting'
        ? 'Establishing encrypted WebRTC audio…'
        : null

  return (
    <ActiveCallView
      phase={phase}
      phaseLabel={phaseLabel}
      peer={labelTarget(call.peer)}
      step={step}
      clock={duration(call.seconds)}
      showClock={call.phase === 'active'}
      connection={
        call.phase === 'active'
          ? { label: 'Audio connected', tone: 'good' }
          : call.phase === 'connecting'
            ? { label: 'Connecting audio…', tone: 'neutral' }
            : null
      }
      meters={
        call.phase === 'active'
          ? [
              { label: 'Rate', value: call.ratePerSecond === '0' ? 'Free' : 'Testnet' },
              { label: 'Audio', value: speaker ? 'Speaker' : 'Earpiece' },
              { label: 'Mic', value: call.muted ? 'Muted' : 'Live' },
            ]
          : []
      }
      status={null}
      notice={notice}
      muted={!!call.muted}
      onMute={onMute}
      speaker={speaker}
      onSpeaker={onSpeaker}
      onHangup={onEnd}
      onAccept={() =>
        void onAccept().catch((e) => toast.error(e instanceof Error ? e.message : 'Microphone access is required.'))
      }
      onDecline={onDecline}
      onMinimize={onMinimize}
    />
  )
}
