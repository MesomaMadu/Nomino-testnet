import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { usePublicClient, useWriteContract } from 'wagmi'
import { toast } from 'sonner'
import { callEscrowAbi } from '@/abi/callEscrow'
import { api, apiMessage, useMe } from '@/lib/api'
import { CHAIN_ID } from '@/lib/escrow'
import { Amount, usdcDecimalsFor } from '@/onchain-money'

/** Everything about receiving calls: the rate, registering the settler, and the availability switch. Shared by app and web. */

const perMinute = (rate: string) => Amount.fromRaw(BigInt(rate) * 60n, usdcDecimalsFor(CHAIN_ID)).toFixed(4)
const perSecond = (rate: string) => Amount.fromRaw(BigInt(rate), usdcDecimalsFor(CHAIN_ID)).toFixed(6)

export function useGetPaid() {
  const qc = useQueryClient()
  const { data: me } = useMe()
  const cfg = me?.platform
  const publicClient = usePublicClient({ chainId: CHAIN_ID })
  const { writeContractAsync } = useWriteContract()
  const [draft, setDraft] = useState<{ rate?: string }>({})
  const [busy, setBusy] = useState<'save' | 'settler' | 'toggle' | null>(null)
  const handle = me?.user.handle ?? ''
  const rate = draft.rate ?? me?.user.ratePerSecond ?? ''
  const setRate = (v: string) => setDraft((d) => ({ ...d, rate: v }))

  const refresh = () => qc.invalidateQueries({ queryKey: ['me'] })
  const rateOk = /^[1-9][0-9]{0,12}$/.test(rate)
  const saved = me?.user.ratePerSecond === rate

  async function save() {
    setBusy('save')
    try {
      await api('/me/profile', { method: 'PUT', body: JSON.stringify({ ratePerSecond: rate }) })
      await refresh()
      setDraft({})
      toast.success('Profile saved')
    } catch (e) {
      toast.error(apiMessage(e))
    } finally {
      setBusy(null)
    }
  }

  async function registerSettler() {
    if (!cfg?.escrow || !cfg.settler || !publicClient) return
    setBusy('settler')
    try {
      const hash = await writeContractAsync({
        address: cfg.escrow as `0x${string}`,
        abi: callEscrowAbi,
        functionName: 'setSettler',
        args: [cfg.settler as `0x${string}`],
        chainId: CHAIN_ID,
      })
      await publicClient.waitForTransactionReceipt({ hash })
      await refresh()
      toast.success('Settler registered')
    } catch (e) {
      const m = e instanceof Error ? e.message.toLowerCase() : ''
      if (!m.includes('user rejected') && !m.includes('user denied')) toast.error('The transaction failed. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  async function toggle(available: boolean) {
    setBusy('toggle')
    try {
      await api('/me/profile', { method: 'PUT', body: JSON.stringify({ available }) })
      await refresh()
    } catch (e) {
      toast.error(apiMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return {
    handle,
    rate,
    setRate,
    rateOk,
    saved,
    perSecondText: rateOk ? perSecond(rate) : null,
    perMinuteText: rateOk ? perMinute(rate) : null,
    busy,
    save: () => void save(),
    registerSettler: () => void registerSettler(),
    toggle: (v: boolean) => void toggle(v),
    settlerAddress: cfg?.settler ?? null,
    deployed: Boolean(cfg?.escrow && cfg.settler),
    settlerReady: me?.settlerReady === true,
    available: me?.user.available ?? false,
    /** Availability can only be switched on once a rate and the settler are set. */
    canToggle: Boolean(me?.user.available || (me?.settlerReady && me.user.handle && me.user.ratePerSecond)),
  }
}

export type GetPaid = ReturnType<typeof useGetPaid>
