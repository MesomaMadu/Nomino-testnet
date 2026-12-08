import { useState } from 'react'
import { api } from '@/lib/api'
import { setFlag } from '@/lib/flags'
import { voiceCapture } from '@/lib/voice-capture'

/** Caller onboarding (spec step 1): microphone permission and network/relay reachability. Shared by app and web. */

interface TurnCredentials {
  iceServers: RTCIceServer[]
  turn: boolean
}

export interface DeviceTestResult {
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

export function useDeviceTest() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<DeviceTestResult | null>(null)

  async function run() {
    setRunning(true)
    setResult(null)
    try {
      let mic = false
      try {
        const stream = await navigator.mediaDevices.getUserMedia(voiceCapture)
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

  return { running, result, run: () => void run() }
}

export type DeviceTest = ReturnType<typeof useDeviceTest>
