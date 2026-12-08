import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useWriteContract } from 'wagmi'
import { EscrowFacts } from '@/components/EscrowFacts'
import { useMe } from '@/lib/api'
import { callEscrowAbi } from '@/abi/callEscrow'
import { CHAIN_ID } from '@/lib/escrow'
import { GRACE_SECONDS } from '@shared/voucher'
import { buildTxExplorerUrl } from '@/onchain-facts'
import { isMissed, useHistory, type CallRow } from '@/lib/history'
import { mmss, money, shortAddr, whenLabel } from '@/lib/format'
import { CallsView, type CallFilter, type CallRowView } from '@/ui/app-screens'

export function CallsTab() {
  const { data: me } = useMe()
  const { data } = useHistory()
  const { writeContractAsync, isPending } = useWriteContract()
  const escrow = (me?.platform.escrow ?? null) as `0x${string}` | null
  const [filter, setFilter] = useState<CallFilter>('all')
  const [query, setQuery] = useState('')
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [])

  const calls = data?.calls ?? []
  const reclaimable = (c: CallRow) => c.role === 'payer' && c.state !== 'SETTLED' && now / 1000 > c.chainExpiry + GRACE_SECONDS

  /** Escape hatch: when settlement never happened, the payer can take the budget back after expiry + grace. */
  async function reclaim(id: string) {
    const c = calls.find((x) => x.id === id)
    if (!c || !escrow) return
    try {
      await writeContractAsync({ address: escrow, abi: callEscrowAbi, functionName: 'reclaim', args: [c.sessionId], chainId: CHAIN_ID })
      toast.success('Reclaim sent. Your budget returns once it confirms.')
    } catch {
      toast.error('The reclaim was not sent.')
    }
  }

  const rows: CallRowView[] = calls
    .map((c): CallRowView => {
      const missed = isMissed(c)
      const kind = missed ? 'missed' : c.role === 'payer' ? 'outgoing' : 'incoming'
      const tx = c.finalizeTx ?? c.claimTx
      const amount = BigInt(c.amount)
      const label = kind === 'outgoing' ? 'Outgoing' : kind === 'incoming' ? 'Incoming' : 'Missed'
      return {
        id: c.id,
        name: shortAddr(c.counterparty),
        when: whenLabel(c.createdAt),
        kind,
        detail: missed ? 'Missed' : `${label} · ${mmss(c.seconds)}${c.state === 'SETTLED' ? '' : ` · ${c.state.toLowerCase()}`}`,
        amount: missed ? 'No charge' : kind === 'incoming' ? `+${money(amount)} USDC` : `${money(amount)} USDC`,
        tone: missed ? 'none' : kind === 'incoming' ? 'earn' : 'pay',
        unsettled: reclaimable(c),
        canReclaim: reclaimable(c),
        explorerUrl: tx ? buildTxExplorerUrl(CHAIN_ID, tx) : null,
      }
    })
    .filter((r) => (filter === 'all' || r.kind === filter) && (!query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase())))

  return (
    <CallsView
      rows={rows}
      filter={filter}
      onFilter={setFilter}
      query={query}
      onQuery={setQuery}
      onReclaim={(id) => void reclaim(id)}
      reclaimBusy={isPending}
      note={
        calls.some(reclaimable) ? (
          <div className="px-5">
            <EscrowFacts action="Reclaim sends reclaim(sessionId) to the escrow contract and returns the unclaimed part of your budget to you." />
          </div>
        ) : null
      }
    />
  )
}
