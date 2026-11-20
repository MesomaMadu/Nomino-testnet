import { ConnectKitButton } from 'connectkit'
import { useAccount, useReadContract, useSwitchChain } from 'wagmi'
import { erc20Abi } from 'viem'
import { TokenUSDC } from '@web3icons/react'
import { Amount, usdcDecimalsFor } from '@/onchain-money'
import { CHAIN_ID, USDC_ADDRESS } from '@/lib/escrow'
import { requireChain } from '@/onchain-facts'

export function useUsdcBalance() {
  const { address } = useAccount()
  return useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: CHAIN_ID,
    query: { enabled: Boolean(address), refetchInterval: 5000 },
  })
}

/** Spec 10.1, path A: the values to type into a wallet that does not know Arc Testnet. */
function NetworkDetails() {
  const chain = requireChain(CHAIN_ID)
  const rows: [string, string][] = [
    ['Network name', chain.name],
    ['RPC URL', chain.rpcUrls[0] ?? ''],
    ['Chain ID', String(CHAIN_ID)],
    ['Currency symbol', chain.nativeCurrency.symbol],
    ['Explorer', chain.explorerBase],
  ]
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-[var(--muted)]">Add Arc Testnet to your wallet by hand</summary>
      <p className="mt-2 text-xs text-[var(--muted)] text-pretty">
        Arc Testnet is not in the WalletConnect network list, so some wallets will not find it on their own. Enter these values in your wallet's custom network form.
      </p>
      <dl className="mt-2 divide-y divide-[var(--border)] rounded-2xl bg-[var(--surface-muted)] px-3 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 py-2">
            <dt className="text-[var(--muted)]">{k}</dt>
            <dd className="mono break-all text-right select-all">{v}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export function WalletCard() {
  const { address, chainId, isConnected } = useAccount()
  const { switchChain, isPending } = useSwitchChain()
  const { data: balance, isLoading } = useUsdcBalance()
  const wrongChain = isConnected && chainId !== CHAIN_ID

  const formatted =
    balance !== undefined
      ? Amount.fromRaw(balance, usdcDecimalsFor(CHAIN_ID)).toFixed(2)
      : isLoading
        ? '...'
        : '0.00'

  return (
    <section className="card p-6">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--subtle)]">
          Your USDC balance
        </p>
        <TokenUSDC variant="branded" size={22} />
      </div>
      <p className="display mt-3 text-5xl font-bold tabular-nums">
        {isConnected ? formatted : '--'}
      </p>
      <p className="mt-1 text-sm text-[var(--muted)]">
        {isConnected && address ? 'Arc Testnet, ERC-20 view of your gas and calling balance' : 'Connect a wallet to see your balance'}
      </p>
      <div className="mt-5">
        {wrongChain ? (
          <button
            className="btn-primary"
            disabled={isPending}
            onClick={() => switchChain({ chainId: CHAIN_ID })}
          >
            {isPending ? 'Switching...' : 'Switch to Arc Testnet'}
          </button>
        ) : (
          <ConnectKitButton.Custom>
            {({ isConnected: connected, show, truncatedAddress }) => (
              <button className="btn-primary" onClick={show}>
                {connected ? truncatedAddress : 'Connect wallet'}
              </button>
            )}
          </ConnectKitButton.Custom>
        )}
      </div>
      <NetworkDetails />
    </section>
  )
}
