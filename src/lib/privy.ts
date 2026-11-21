import type { PrivyClientConfig } from '@privy-io/react-auth'
import { arcTestnet } from 'viem/chains'

/** The Privy app id is public (it ships to the browser); the secret stays on the server. */
export const PRIVY_APP_ID = (import.meta.env.VITE_PRIVY_APP_ID as string | undefined)?.trim() || ''

/**
 * Google is the main sign-in method; an email code is the fallback, because Google refuses to load inside a
 * frame (such as the Studio preview). Wallets are created or imported in the onboarding page, never
 * automatically. Payments are signed silently (a per-signature option on the voucher call), while
 * transactions keep Privy's confirmation screen so the user sees the escrow and the amount.
 */
export const privyConfig: PrivyClientConfig = {
  loginMethods: ['google', 'email'],
  appearance: { theme: 'light', accentColor: '#0b5fff', showWalletLoginFirst: false },
  embeddedWallets: {
    ethereum: { createOnLogin: 'off' },
    showWalletUIs: true,
  },
  defaultChain: arcTestnet,
  supportedChains: [arcTestnet],
}
