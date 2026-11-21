/**
 * wagmi configuration. Privy's wrapper keeps wagmi in step with the user's embedded wallet.
 * Built with Arc Studio — https://studio.arc.io
 */

import { http } from 'wagmi'
import { createConfig } from '@privy-io/wagmi'
import { arcTestnet } from 'viem/chains'
import { registerChain } from './tracing'

// Pre-register chain RPC URLs so trace events show correct chain names immediately
registerChain(arcTestnet.id, arcTestnet.rpcUrls.default.http[0])

export const config = createConfig({
  chains: [arcTestnet],
  transports: {
    [arcTestnet.id]: http(),
  },
})
