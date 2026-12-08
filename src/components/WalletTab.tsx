import { useState } from 'react'
import { useExportWallet } from '@privy-io/react-auth'
import { toast } from 'sonner'
import { useAccount, useSwitchChain } from 'wagmi'
import { CHAIN_ID } from '@/lib/escrow'
import { useUsdcBalance } from '@/lib/balance'
import { isMissed, useHistory } from '@/lib/history'
import { money, shortAddr, usdc, whenLabel } from '@/lib/format'
import { requireChain } from '@/onchain-facts'
import { WalletView, type ActivityRow } from '@/ui/app-screens'

const FAUCET = 'https://faucet.circle.com'

export function WalletTab({ lockedRaw, inCall }: { lockedRaw: bigint; inCall: boolean }) {
  const { address, chainId, isConnected } = useAccount()
  const { switchChain, isPending } = useSwitchChain()
  const { exportWallet } = useExportWallet()
  const { data: balance, isLoading } = useUsdcBalance()
  const { data } = useHistory()
  const [copied, setCopied] = useState(false)

  async function copy() {
    if (!address) return
    await navigator.clipboard.writeText(address).catch(() => undefined)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const activity: ActivityRow[] = (data?.calls ?? [])
    .filter((c) => !isMissed(c))
    .slice(0, 8)
    .map((c) => ({
      id: c.id,
      title: `${c.role === 'payer' ? 'Call with' : 'Call from'} ${shortAddr(c.counterparty)}`,
      when: whenLabel(c.createdAt),
      amount: `${c.role === 'payer' ? '−' : '+'}${money(BigInt(c.amount))}`,
      tone: c.role === 'payer' ? 'pay' : 'earn',
    }))

  return (
    <WalletView
      addressShort={address ? shortAddr(address) : ''}
      copied={copied}
      onCopy={() => void copy()}
      balance={balance !== undefined ? usdc(balance, 2) : isLoading ? '...' : '0.00'}
      network={requireChain(CHAIN_ID).name}
      escrow={usdc(lockedRaw, 2)}
      inCall={inCall}
      activity={activity}
      onAddFunds={() => window.open(FAUCET, '_blank', 'noopener,noreferrer')}
      onReceive={() => {
        void copy()
        toast.success('Address copied. Send Arc Testnet USDC to it.')
      }}
      onExport={() => address && void exportWallet({ address })}
      wrongChain={isConnected && chainId !== CHAIN_ID}
      switching={isPending}
      onSwitch={() => switchChain({ chainId: CHAIN_ID })}
    />
  )
}
