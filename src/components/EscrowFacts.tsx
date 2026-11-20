import { ExternalLink, ShieldCheck } from 'lucide-react'
import { useMe } from '@/lib/api'
import { CHAIN_ID } from '@/lib/escrow'
import { buildAddressExplorerUrl, requireChain } from '@/onchain-facts'

const short = (a: string) => `${a.slice(0, 8)}...${a.slice(-6)}`

/**
 * Shown next to every action that opens a wallet prompt (spec 10.4): what the prompt is for,
 * which contract it talks to, on which chain, and a link to the contract's source on the explorer.
 */
export function EscrowFacts({ action }: { action: string }) {
  const { data } = useMe()
  const escrow = data?.platform.escrow
  if (!escrow) return null
  const chain = requireChain(CHAIN_ID)
  return (
    <div className="mt-3 rounded-2xl bg-[var(--surface-muted)] p-3 text-xs text-[var(--ink-2)]">
      <p className="flex items-start gap-2">
        <ShieldCheck size={14} className="mt-0.5 shrink-0 text-[var(--success)]" />
        <span className="text-pretty">{action}</span>
      </p>
      <p className="mono mt-2 break-all text-[var(--muted)]" title={escrow}>
        Escrow {short(escrow)} on {chain.name} ({CHAIN_ID})
      </p>
      <a
        className="mt-1 inline-flex items-center gap-1 underline"
        href={`${buildAddressExplorerUrl(CHAIN_ID, escrow)}#code`}
        target="_blank"
        rel="noopener noreferrer"
      >
        View the contract source on the explorer <ExternalLink size={12} />
      </a>
    </div>
  )
}
