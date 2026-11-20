import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { useWriteContract } from 'wagmi'
import { EscrowFacts } from '@/components/EscrowFacts'
import { api, useMe } from '@/lib/api'
import { callEscrowAbi } from '@/abi/callEscrow'
import { CHAIN_ID } from '@/lib/escrow'
import { GRACE_SECONDS } from '@shared/voucher'
import { buildTxExplorerUrl } from '@/onchain-facts'
import { Amount, usdcDecimalsFor } from '@/onchain-money'

interface CallRow {
  id: string
  role: 'payer' | 'payee'
  counterparty: string
  state: string
  endReason: string | null
  createdAt: string
  seconds: number
  amount: string
  claimTx: string | null
  finalizeTx: string | null
  lockTx: string | null
  sessionId: `0x${string}`
  chainExpiry: number
}

const short = (a: string) => (a.startsWith('0x') ? `${a.slice(0, 6)}...${a.slice(-4)}` : a)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export function HistoryCard() {
  const { data: me } = useMe()
  const { writeContractAsync, isPending } = useWriteContract()
  const escrow = (me?.platform.escrow ?? null) as `0x${string}` | null
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [])

  /** Escape hatch: when settlement never happened, the payer can take the budget back after expiry + grace. */
  async function reclaim(c: CallRow) {
    if (!escrow) return
    try {
      await writeContractAsync({ address: escrow, abi: callEscrowAbi, functionName: 'reclaim', args: [c.sessionId], chainId: CHAIN_ID })
      toast.success('Reclaim sent. Your budget returns once it confirms.')
    } catch {
      toast.error('The reclaim was not sent.')
    }
  }

  const { data } = useQuery({
    queryKey: ['history'],
    queryFn: () => api<{ calls: CallRow[] }>('/calls'),
    refetchInterval: 6000,
  })
  const calls = data?.calls ?? []

  return (
    <section className="card p-6">
      <h2 className="display text-xl font-semibold">History</h2>
      {calls.some((c) => c.role === 'payer' && c.state !== 'SETTLED' && now / 1000 > c.chainExpiry + GRACE_SECONDS) && (
        <EscrowFacts action="Reclaim sends reclaim(sessionId) to the escrow contract and returns the unclaimed part of your budget to you." />
      )}
      {calls.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--muted)]">Your calls will show up here.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--border)]">
          {calls.map((c) => {
            const tx = c.finalizeTx ?? c.claimTx
            return (
              <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {c.role === 'payer' ? 'Called' : 'Received from'} {short(c.counterparty)}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {clock(c.seconds)} · {c.state === 'SETTLED' ? 'Settled' : c.state.toLowerCase()}
                    {c.endReason && c.state === 'SETTLED' ? ` · ${c.endReason.split(':')[0].replace(/_/g, ' ')}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-right">
                  <span className="text-sm tabular-nums">
                    {c.role === 'payer' ? '-' : '+'}
                    {Amount.fromRaw(BigInt(c.amount), usdcDecimalsFor(CHAIN_ID)).toFixed(4)}
                  </span>
                  {c.role === 'payer' && c.state !== 'SETTLED' && now / 1000 > c.chainExpiry + GRACE_SECONDS && (
                    <button type="button" className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-medium hover:bg-black/5 disabled:opacity-50" disabled={isPending} onClick={() => void reclaim(c)}>
                      Reclaim budget
                    </button>
                  )}
                  {tx && (
                    <a href={buildTxExplorerUrl(CHAIN_ID, tx)} target="_blank" rel="noopener noreferrer" aria-label="View settlement on explorer">
                      <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
