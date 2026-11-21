import { useEffect } from 'react'
import { PhoneCall } from 'lucide-react'
import { useAccount } from 'wagmi'
import { WalletCard } from '@/components/WalletCard'
import { OnboardingPage } from '@/components/OnboardingPage'
import { CallCard } from '@/components/CallCard'
import { ProfileCard } from '@/components/ProfileCard'
import { HistoryCard } from '@/components/HistoryCard'
import { OnboardingCard } from '@/components/OnboardingCard'
import { DeviceTestCard } from '@/components/DeviceTestCard'
import { useAuth } from '@/hooks/useAuth'
import { useCall } from '@/hooks/useCall'
import { useInstall } from '@/hooks/useInstall'
import { ApiError, useMe } from '@/lib/api'
import { CHAIN_ID } from '@/lib/escrow'

export default function App() {
  const { address, chainId, isConnected } = useAccount()
  const auth = useAuth()
  // Everything below the sign-in steps needs a username and a wallet that matches the account.
  const walletMatches = Boolean(address && auth.user?.address && address.toLowerCase() === auth.user.address.toLowerCase())
  const setupDone = auth.signedIn && auth.needs === null
  const active = setupDone && isConnected && walletMatches && chainId === CHAIN_ID
  const { markSignedOut } = auth
  const { canInstall, install } = useInstall()
  const call = useCall(active, markSignedOut)
  // Another way the session can end: a polled request that comes back 401.
  // Only while we believe we are signed in: the sign-in query shares this cache entry, so reacting to its 401
  // while signed out would clear the cache again and again.
  const { error: meError } = useMe(auth.signedIn)
  useEffect(() => {
    if (auth.signedIn && meError instanceof ApiError && meError.status === 401) markSignedOut()
  }, [auth.signedIn, meError, markSignedOut])

  return (
    <div className="min-h-dvh px-4 py-8">
      <main className="mx-auto flex max-w-md flex-col gap-4">
        {setupDone && (
          <header className="flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-white">
                <PhoneCall size={18} />
              </div>
              <div>
                <h1 className="display text-2xl font-bold text-balance">calls</h1>
                <p className="text-sm text-[var(--muted)]">@{auth.user?.handle}. Talk by the second. Pay in USDC.</p>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1">
              {canInstall && (
                <button className="rounded-full border px-3 py-1 text-xs" onClick={() => void install()}>
                  Install app
                </button>
              )}
              <button className="text-sm underline" onClick={() => void auth.signOut()}>
                Sign out
              </button>
            </div>
          </header>
        )}

        {!setupDone && <OnboardingPage auth={auth} />}
        {!setupDone && auth.signedIn && (
          <button className="px-1 text-left text-sm underline" onClick={() => void auth.signOut()}>
            Sign out
          </button>
        )}

        {setupDone && <WalletCard />}
        {setupDone && !walletMatches && (
          <p className="card p-4 text-sm text-[var(--danger)]">
            The wallet in this browser is not the one linked to your account. Reload the page, or sign out and in again.
          </p>
        )}
        {setupDone && (call.state.phase === 'idle' || call.state.phase === 'offline' || !active) ? (
          <OnboardingCard connected={walletMatches} onArcTestnet={chainId === CHAIN_ID} signedIn={setupDone} />
        ) : null}
        {active && <CallCard call={call} />}
        {active && call.state.phase === 'idle' && <ProfileCard />}
        {active && call.state.phase === 'idle' && <DeviceTestCard />}
        {active && <HistoryCard />}
      </main>
    </div>
  )
}
