import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { useSignTypedData } from '@privy-io/react-auth'
import { erc20Abi, getTypesForEIP712Domain, type Address, type Hex } from 'viem'
import { callEscrowAbi } from '@/abi/callEscrow'
import { api, apiMessage, ApiError } from '@/lib/api'
import { CHAIN_ID, USDC_ADDRESS, deriveSessionId, voucherTypedData } from '@/lib/escrow'
import { checkVoucherRequest, type VoucherTerms } from '@/lib/voucherCheck'
import { readStored, writeStored } from '@/lib/flags'

export type CallPhase = 'offline' | 'idle' | 'preparing' | 'calling' | 'incoming' | 'connecting' | 'in-call'

export interface CallState {
  phase: CallPhase
  role: 'caller' | 'callee' | null
  callId: string | null
  peer: string | null
  /** Seconds since the call went active (display only; billing uses the server clock). */
  seconds: number
  muted: boolean
  notice: string | null
  step: string | null
  /** Cumulative amount the caller has signed for and the server accepted (raw 6-decimal units). */
  paid: bigint
  ratePerSecond: bigint
  blockSeconds: number
  /** The locked budget (raw units): the caller's own terms, or what the caller locked for the callee. */
  budget: bigint
  /** State of the audio connection, for the connection indicator. */
  connection: RTCPeerConnectionState | 'none'
  /** Caller: a payment is waiting for the wallet signature. */
  awaitingSignature: boolean
  /** Callee: the server asked for a payment that has not arrived yet. */
  awaitingPayment: boolean
}

interface Terms {
  callId: string
  escrow: Address
  salt: Hex
  payee: Address
  budget: string
  expiry: number
  ratePerSecond: string
  blockSeconds: number
}

const STOPPED = ['ENDING', 'DECLINED', 'MISSED', 'CANCELLED', 'FAILED', 'EXPIRED']

type ServerMessage =
  | { t: 'call.ring'; callId: string; from: string; ratePerSecond: string; blockSeconds: number; budget: string }
  | {
      t: 'call.state'
      callId: string
      state: string
      to?: string
      reason?: string
      seconds?: number
      amount?: string
      iceServers?: RTCIceServer[]
      blockSeconds?: number
      blocksPaid?: number
      paid?: string
      budget?: string
      awaitingPayment?: boolean
    }
  | { t: 'tick'; callId: string; seq: number; due: string }
  | { t: 'rtc.offer'; callId: string; sdp: string }
  | { t: 'rtc.answer'; callId: string; sdp: string }
  | { t: 'rtc.ice'; callId: string; candidate: RTCIceCandidateInit }
  | { t: 'error'; code: string }

const INITIAL: CallState = {
  phase: 'offline',
  role: null,
  callId: null,
  peer: null,
  seconds: 0,
  muted: false,
  notice: null,
  step: null,
  paid: 0n,
  ratePerSecond: 0n,
  blockSeconds: 5,
  budget: 0n,
  connection: 'none',
  awaitingSignature: false,
  awaitingPayment: false,
}

const REASONS: Record<string, string> = {
  hangup: 'The call ended.',
  canceled: 'The call was canceled.',
  declined: 'The call was declined.',
  no_answer: 'No answer.',
  heartbeat_lost: 'The other person lost connection.',
  callee_offline: 'That person went offline.',
  callee_busy: 'That person is on another call.',
  connect_timeout: 'The audio connection could not be established.',
  payment_missed: 'The call ended because payments were not received in time.',
  budget_exhausted: 'The call ended because the budget was used up.',
  expiry: 'The call reached its time limit.',
  lock_timeout: 'The call timed out waiting for the budget lock.',
  server_restart: 'The call ended because the server restarted.',
}

const ERRORS: Record<string, string> = {
  'invalid-state': 'That action is not available right now.',
  'bad-signature': 'The payment signature was rejected.',
  'wrong-amount': 'The payment amount did not match what was requested.',
}

function wsUrl(): string {
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${scheme}://${window.location.host}/api/ws`
}

const isRejection = (e: unknown) => {
  const m = e instanceof Error ? e.message.toLowerCase() : ''
  return m.includes('user rejected') || m.includes('user denied')
}

/** `onSessionEnded` runs when the server says the session is over (expired or signed out elsewhere). */
export function useCall(enabled: boolean, onSessionEnded?: () => void) {
  const { address } = useAccount()
  const publicClient = usePublicClient({ chainId: CHAIN_ID })
  const { writeContractAsync } = useWriteContract()
  const { signTypedData } = useSignTypedData()

  const [state, setState] = useState<CallState>(INITIAL)
  /** Optional relay-only mode: peers never see each other's IP address (needs a relay server). */
  const [relayOnly, setRelayOnlyState] = useState(() => readStored('calls.relayOnly'))
  const relayOnlyRef = useRef(relayOnly)
  const setRelayOnly = useCallback((on: boolean) => {
    relayOnlyRef.current = on
    setRelayOnlyState(on)
    writeStored('calls.relayOnly', on)
  }, [])
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const pcRef = useRef<RTCPeerConnection | null>(null)
  const localRef = useRef<MediaStream | null>(null)
  const callIdRef = useRef<string | null>(null)
  const roleRef = useRef<'caller' | 'callee' | null>(null)
  const termsRef = useRef<Terms | null>(null)
  const lastPaidRef = useRef(0)
  const activeAtRef = useRef<number | null>(null)
  const mediaSentRef = useRef(false)
  /** True from pressing Call until the lock is verified and the callee rings: Cancel is still possible. */
  const preparingRef = useRef(false)
  /** Bumped by every new attempt, cancel and teardown: an older flow that wakes up sees it is stale and stops. */
  const attemptRef = useRef(0)
  const acceptingRef = useRef(false)
  const onSessionEndedRef = useRef(onSessionEnded)
  const pendingIce = useRef<RTCIceCandidateInit[]>([])
  const iceServersRef = useRef<RTCIceServer[]>([])
  const handlerRef = useRef<(m: ServerMessage) => Promise<void>>(() => Promise.resolve())

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload))
  }, [])

  const teardown = useCallback(() => {
    pcRef.current?.close()
    pcRef.current = null
    localRef.current?.getTracks().forEach((t) => t.stop())
    localRef.current = null
    pendingIce.current = []
    callIdRef.current = null
    roleRef.current = null
    termsRef.current = null
    lastPaidRef.current = 0
    activeAtRef.current = null
    mediaSentRef.current = false
    preparingRef.current = false
    acceptingRef.current = false
    attemptRef.current += 1
    setRemoteStream(null)
  }, [])

  /** Opens the microphone. A flow that went stale while the browser prompt was open gets nothing, and the stream is released. */
  const getMic = useCallback(async (isStale: () => boolean = () => false) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
    if (isStale()) {
      stream.getTracks().forEach((t) => t.stop())
      throw new Error('stale')
    }
    localRef.current?.getTracks().forEach((t) => t.stop()) // never leave an earlier stream running
    localRef.current = stream
    return stream
  }, [])

  const createPeer = useCallback(
    (callId: string) => {
      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceTransportPolicy: relayOnlyRef.current ? 'relay' : 'all',
      })
      const local = localRef.current
      local?.getTracks().forEach((t) => pc.addTrack(t, local))
      pc.onicecandidate = (e) => {
        if (e.candidate) send({ t: 'rtc.ice', callId, candidate: e.candidate.toJSON() })
      }
      pc.ontrack = (e) => setRemoteStream(e.streams[0] ?? new MediaStream([e.track]))
      pc.onconnectionstatechange = () => {
        setState((s) => ({ ...s, connection: pc.connectionState }))
        if (pc.connectionState === 'connected' && !mediaSentRef.current) {
          mediaSentRef.current = true
          send({ t: 'media.connected', callId })
        }
      }
      pcRef.current = pc
      return pc
    },
    [send],
  )

  const flushIce = useCallback(async () => {
    const pc = pcRef.current
    if (!pc?.remoteDescription) return
    const queued = pendingIce.current
    pendingIce.current = []
    for (const c of queued) await pc.addIceCandidate(c).catch(() => undefined)
  }, [])

  const reset = useCallback(
    (notice: string | null) => {
      teardown()
      setState({ ...INITIAL, phase: 'idle', notice })
    },
    [teardown],
  )

  const handler = async (msg: ServerMessage) => {
    switch (msg.t) {
      case 'call.ring':
        callIdRef.current = msg.callId
        roleRef.current = 'callee'
        setState((s) => ({
          ...s,
          phase: 'incoming',
          role: 'callee',
          callId: msg.callId,
          peer: msg.from,
          ratePerSecond: BigInt(msg.ratePerSecond),
          blockSeconds: msg.blockSeconds,
          budget: BigInt(msg.budget),
          notice: null,
        }))
        return
      case 'call.state': {
        if (msg.callId !== callIdRef.current) return
        if (STOPPED.includes(msg.state)) {
          const failed = msg.reason?.startsWith('lock_failed')
          reset(
            failed
              ? 'The budget lock could not be verified, so the call was not placed. Your budget stays refundable.'
              : (REASONS[msg.reason ?? ''] ?? 'The call ended.'),
          )
          return
        }
        if (msg.state === 'RINGING') {
          preparingRef.current = false
          setState((s) => ({ ...s, phase: 'calling', peer: msg.to ?? s.peer, step: null, notice: null }))
        } else if (msg.state === 'CONNECTING') {
          iceServersRef.current = msg.iceServers ?? []
          // Relay-only never falls back to a direct path: without a relay server the call is ended instead.
          const hasRelay = iceServersRef.current.some((x) => [x.urls].flat().some((u) => u.startsWith('turn')))
          if (relayOnlyRef.current && !hasRelay) {
            send({ t: 'call.end', callId: msg.callId })
            reset('Relay-only mode needs a relay server, which is not set up here. The call was ended before any connection.')
            return
          }
          setState((s) => ({ ...s, phase: 'connecting', blockSeconds: msg.blockSeconds ?? s.blockSeconds }))
          const pc = createPeer(msg.callId)
          if (roleRef.current === 'caller') {
            const offer = await pc.createOffer()
            await pc.setLocalDescription(offer)
            send({ t: 'rtc.offer', callId: msg.callId, sdp: offer.sdp })
          }
        } else if (msg.state === 'ACTIVE') {
          if (activeAtRef.current === null) activeAtRef.current = performance.now()
          if (msg.blocksPaid !== undefined) lastPaidRef.current = Math.max(lastPaidRef.current, msg.blocksPaid)
          setState((s) => ({
            ...s,
            phase: 'in-call',
            blockSeconds: msg.blockSeconds ?? s.blockSeconds,
            paid: msg.paid !== undefined ? BigInt(msg.paid) : s.paid,
            budget: msg.budget !== undefined ? BigInt(msg.budget) : s.budget,
            awaitingPayment: msg.awaitingPayment ?? s.awaitingPayment,
          }))
        }
        return
      }
      case 'tick': {
        // The server asks for the voucher of block `seq`. Only sign what the agreed terms allow.
        const terms = termsRef.current
        if (!terms || msg.callId !== callIdRef.current || !address) return
        const checkTerms: VoucherTerms = {
          ratePerSecond: BigInt(terms.ratePerSecond),
          blockSeconds: terms.blockSeconds,
          budget: BigInt(terms.budget),
        }
        const elapsed = activeAtRef.current === null ? 0 : (performance.now() - activeAtRef.current) / 1000
        const problem = checkVoucherRequest(checkTerms, msg, {
          lastPaidSeq: lastPaidRef.current,
          elapsedSeconds: elapsed,
        })
        if (problem) {
          send({ t: 'call.end', callId: msg.callId })
          return
        }
        setState((s) => ({ ...s, awaitingSignature: true }))
        try {
          const sessionId = deriveSessionId(address, terms.salt)
          // Payments sign without a confirmation screen (the amount was already checked above and only
          // ever equals rate x block x number). Transactions keep Privy's screen.
          const typed = voucherTypedData(terms.escrow, sessionId, BigInt(msg.due))
          const { signature: sig } = await signTypedData(
            {
              domain: typed.domain,
              types: {
                EIP712Domain: [...getTypesForEIP712Domain({ domain: typed.domain })],
                Voucher: [...typed.types.Voucher],
              },
              primaryType: typed.primaryType,
              message: { sessionId: typed.message.sessionId, cumulativeAmount: msg.due },
            },
            { address, uiOptions: { showWalletUIs: false } },
          )
          send({ t: 'voucher', callId: msg.callId, seq: msg.seq, cumulative: msg.due, sig })
        } catch {
          send({ t: 'call.end', callId: msg.callId })
        } finally {
          setState((s) => ({ ...s, awaitingSignature: false }))
        }
        return
      }
      case 'rtc.offer':
      case 'rtc.answer': {
        const pc = pcRef.current
        if (!pc || msg.callId !== callIdRef.current) return
        await pc.setRemoteDescription({ type: msg.t === 'rtc.offer' ? 'offer' : 'answer', sdp: msg.sdp })
        if (msg.t === 'rtc.offer') {
          const answer = await pc.createAnswer()
          await pc.setLocalDescription(answer)
          send({ t: 'rtc.answer', callId: msg.callId, sdp: answer.sdp })
        }
        await flushIce()
        return
      }
      case 'rtc.ice': {
        if (msg.callId !== callIdRef.current) return
        const pc = pcRef.current
        if (pc?.remoteDescription) await pc.addIceCandidate(msg.candidate).catch(() => undefined)
        else pendingIce.current.push(msg.candidate)
        return
      }
      case 'error':
        if (!callIdRef.current) {
          localRef.current?.getTracks().forEach((t) => t.stop())
          localRef.current = null
        }
        setState((s) => ({ ...s, notice: ERRORS[msg.code] ?? 'Something went wrong.' }))
        return
    }
  }

  // Always points at the newest closure, so the socket effect does not re-run on every render.
  useEffect(() => {
    handlerRef.current = handler
    onSessionEndedRef.current = onSessionEnded
  })

  // Display clock: counts from the moment the server said ACTIVE. Billing never reads this.
  useEffect(() => {
    if (state.phase !== 'in-call') return
    const id = setInterval(() => {
      if (activeAtRef.current !== null) {
        const secs = Math.floor((performance.now() - activeAtRef.current) / 1000)
        setState((s) => (s.seconds === secs ? s : { ...s, seconds: secs }))
      }
    }, 500)
    return () => clearInterval(id)
  }, [state.phase])

  useEffect(() => {
    if (!enabled) return
    let closedByUs = false
    let retry: ReturnType<typeof setTimeout> | undefined

    // The socket handshake can arrive without an Origin header (some edges drop it), so each
    // attempt first asks for a one-time ticket over the origin-checked API and sends it as a subprotocol.
    const connect = () => {
      api<{ ticket: string }>('/ws-ticket', { method: 'POST' }).then(
        ({ ticket }) => {
          if (!closedByUs) open(ticket)
        },
        (err) => {
          if (closedByUs) return
          if (err instanceof ApiError && err.status === 401) onSessionEndedRef.current?.()
          else retry = setTimeout(connect, 2000)
        },
      )
    }

    const open = (ticket: string) => {
      const ws = new WebSocket(wsUrl(), [`ticket.${ticket}`])
      wsRef.current = ws
      ws.onmessage = (e) => {
        try {
          void handlerRef.current(JSON.parse(String(e.data)) as ServerMessage).catch(() => undefined)
        } catch {
          /* ignore malformed frames */
        }
      }
      let opened = false
      ws.onopen = () => {
        opened = true
        setState((s) => (s.phase === 'offline' ? { ...s, phase: 'idle', notice: null } : s))
      }
      ws.onclose = (e) => {
        // A late close from an older socket must not tear down the call on the newer one.
        if (closedByUs || wsRef.current !== ws) return
        wsRef.current = null
        teardown()
        // 4401: the session ended on the server. A socket refused before it opened may mean the same.
        if (e.code === 4401) {
          setState({ ...INITIAL, notice: 'Your session ended. Sign in again to keep calling.' })
          onSessionEndedRef.current?.()
          return
        }
        const replaced = e.code === 4001
        setState({ ...INITIAL, notice: replaced ? 'You signed in somewhere else.' : 'Connection lost. Reconnecting...' })
        if (replaced) return
        if (!opened) {
          // Refused at the door: ask the API whether the session is still valid before trying again.
          api('/me').then(
            () => (retry = setTimeout(connect, 2000)),
            (err) => {
              if (err instanceof ApiError && err.status === 401) onSessionEndedRef.current?.()
              else retry = setTimeout(connect, 2000)
            },
          )
          return
        }
        retry = setTimeout(connect, 2000)
      }
    }
    connect()

    return () => {
      closedByUs = true
      clearTimeout(retry)
      wsRef.current?.close()
      wsRef.current = null
      teardown()
      setState(INITIAL)
    }
  }, [enabled, teardown])

  /** Spec steps 2-3: create the call, lock the exact budget on chain, report the transaction. */
  const startCall = useCallback(
    async (payee: string, budgetRaw: bigint, ratePerSecond: bigint) => {
      if (!address || !publicClient) return
      const attempt = (attemptRef.current += 1)
      const stale = () => attemptRef.current !== attempt
      preparingRef.current = true
      setState((s) => ({ ...s, phase: 'preparing', role: 'caller', step: 'Checking microphone', notice: null }))
      try {
        await getMic(stale)
      } catch {
        if (stale()) return
        return reset('Microphone access is needed to make a call.')
      }
      let terms: Terms | null = null
      try {
        setState((s) => ({ ...s, step: 'Setting up the call' }))
        terms = await api<Terms>('/calls', { method: 'POST', body: JSON.stringify({ payee, budget: budgetRaw.toString(), ratePerSecond: ratePerSecond.toString() }) })
        if (stale()) {
          send({ t: 'call.cancel', callId: terms.callId })
          return
        }
        callIdRef.current = terms.callId
        roleRef.current = 'caller'
        termsRef.current = terms
        iceServersRef.current = []
        setState((s) => ({
          ...s,
          callId: terms!.callId,
          peer: payee,
          ratePerSecond: BigInt(terms!.ratePerSecond),
          blockSeconds: terms!.blockSeconds,
          budget: BigInt(terms!.budget),
        }))

        const budget = BigInt(terms.budget)
        const allowance = await publicClient.readContract({
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'allowance',
          args: [address, terms.escrow],
        })
        if (stale()) return
        if (allowance < budget) {
          setState((s) => ({ ...s, step: 'Approve the exact budget in your wallet' }))
          // Exact amount only, never an unlimited allowance (R11).
          const approveHash = await writeContractAsync({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'approve',
            args: [terms.escrow, budget],
            chainId: CHAIN_ID,
          })
          await publicClient.waitForTransactionReceipt({ hash: approveHash })
        }
        if (stale()) return
        setState((s) => ({ ...s, step: 'Lock the budget in your wallet' }))
        const lockHash = await writeContractAsync({
          address: terms.escrow,
          abi: callEscrowAbi,
          functionName: 'openSession',
          args: [terms.salt, terms.payee, budget, BigInt(terms.expiry)],
          chainId: CHAIN_ID,
        })
        // Cancelled while the wallet was open: the lock is not reported. If it was sent, the
        // worker refunds it because the session id is derived from the payer and salt.
        if (stale()) return
        setState((s) => ({ ...s, step: 'Waiting for the lock to be confirmed' }))
        await api(`/calls/${terms.callId}/lock`, { method: 'POST', body: JSON.stringify({ txHash: lockHash }) })
      } catch (e) {
        if (stale()) return // the person already pressed Cancel and the screen was reset
        if (terms) send({ t: 'call.cancel', callId: terms.callId })
        reset(
          isRejection(e)
            ? 'Cancelled before the budget was locked.'
            : e instanceof ApiError
              ? apiMessage(e)
              : 'The budget could not be locked. Please try again.',
        )
      }
    },
    [address, publicClient, getMic, reset, send, writeContractAsync],
  )

  const accept = useCallback(async () => {
    const callId = callIdRef.current
    if (!callId || acceptingRef.current) return
    acceptingRef.current = true
    try {
      // If the call ended while the browser's microphone prompt was open, the stream is dropped.
      await getMic(() => callIdRef.current !== callId)
    } catch {
      acceptingRef.current = false
      if (callIdRef.current !== callId) return
      send({ t: 'call.decline', callId })
      setState((s) => ({ ...s, notice: 'Microphone access is needed to answer.' }))
      return
    }
    send({ t: 'call.accept', callId })
  }, [getMic, send])

  const decline = useCallback(() => {
    if (callIdRef.current) send({ t: 'call.decline', callId: callIdRef.current })
  }, [send])

  /** Cancel before the call connects, end once it has. */
  const hangup = useCallback(() => {
    const callId = callIdRef.current
    if (preparingRef.current) {
      attemptRef.current += 1 // invalidates the flow that is still waiting on the wallet or the network
      if (callId) send({ t: 'call.cancel', callId })
      reset('Cancelled before the call was placed.')
      return
    }
    if (!callId) return
    const connected = pcRef.current !== null || activeAtRef.current !== null
    send({ t: connected ? 'call.end' : 'call.cancel', callId })
  }, [send, reset])

  const toggleMute = useCallback(() => {
    setState((s) => {
      const muted = !s.muted
      localRef.current?.getAudioTracks().forEach((t) => (t.enabled = !muted))
      return { ...s, muted }
    })
  }, [])

  return { state, remoteStream, startCall, accept, decline, hangup, toggleMute, relayOnly, setRelayOnly }
}
