import { setFlag } from '@/lib/flags'
import { useState } from 'react'
import { CheckCircle2, CircleAlert, Mic } from 'lucide-react'
import { api } from '@/lib/api'

/** Caller onboarding (spec step 1): microphone permission and network/relay reachability. */

interface TurnCredentials {
  iceServers: RTCIceServer[]
  turn: boolean
}

interface Result {
  mic: boolean
  turnConfigured: boolean
  stun: boolean
  relay: boolean
}

function gather(iceServers: RTCIceServer[], ms: number): Promise<Set<string>> {
  return new Promise((resolve) => {
    const types = new Set<string>()
    const pc = new RTCPeerConnection({ iceServers })
    const done = () => {
      pc.close()
      resolve(types)
    }
    const timer = setTimeout(done, ms)
    pc.onicecandidate = (e) => {
      if (e.candidate?.type) types.add(e.candidate.type)
      if (!e.candidate) {
        clearTimeout(timer)
        done()
      }
    }
    pc.createDataChannel('probe')
    void pc.createOffer().then((o) => pc.setLocalDescription(o))
  })
}

export function DeviceTestCard() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<Result | null>(null)

  async function run() {
    setRunning(true)
    setResult(null)
    try {
      let mic = false
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        stream.getTracks().forEach((t) => t.stop())
        mic = true
      } catch {
        mic = false
      }
      let creds: TurnCredentials = { iceServers: [], turn: false }
      try {
        creds = await api<TurnCredentials>('/turn-credentials')
      } catch {
        /* keep defaults: the test then reports no relay */
      }
      // A bad ICE server entry makes the browser throw; treat that as "nothing reachable".
      const types = await gather(creds.iceServers, 5000).catch(() => new Set<string>())
      setResult({ mic, turnConfigured: creds.turn, stun: types.has('srflx'), relay: types.has('relay') })
      // Onboarding step: the microphone works. (The relay result is advice, not a blocker.)
      setFlag('micTest', mic)
    } finally {
      setRunning(false)
    }
  }

  const line = (ok: boolean, good: string, bad: string) => (
    <li className="flex items-start gap-2">
      {ok ? (
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--success)]" />
      ) : (
        <CircleAlert size={16} className="mt-0.5 shrink-0 text-[var(--danger)]" />
      )}
      <span>{ok ? good : bad}</span>
    </li>
  )

  return (
    <section className="card p-6">
      <div className="flex items-center gap-2">
        <Mic size={18} />
        <h2 className="display text-xl font-semibold">Test your setup</h2>
      </div>
      <p className="mt-1 text-sm text-[var(--muted)] text-pretty">
        Check your microphone and whether your network can reach the call servers.
      </p>
      <button className="btn-primary mt-4" disabled={running} onClick={() => void run()}>
        {running ? 'Testing...' : 'Run test'}
      </button>
      {result && (
        <ul className="mt-4 space-y-2 text-sm">
          {line(result.mic, 'Microphone works.', 'Microphone access was blocked. Allow it in your browser settings.')}
          {line(result.stun, 'Your network can find a route to the other person.', 'No public route was found. Calls may fail on this network.')}
          {result.turnConfigured
            ? line(result.relay, 'The relay server is reachable.', 'The relay server could not be reached.')
            : line(false, '', 'No relay server is configured yet, so calls behind strict firewalls may fail.')}
        </ul>
      )}
    </section>
  )
}
