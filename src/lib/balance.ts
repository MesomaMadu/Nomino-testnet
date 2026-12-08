import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi } from 'viem'
import { CHAIN_ID, USDC_ADDRESS } from '@/lib/escrow'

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
