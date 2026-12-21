import { useEffect, useRef, useState, useCallback } from 'react'
import { api } from '@/lib/api'
import { voiceCapture } from '@/lib/voice-capture'
import { dialTarget } from '@shared/nomino-id'
import { CALL } from '@shared/config/call'
import { assess, Recovery, type Sample } from '@shared/media-health'
import type { WebCall } from './workspace-types'

type StatePacket = WebCall & { callId: string; elapsedMs: number; ageMs: number; revision: number; expiresAt: number; status: string }
type Packet = StatePacket & {
  t: string
  restart?: boolean
  code: string
  iceServers: RTCIceServer[]
  candidate: RTCIceCandidateInit
  sdp: string
}

function getDeviceId(): string {
  const existing = sessionStorage.getItem('nomino:device')
  if (existing) return existing
  const next = crypto.randomUUID()
  sessionStorage.setItem('nomino:device', next)
  return next
}

export function useWebCall(identity: string | undefined, onHistory: () => void) {
  const [call, setCall] = useState<WebCall | null>(null)
  const [remote, setRemote] = useState<MediaStream | null>(null)
  const [notice, setNotice] = useState('')
  const revisions = useRef(new Map<string,number>())
  const lastAck = useRef(0)
  const ws = useRef<WebSocket | null>(null)
  const mode = useRef<'ws' | 'http' | null>(null)
  const deviceId = useRef<string>('')
  const handlePacketRef = useRef<(m: Packet) => Promise<void>>(async () => {})
  const pc = useRef<RTCPeerConnection | null>(null)
  const local = useRef<MediaStream | null>(null)
  const current = useRef<WebCall | null>(null)
  const pending = useRef<string | null>(null)
  const activeAt = useRef<number | null>(null)
  const ice = useRef<RTCIceCandidateInit[]>([])
  const config = useRef<RTCIceServer[] | null>(null)
  const sentReadyCallId = useRef<string | null>(null)
  const deliveredCallId = useRef<string | null>(null)
  const refresh = useRef(onHistory)

  useEffect(() => {
    refresh.current = onHistory
  }, [onHistory])

  const commit = useCallback((next: WebCall | null) => {
    current.current = next
    setCall(next)
  }, [])

  const releaseMedia = useCallback(() => {
    pending.current = null
    sentReadyCallId.current = null
    for (const track of local.current?.getTracks() ?? []) track.stop()
    local.current = null
    if (pc.current) {
      pc.current.onconnectionstatechange = null
      pc.current.oniceconnectionstatechange = null
      pc.current.onicecandidate = null
      pc.current.ontrack = null
      pc.current.close()
      pc.current = null
    }
    ice.current = []
    config.current = null
  }, [])

  const clean = useCallback(() => {
    releaseMedia()
    setRemote(null)
  }, [releaseMedia])

  const send = useCallback((t: string, callId: string, rest: object = {}) => {
    if (mode.current === 'ws' && ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ t, callId, ...rest }))
      return
    }
    if (mode.current === 'http') {
      const dev = deviceId.current || getDeviceId()
      deviceId.current = dev
      void api<{ packets?: Packet[] }>('/web/signal/send', {
        method: 'POST',
        body: JSON.stringify({ device: dev, message: { t, callId, ...rest } }),
      })
        .then(async (res) => {
          for (const pkt of res.packets ?? []) {
            await handlePacketRef.current(pkt)
          }
        })
        .catch(() => {
          if (t === 'call:invite' && pending.current === callId && !current.current) {
            clean()
            void api('/web/signal/send', {
              method:'POST', body:JSON.stringify({device:dev,message:{t:'call:cancel',callId}}),
            }).catch(()=>{})
          }
          setNotice('Could not reach the calling service. Please try again.')
        })
      return
    }
    if (t === 'call:invite' || t === 'call:answer') throw Error('Connecting to the calling service. Try again shortly.')
  }, [clean])

  async function microphone(id: string) {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Microphone access needs a secure browser tab.')
    const stream = await navigator.mediaDevices.getUserMedia(voiceCapture)
    if (pending.current !== id) {
      stream.getTracks().forEach((t) => t.stop())
      throw Error('The call has ended.')
    }
    stream.getAudioTracks().forEach((t) => (t.enabled = false))
    local.current = stream
  }

  useEffect(() => {
    if (!identity) {
      mode.current = null
      releaseMedia()
      current.current = null
      return
    }

    let disposed = false
    let retry: ReturnType<typeof setTimeout> | undefined
    let pollTimer: ReturnType<typeof setTimeout> | undefined
    let socket: WebSocket | undefined
    let queue = Promise.resolve()
    let offer: string | null = null
    let lastSignalId = 0
    let deadline = 0
    const dev = getDeviceId()
    deviceId.current = dev

    function isConnected() {
      return (mode.current === 'ws' && ws.current?.readyState === WebSocket.OPEN) || mode.current === 'http'
    }

    function peer(id: string) {
      if (pc.current) return pc.current
      const fallbackStun: RTCIceServer[] = [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
      ]
      const servers = config.current && config.current.length > 0 ? [...config.current, ...fallbackStun] : fallbackStun
      const p = new RTCPeerConnection({ iceServers: servers })
      pc.current = p
      for (const track of local.current?.getTracks() ?? []) p.addTrack(track, local.current!)
      p.ontrack = (e) => setRemote(e.streams[0] ?? new MediaStream([e.track]))
      p.onicecandidate = (e) => {
        if (e.candidate && isConnected()) {
          const j = e.candidate.toJSON()
          if (j.candidate) {
            send('rtc:ice', id, {
              candidate: {
                candidate: j.candidate,
                sdpMid: j.sdpMid ?? null,
                sdpMLineIndex: j.sdpMLineIndex ?? null,
                usernameFragment: j.usernameFragment ?? null,
              },
            })
          }
        }
      }
      const markConnected = () => {
        if (!isConnected() || current.current?.id !== id) return
        if (sentReadyCallId.current !== id) {
          sentReadyCallId.current = id
          send('media:ready', id)
        }
      }
      p.onconnectionstatechange = () => {
        if (p.connectionState === 'connected') markConnected()
      }
      return p
    }

    async function answer(id: string, sdp: string) {
      const p = peer(id)
      await p.setRemoteDescription({ type: 'offer', sdp })
      for (const candidate of ice.current.splice(0)) await p.addIceCandidate(candidate)
      await p.setLocalDescription(await p.createAnswer())
      send('rtc:answer', id, { sdp: p.localDescription!.sdp })
    }

    async function handle(m: Packet) {
      if (disposed) return
      if (m.t === 'media:health' && current.current?.id === m.callId) {
        lastAck.current = Date.now()
        if (m.restart && current.current.phase === 'active' && pc.current) {
          if (current.current.direction === 'outgoing') await restart(pc.current,m.callId)
          else send('rtc:restart',m.callId)
        }
        setNotice(m.status === 'reconnecting' ? 'Reconnecting audio…' :
          m.status === 'interrupted' ? 'Audio interrupted.' : '')
        return
      }
      if (m.t === 'error') {
        if (m.code === 'call-ended') {
          if (current.current?.id === m.callId) {
            const wasActive = current.current.phase === 'active'
            clean()
            commit(wasActive ? { ...current.current, phase: 'ended', reason: 'completed' } : null)
          }
          return
        }
        if (m.callId === pending.current && !current.current) {
          clean()
        }
        setNotice(
          m.code === 'already-in-call'
            ? 'You already have a call in progress.'
            : m.code === 'user-not-found'
              ? 'User not available on Nomino.'
              : m.code === 'user-offline'
                ? 'This user is currently offline.'
                : m.code === 'self-call'
                  ? 'You cannot call your own account.'
                  : m.code === 'confirm-rate'
                    ? 'Confirm your rate in Settings before calling.'
                    : m.code === 'rate-limited'
                      ? 'Too many requests. Try again shortly.'
                      : 'The call request could not be completed.',
        )
        return
      }
      if (m.t === 'call:answered_elsewhere') {
        if (current.current?.id === m.callId) {
          clean()
          commit(null)
        }
        return
      }
      if (m.t === 'call:state') {
        const prior = revisions.current.get(m.callId) ?? -1
        if (prior >= m.revision) return
        if (m.phase === 'ended' && current.current?.id !== m.callId && pending.current !== m.callId) return
        if ((m.phase === 'ringing' || m.phase === 'calling') && m.expiresAt <= Date.now()) return
        if ((m.phase === 'active' || m.phase === 'connecting') && (!local.current || m.ratePerSecond !== '0')) return
        deadline = m.expiresAt
        revisions.current.set(m.callId, m.revision)
        if (revisions.current.size > 128) revisions.current.delete(revisions.current.keys().next().value!)
        setNotice('')
        if (current.current?.id !== m.callId) {
          offer = null
          activeAt.current = null
        }
        const previous = current.current
        const next: WebCall = {
          id: m.callId,
          peer: m.peer,
          peerDisplayName: m.peerDisplayName ?? previous?.peerDisplayName ?? null,
          peerAvatarUrl: m.peerAvatarUrl ?? previous?.peerAvatarUrl ?? null,
          direction: m.direction,
          phase: m.phase,
          ratePerSecond: m.ratePerSecond,
          rateIsDefault: m.rateIsDefault,
          reason: m.reason,
          amount: '0',
          seconds: Math.floor(m.elapsedMs / 1000),
          createdAt: Date.now() - m.ageMs,
          muted: previous?.id === m.callId && previous.muted,
        }
        commit(next)
        if (m.direction === 'incoming' && m.phase === 'calling' && deliveredCallId.current !== m.callId) {
          deliveredCallId.current = m.callId
          send('call:delivered', m.callId)
        }
        if (m.phase === 'connecting' && previous?.phase !== 'connecting') {
          send('rtc:config', m.callId)
        }
        if (m.phase === 'active') {
          lastAck.current = Date.now()
          activeAt.current = Date.now() - m.elapsedMs
          local.current?.getAudioTracks().forEach((t) => (t.enabled = !next.muted))
        }
        if (m.phase === 'ended') {
          clean()
          refresh.current()
        }
        return
      }
      if (m.callId !== current.current?.id || current.current.phase === 'ended') return
      if (m.t === 'rtc:restart' && current.current.direction === 'outgoing' && pc.current) {
        await restart(pc.current, m.callId)
      } else if (m.t === 'rtc:config') {
        config.current = m.iceServers
        if (current.current.direction === 'outgoing') {
          const p = peer(m.callId)
          await p.setLocalDescription(await p.createOffer())
          send('rtc:offer', m.callId, { sdp: p.localDescription!.sdp })
        } else if (offer) {
          await answer(m.callId, offer)
          offer = null
        }
      } else if (m.t === 'rtc:offer') {
        if (config.current) await answer(m.callId, m.sdp)
        else offer = m.sdp
      } else if (m.t === 'rtc:answer') {
        const p = peer(m.callId)
        if (p.signalingState !== 'have-local-offer') return
        await p.setRemoteDescription({ type: 'answer', sdp: m.sdp })
        for (const candidate of ice.current.splice(0)) await p.addIceCandidate(candidate)
      } else if (m.t === 'rtc:ice') {
        if (pc.current?.remoteDescription) await pc.current.addIceCandidate(m.candidate)
        else ice.current.push(m.candidate)
      }
    }

    function enqueuePacket(pkt: Packet) {
      queue = queue
        .then(() => handle(pkt))
        .catch(() => {
          setNotice('The audio connection could not be established.')
          // Media health sampling handles persistent failures without tearing down on a single ICE error.
        })
      return queue
    }

    handlePacketRef.current = enqueuePacket

    function startHttpSignaling() {
      if (disposed || mode.current === 'http') return
      mode.current = 'http'
      ws.current = null
      setNotice('')

      async function poll() {
        if (disposed || mode.current !== 'http') return
        try {
          const res = await api<{ lastId: number; packets: Packet[] }>(
            `/web/signal/poll?device=${encodeURIComponent(dev)}&after=${lastSignalId}`,
          )
          if (disposed) return
          if (typeof res.lastId === 'number' && res.lastId > lastSignalId) {
            lastSignalId = res.lastId
          }
          for (const pkt of res.packets ?? []) {
            await enqueuePacket(pkt)
          }
        } catch {
          // Transient poll hiccup — retry on next interval silently.
        }
        if (disposed || mode.current !== 'http') return
        const phase = current.current?.phase
        const fast = phase === 'calling' || phase === 'ringing' || phase === 'connecting'
        pollTimer = setTimeout(poll, fast ? 650 : phase === 'active' ? 1500 : 2500)
      }

      void poll()
    }

    const preferHttp = /\.vercel\.app$/i.test(location.hostname)

    async function connectWs() {
      if (preferHttp) {
        startHttpSignaling()
        return
      }
      try {
        const { ticket } = await api<{ ticket: string }>('/web/ticket', {
          method: 'POST',
          body: JSON.stringify({ device: dev }),
        })
        if (disposed) return
        const s = new WebSocket(
          (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/ws',
          ['ticket.' + ticket],
        )
        let opened = false
        socket = s
        ws.current = s
        s.onopen = () => {
          opened = true
          mode.current = 'ws'
          setNotice('')
        }
        s.onmessage = (e) => {
          void enqueuePacket(JSON.parse(e.data) as Packet)
        }
        s.onclose = () => {
          if (disposed) return
          if (!opened && !current.current) {
            // Serverless deployment without WebSockets — switch immediately to HTTP signaling.
            startHttpSignaling()
            return
          }
          mode.current = null
          setNotice('Reconnecting to Nomino…')
          retry = setTimeout(connectWs, CALL.DELIVERY_ACK_MS)
        }
      } catch {
        if (!disposed) startHttpSignaling()
      }
    }

    void connectWs()

    const timer = setInterval(() => {
      const c = current.current
      if (c && deadline && Date.now() >= deadline && ['calling','ringing','connecting'].includes(c.phase)) {
        revisions.current.set(c.id, Number.MAX_SAFE_INTEGER)
        clean()
        commit({ ...c, phase: 'ended', reason: c.phase === 'connecting' ? 'network' : 'no_answer' })
        return
      }
      if (c?.phase === 'connecting' && pc.current?.connectionState === 'connected' && isConnected())
        send('media:ready', c.id)
      if (c?.phase === 'active' && activeAt.current) {
        if (Date.now() - lastAck.current >= CALL.RECOVERY_MS) {
          clean()
          commit({ ...c, phase: 'ended', reason: 'network' })
          return
        }
        const secs = Math.max(0, Math.floor((Date.now() - activeAt.current) / 1000))
        commit({ ...c, seconds: secs, amount: '0' })
      }
    }, 1000)

    return () => {
      disposed = true
      clearTimeout(retry)
      clearTimeout(pollTimer)
      clearInterval(timer)
      socket?.close()
      ws.current = null
      mode.current = null
      current.current = null
      releaseMedia()
    }
  }, [identity, clean, commit, releaseMedia, send])

  const lastRestart = useRef(0)
  async function restart(p: RTCPeerConnection, id: string) {
    if (p.signalingState !== 'stable' || Date.now() - lastRestart.current < CALL.ICE_RESTART_MS) return
    lastRestart.current = Date.now()
    const offer = await p.createOffer({iceRestart:true})
    if (pc.current !== p || current.current?.id !== id) return
    await p.setLocalDescription(offer)
    send('rtc:offer', id, {sdp: p.localDescription!.sdp})
  }

  const activeCallId = call?.phase === 'active' ? call.id : null
  useEffect(() => {
    if (!activeCallId) return
    let stopped = false
    let previous: Sample | undefined
    const recovery = new Recovery()
    async function sample() {
      const p = pc.current
      if (!p) return
      const stats = await p.getStats()
      if (!stats || stopped) return
      if (mode.current !== 'http' && ws.current?.readyState !== WebSocket.OPEN) return
      const records = Array.from(stats.values())
      const transport = records.find((r) => r.type === 'transport' && r.selectedCandidatePairId)
      const pair = transport
        ? stats.get(transport.selectedCandidatePairId)
        : records.find((r) => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded')
      const audio = records.find(r => r.type === 'inbound-rtp' && r.kind === 'audio')
      const out = records.find(r => r.type === 'outbound-rtp' && r.kind === 'audio')
      const player = remote && Array.from(document.querySelectorAll('audio')).find(el => el.srcObject === remote)
      const mic = local.current?.getAudioTracks()[0]
      const now = Date.now()
      const sample: Sample = { at: now, connected: p.connectionState === 'connected' &&
          !['failed','disconnected'].includes(p.iceConnectionState),
        interrupted: !mic || mic.readyState !== 'live' || mic.muted || !!player?.paused,
        received: audio?.packetsReceived, sent: out?.packetsSent, lost: audio?.packetsLost,
        playback: player?.currentTime, jitterMs: (audio?.jitter ?? 0)*1000, rttMs: (pair?.currentRoundTripTime ?? 0)*1000 }
      const {status,bitrate,buffer}=assess(previous,sample)
      previous=sample
      send('media:health',activeCallId!,{
        status, sentPackets:out?.packetsSent??0, receivedPackets:audio?.packetsReceived??0, muted:!mic?.enabled,
      })
      const action=recovery.update(status,now)
      if (action==='end') {
        send('call:end', activeCallId!, {reason:'network'})
        return
      }
      if (action==='restart') {
        if (current.current?.direction==='outgoing') await restart(p,activeCallId!)
        else send('rtc:restart',activeCallId!)
      }
      for (const sender of p.getSenders()) {
        if (sender.track?.kind!=='audio') continue
        const params=sender.getParameters()
        if(params.encodings?.[0] && params.encodings[0].maxBitrate!==bitrate) {
          params.encodings[0].maxBitrate=bitrate
          await sender.setParameters(params).catch(()=>{})
        }
      }
      for(const receiver of p.getReceivers()) {
        if ('jitterBufferTarget' in receiver) {
          try { receiver.jitterBufferTarget=buffer } catch { /* optional capability */ }
        }
      }
      if (!pair) return
      const relay = [pair.remoteCandidateId, pair.localCandidateId].some(
        (id) => stats.get(id)?.candidateType === 'relay',
      )
      send('rtc:stats', activeCallId!, {
        relay,
        sent: pair.bytesSent ?? 0,
        received: pair.bytesReceived ?? 0,
        rttMs: typeof pair.currentRoundTripTime === 'number' ? pair.currentRoundTripTime * 1000 : null,
        jitterMs: typeof audio?.jitter === 'number' ? audio.jitter * 1000 : null,
        packetsLost: audio?.packetsLost,
        packetsReceived: audio?.packetsReceived,
        concealedSamples: audio?.concealedSamples,
        totalSamplesReceived: audio?.totalSamplesReceived,
      })
    }
    const measure = () => {
      void sample().catch(() => {})
    }
    measure()
    const interval = setInterval(measure, CALL.MEDIA_SAMPLE_MS)
    return () => {
      stopped = true
      clearInterval(interval)
    }
  }, [activeCallId, remote, send])

  return {
    call: identity ? call : null,
    remote: identity ? remote : null,
    notice: identity ? notice : '',
    async onCall(input: string) {
      const target = dialTarget(input)
      if (!target) throw Error('Check the Nomino ID or handle.')
      if (pending.current || (current.current && current.current.phase !== 'ended'))
        throw Error('Finish your current call first.')
      if (mode.current !== 'http' && ws.current?.readyState !== WebSocket.OPEN) {
        throw Error('Connecting to Nomino. Try again shortly.')
      }
      const id = crypto.randomUUID()
      commit(null)
      pending.current = id
      try {
        await microphone(id)
        send('call:invite', id, { to: target })
      } catch (e) {
        clean()
        throw e
      }
    },
    onDelivered: (id: string) => send('call:delivered', id),
    async onAccept() {
      const c = current.current
      if (!c || pending.current === c.id) return
      pending.current = c.id
      try {
        await microphone(c.id)
        send('call:answer', c.id)
      } catch (e) {
        clean()
        throw e
      }
    },
    onDecline() {
      if (current.current) send('call:decline', current.current.id)
    },
    onEnd() {
      const c = current.current
      if (!c) return
      revisions.current.set(c.id, Number.MAX_SAFE_INTEGER)
      if (c.phase === 'calling' || c.phase === 'ringing') {
        send(c.direction === 'outgoing' ? 'call:cancel' : 'call:decline', c.id)
        clean()
        commit(null)
      } else if (c.phase === 'active') {
        send('call:end', c.id, { reason: 'completed' })
        clean()
        commit({ ...c, phase: 'ended', reason: 'completed' })
      } else if (c.phase === 'connecting') {
        send('call:end', c.id, { reason: 'network' })
        clean()
        commit(null)
        if (mode.current === 'ws') ws.current?.close()
      }
    },
    onDismiss() {
      if (current.current?.phase === 'ended') commit(null)
    },
    onMute() {
      const c = current.current
      if (c?.phase !== 'active') return
      local.current?.getAudioTracks().forEach((t) => (t.enabled = !!c.muted))
      commit({ ...c, muted: !c.muted })
    },
  }
}
