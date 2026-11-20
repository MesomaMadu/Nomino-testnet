import { useEffect } from 'react'
import { PhoneCall } from 'lucide-react'
import { useAccount } from 'wagmi'
import { WalletCard } from '@/components/WalletCard'
import { SignInCard } from '@/components/SignInCard'
import { CallCard } from '@/components/CallCard'
import { ProfileCard } from '@/components/ProfileCard'
import { HistoryCard } from '@/components/HistoryCard'
import { OnboardingCard } from '@/components/OnboardingCard'
import { DeviceTestCard } from '@/components/DeviceTestCard'
import { useAuth } from '@/hooks/useAuth'
import { useCall } from '@/hooks/useCall'
import { ApiError, useMe } from '@/lib/api'
import { CHAIN_ID } from '@/lib/escrow'

export default function App() {
  const { chainId } = useAccount()
  const auth = useAuth()
  const ready = auth.isConnected && chainId === CHAIN_ID
  const active = ready && auth.signedIn
  const { markSignedOut } = auth
  const call = useCall(active, markSignedOut)
  // Another way the session can end: a polled request that comes back 401.
  const { error: meError } = useMe(active)
  useEffect(() => {
    if (meError instanceof ApiError && meError.status === 401) markSignedOut()
  }, [meError, markSignedOut])

  return (
    <div className="min-h-dvh px-4 py-8">
      <main className="mx-auto flex max-w-md flex-col gap-4">
        <header className="flex items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-white">
              <PhoneCall size={18} />
            </div>
            <div>
              <h1 className="display text-2xl font-bold text-balance">calls</h1>
              <p className="text-sm text-[var(--muted)]">Talk by the second. Pay in USDC.</p>
            </div>
          </div>
          {auth.signedIn && (
            <button className="text-sm underline" onClick={() => void auth.signOut()}>
              Sign out
            </button>
          )}
        </header>
        <WalletCard />
        {call.state.phase === 'idle' || call.state.phase === 'offline' || !active ? (
          <OnboardingCard connected={auth.isConnected} onArcTestnet={chainId === CHAIN_ID} signedIn={auth.signedIn} />
        ) : null}
        {ready && !auth.signedIn && <SignInCard auth={auth} />}
        {active && <CallCard call={call} />}
        {active && call.state.phase === 'idle' && <ProfileCard />}
        {active && call.state.phase === 'idle' && <DeviceTestCard />}
        {active && <HistoryCard />}
      </main>
    </div>
  )
}
