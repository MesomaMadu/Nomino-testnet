import { createPublicClient, fallback, http, type PublicClient, type Transport } from 'viem'
import { arcTestnet } from 'viem/chains'
import { ARC_TESTNET_CHAIN_ID } from '../config.ts'
import { inc } from '../metrics.ts'

/**
 * Chain access (spec 8.8). The chain definition is viem's built-in Arc Testnet, whose id, native
 * currency (USDC, 18 decimals) and RPC list were checked against spec 2.1 (the diagnostics
 * repeat that check). Reads and writes go through one transport that tries the primary RPC first
 * and falls back to the alternates, with retries.
 *
 * CHAIN_RPC_URL points the server at a local test node; the chain id is verified before use so
 * nothing but Arc Testnet (5042002) is ever accepted (R23).
 */

/** Ordered RPC endpoints: sandbox proxy (when it covers Arc Testnet), then primary and alternates. */
export function rpcUrls(): string[] {
  const override = process.env.CHAIN_RPC_URL
  if (override) return [override]
  const urls: string[] = []
  const base = process.env.RPC_PROXY_BASE_URL
  const chains = (process.env.RPC_PROXY_CHAINS ?? '').split(',')
  if (base && chains.indexOf('Arc_Testnet') !== -1) {
    urls.push(`${base}/api/rpc/Arc_Testnet?_rpc_token=${process.env.RPC_PROXY_TOKEN ?? ''}`)
  }
  urls.push(...arcTestnet.rpcUrls.default.http)
  return urls
}

/** Retry and fallback across every configured endpoint; every outcome is counted for the RPC error rate. */
export function chainTransport(): Transport {
  const transports = rpcUrls().map((url) => http(url, { timeout: 10_000, retryCount: 1, retryDelay: 250 }))
  const base = fallback(transports, { retryCount: 2, rank: false })
  type Counted = { onResponse?: (fn: (r: { status: string }) => void) => void }
  return (args) => {
    const t = base(args)
    ;(t.value as Counted | undefined)?.onResponse?.(({ status }) => inc('rpc_requests_total', { outcome: status }))
    return t
  }
}

let client: PublicClient | undefined
export function chainClient(): PublicClient {
  client ??= createPublicClient({ chain: arcTestnet, transport: chainTransport() }) as PublicClient
  return client
}

/** Refuses to run against any chain other than Arc Testnet. */
export async function assertArcTestnet(): Promise<void> {
  const id = await chainClient().getChainId()
  if (id !== ARC_TESTNET_CHAIN_ID) {
    throw new Error(`RPC reports chain ${id}; only Arc Testnet (${ARC_TESTNET_CHAIN_ID}) is allowed`)
  }
}
