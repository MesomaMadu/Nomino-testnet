import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { OnboardingPage } from '@/components/OnboardingPage'
import { OnboardingCard } from '@/components/OnboardingCard'
import { ProfileCard } from '@/components/ProfileCard'
import { DeviceTestCard } from '@/components/DeviceTestCard'
import { CallSheet } from '@/components/CallSheet'
import { CallsTab } from '@/components/CallsTab'
import { HomeTab } from '@/components/HomeTab'
import { RemoteAudio } from '@/components/RemoteAudio'
import { WalletTab } from '@/components/WalletTab'
import { useAuth } from '@/hooks/useAuth'
import { useCall } from '@/hooks/useCall'
import { useInstall } from '@/hooks/useInstall'
import { ApiError, useMe } from '@/lib/api'
import { CHAIN_ID } from '@/lib/escrow'
import { BottomNav, type Tab } from '@/ui/kit'
import { SheetPresence, Slides } from '@/ui/motion'

const TAB_ORDER: Record<Tab, number> = { home: 0, calls: 1, wallet: 2 }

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

  const [tab, setTab] = useState<Tab>('home')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetKey, setSheetKey] = useState(0)
  const [dialHandle, setDialHandle] = useState('')
  // The call the person minimised (by id), so the flag lapses by itself when that call ends.
  const [minimizedCall, setMinimizedCall] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const { phase } = call.state
  const inCall = phase !== 'idle' && phase !== 'offline'
  const minimized = inCall && minimizedCall !== null && minimizedCall === (call.state.callId ?? 'pending')

  function changeTab(next: Tab) {
    window.scrollTo({ top: 0 })
    setTab(next)
  }

  function openSheet(handle = '') {
    if (!active) {
      changeTab('wallet') // the wallet tab explains and fixes a wrong network
      return
    }
    setDialHandle(handle)
    setSheetKey((k) => k + 1)
    setSheetOpen(true)
  }

  const showSheet = active && ((inCall && !minimized) || sheetOpen)
  const lockedRaw = inCall && call.state.role === 'caller' ? call.state.budget : 0n

  return (
    <>
      <RemoteAudio stream={call.remoteStream} />

      {!setupDone && <OnboardingPage auth={auth} />}

      <SheetPresence show={setupDone && showSheet} id="call-sheet">
        <CallSheet
          key={sheetKey}
          call={call}
          initialHandle={dialHandle}
          onClose={() => setSheetOpen(false)}
          onStarted={() => setSheetOpen(false)}
          onMinimize={() => setMinimizedCall(call.state.callId ?? 'pending')}
        />
      </SheetPresence>

      {setupDone && (
        <>
          <Slides id={tab} order={TAB_ORDER[tab]}>
            {tab === 'home' && (
              <HomeTab
                handle={auth.user?.handle ? `@${auth.user.handle}` : ''}
                lockedRaw={lockedRaw}
                live={inCall && call.state.role ? { peer: call.state.peer ?? '', seconds: call.state.seconds } : null}
                onOpenCall={() => setMinimizedCall(null)}
                onCallHandle={openSheet}
                onMenu={() => setMenuOpen((o) => !o)}
                menu={
                  menuOpen && (
                    <>
                      <button type="button" aria-label="Close menu" className="fixed inset-0 z-20 cursor-default" onClick={() => setMenuOpen(false)} />
                      <div className="absolute left-5 top-[76px] z-30 w-56 rounded-card bg-white p-2 shadow-nav">
                        {canInstall && (
                          <button
                            type="button"
                            className="block h-11 w-full rounded-xl px-3 text-left text-[15px] font-medium hover:bg-canvas"
                            onClick={() => {
                              setMenuOpen(false)
                              void install()
                            }}
                          >
                            Install app
                          </button>
                        )}
                        <button
                          type="button"
                          className="block h-11 w-full rounded-xl px-3 text-left text-[15px] font-medium text-bad hover:bg-canvas"
                          onClick={() => {
                            setMenuOpen(false)
                            void auth.signOut()
                          }}
                        >
                          Sign out
                        </button>
                      </div>
                    </>
                  )
                }
              >
                {!walletMatches && (
                  <p className="card p-4 text-sm text-bad">The wallet in this browser is not the one linked to your account. Reload the page, or sign out and in again.</p>
                )}
                {(phase === 'idle' || phase === 'offline' || !active) && <OnboardingCard connected={walletMatches} onArcTestnet={chainId === CHAIN_ID} signedIn={setupDone} />}
                {active && phase === 'idle' && <ProfileCard />}
                {active && phase === 'idle' && <DeviceTestCard />}
              </HomeTab>
            )}
            {tab === 'calls' && <CallsTab />}
            {tab === 'wallet' && <WalletTab lockedRaw={lockedRaw} inCall={inCall} />}
          </Slides>
          <BottomNav tab={tab} onTab={changeTab} onNewCall={() => (inCall ? setMinimizedCall(null) : openSheet())} />
        </>
      )}
    </>
  )
}
