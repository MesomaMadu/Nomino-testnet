import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, useMe } from '@/lib/api'
import { parseAmount } from '@/onchain-money'
import { CHAIN_ID, MAX_BUDGET, MIN_BUDGET } from '@/lib/escrow'
import { durationLabel, rateLabel, usdc } from '@/lib/format'
import { setFlag, useFlag } from '@/lib/flags'
import type { useCall } from '@/hooks/useCall'

/**
 * The "new call" form: who, how much, and whether the call can start. Shared by the app's sheet and the web version's
 * dialog; they differ only in how they draw it.
 */

interface Profile {
  handle: string
  ratePerSecond: string
  available: boolean
}

export interface CallTarget {
  name: string
  sub: string
  available: boolean
  rate: string
  perMinute: string
}

export interface CallForm {
  handle: string
  setHandle: (h: string) => void
  target: CallTarget | null
  budget: string
  setBudget: (v: string) => void
  budgetError: string | null
  chips: string[]
  lasts: string | null
  blockSeconds: number
  ringSeconds: number
  relayOnly: boolean
  setRelayOnly: (v: boolean) => void
  ack: boolean
  setAck: (v: boolean) => void
  secure: boolean
  escrowReady: boolean
  canStart: boolean
  start: () => void
  /** Clears the form for a new call, optionally with someone already filled in. */
  reset: (handle: string) => void
}

export function useCallForm(call: ReturnType<typeof useCall>, initialHandle: string, onStarted: () => void): CallForm {
  const { startCall } = call
  const { data: me } = useMe()
  const cfg = me?.platform
  const [handle, setHandle] = useState(initialHandle)
  const [budget, setBudget] = useState('')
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
  const block = cfg?.blockSeconds ?? call.state.blockSeconds
  // The budget must cover at least a few blocks at the callee's rate (server rule).
  const floor = profile ? BigInt(profile.ratePerSecond) * BigInt(block) * BigInt(cfg?.minBudgetBlocks ?? 2) : 0n
  const budgetOk = budgetRaw !== null && budgetRaw >= MIN_BUDGET && budgetRaw <= MAX_BUDGET && budgetRaw >= floor
  const canStart = call.state.phase === 'idle' && secure && ack && Boolean(cfg?.escrow) && budgetOk && profile?.available === true

  const rate = profile ? BigInt(profile.ratePerSecond) : null
  return {
    handle,
    setHandle,
    target:
      handleOk && profile && rate !== null
        ? {
            name: `@${profile.handle}`,
            sub: profile.available ? 'Taking calls' : 'Not taking calls',
            available: profile.available,
            rate: rateLabel(rate),
            perMinute: usdc(rate * 60n, 4),
          }
        : null,
    budget,
    setBudget,
    budgetError:
      budget && !budgetOk
        ? `Budget must be between ${usdc(floor > MIN_BUDGET ? floor : MIN_BUDGET, 2)} and ${usdc(MAX_BUDGET, 0)} USDC${profile ? ' for this person' : ''}.`
        : null,
    chips: ['5', '10', '20'].filter((c) => BigInt(c) * 1_000_000n >= MIN_BUDGET && BigInt(c) * 1_000_000n <= MAX_BUDGET),
    lasts: rate && rate > 0n && budgetRaw && budgetOk ? durationLabel(Number(budgetRaw / rate)) : null,
    blockSeconds: block,
    ringSeconds: cfg?.ringTimeoutSeconds ?? 30,
    relayOnly: call.relayOnly,
    setRelayOnly: call.setRelayOnly,
    ack,
    setAck: (v) => setFlag('billingAck', v),
    secure,
    escrowReady: !cfg || Boolean(cfg.escrow),
    canStart,
    reset: (h) => {
      setHandle(h)
      setBudget('')
    },
    start: () => {
      if (budgetRaw === null || !profile) return
      void startCall(handle, budgetRaw, BigInt(profile.ratePerSecond))
      onStarted()
    },
  }
}
