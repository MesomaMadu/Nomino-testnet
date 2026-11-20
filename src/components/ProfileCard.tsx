import { EscrowFacts } from '@/components/EscrowFacts'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { usePublicClient, useWriteContract } from 'wagmi'
import { toast } from 'sonner'
import { Check } from 'lucide-react'
import { callEscrowAbi } from '@/abi/callEscrow'
import { api, apiMessage, useMe } from '@/lib/api'
import { CHAIN_ID } from '@/lib/escrow'
import { Amount, usdcDecimalsFor } from '@/onchain-money'

const perMinute = (rate: string) =>
  Amount.fromRaw(BigInt(rate) * 60n, usdcDecimalsFor(CHAIN_ID)).toFixed(4)
const perSecond = (rate: string) => Amount.fromRaw(BigInt(rate), usdcDecimalsFor(CHAIN_ID)).toFixed(6)

export function ProfileCard() {
  const qc = useQueryClient()
  const { data: me } = useMe()
  const cfg = me?.platform
  const publicClient = usePublicClient({ chainId: CHAIN_ID })
  const { writeContractAsync } = useWriteContract()
  const [draft, setDraft] = useState<{ handle?: string; rate?: string }>({})
  const [busy, setBusy] = useState<'save' | 'settler' | 'toggle' | null>(null)
  const handle = draft.handle ?? me?.user.handle ?? ''
  const rate = draft.rate ?? me?.user.ratePerSecond ?? ''
  const setHandle = (v: string) => setDraft((d) => ({ ...d, handle: v }))
  const setRate = (v: string) => setDraft((d) => ({ ...d, rate: v }))

  const refresh = () => qc.invalidateQueries({ queryKey: ['me'] })
  const rateOk = /^[1-9][0-9]{0,12}$/.test(rate)
  const handleOk = /^[a-zA-Z0-9_]{3,20}$/.test(handle)
  const saved = me?.user.handle === handle.toLowerCase() && me?.user.ratePerSecond === rate

  async function save() {
    setBusy('save')
    try {
      await api('/me/profile', { method: 'PUT', body: JSON.stringify({ handle, ratePerSecond: rate }) })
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

  const deployed = Boolean(cfg?.escrow && cfg.settler)

  return (
    <section className="card p-6">
      <h2 className="display text-xl font-semibold">Get paid for calls</h2>
      <p className="mt-1 text-sm text-[var(--muted)] text-pretty">Set up once to receive calls and earn USDC per second.</p>

      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">1. Handle and rate</p>
      <input
        className="field mt-2"
        placeholder="handle (letters, numbers, underscore)"
        value={handle}
        onChange={(e) => setHandle(e.target.value.trim())}
        aria-label="Handle"
      />
      <input
        className="field mono mt-2 text-sm"
        inputMode="numeric"
        placeholder="rate per second in units (1,000,000 units = 1 USDC; 50 = 0.00005 USDC)"
        value={rate}
        onChange={(e) => setRate(e.target.value.trim())}
        aria-label="Rate per second in units"
      />
      {rateOk && (
        <p className="mt-1 text-xs text-[var(--muted)]">That is {perSecond(rate)} USDC per second, or {perMinute(rate)} USDC per minute.</p>
      )}
      <button className="btn-primary mt-3" disabled={!handleOk || !rateOk || saved || busy !== null} onClick={() => void save()}>
        {saved ? 'Saved' : busy === 'save' ? 'Saving...' : 'Save'}
      </button>

      <p className="mt-5 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">2. Register the settler</p>
      <p className="mt-1 text-sm text-[var(--muted)] text-pretty">
        One transaction that lets the platform's settler wallet finish your calls: it submits your final payment claim and closes the session so the caller's unused budget goes back.
        Claims always pay you. The risk: if the settler's key were ever stolen, it could close a session early, and you would lose any amount you had not yet claimed from that call.
        It can never send your money anywhere else.
      </p>
      {cfg?.settler && (
        <p className="mono mt-2 break-all text-xs text-[var(--muted)]">Settler wallet {cfg.settler}</p>
      )}
      <EscrowFacts action="Your wallet will ask you to send setSettler to the escrow contract with the settler address above." />
      {me?.settlerReady ? (
        <p className="mt-2 inline-flex items-center gap-1 text-sm text-[var(--success)]">
          <Check size={14} /> Registered
        </p>
      ) : (
        <button className="btn-primary mt-2" disabled={!deployed || busy !== null} onClick={() => void registerSettler()}>
          {busy === 'settler' ? 'Confirm in wallet...' : deployed ? 'Register settler' : 'Available once the escrow is deployed'}
        </button>
      )}

      <p className="mt-5 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">3. Availability</p>
      <label className="mt-2 flex min-h-[44px] items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={me?.user.available ?? false}
          disabled={busy !== null || (!me?.user.available && !(me?.settlerReady && me.user.handle && me.user.ratePerSecond))}
          onChange={(e) => void toggle(e.target.checked)}
        />
        Take calls
      </label>
    </section>
  )
}
