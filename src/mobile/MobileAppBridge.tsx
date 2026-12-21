import { useEffect, useRef, useState } from 'react'
import { PrivyProvider, useCreateWallet, useExportWallet, useLoginWithEmail, useLoginWithOAuth, usePrivy, useWallets } from '@privy-io/react-auth'
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { Toaster } from 'sonner'
import { createPublicClient, erc20Abi, http, type Address } from 'viem'
import { arcTestnet } from 'viem/chains'
import { CALL } from '@shared/config/call'
import { RemoteAudio } from '@/components/RemoteAudio'
import { api, apiMessage } from '@/lib/api'
import { isNativeAudioRouteSupported, setSpeakerMode, startCallAudio, stopCallAudio } from '@/lib/audio-route'
import { USDC_ADDRESS } from '@/lib/escrow'
import { privyConfig } from '@/lib/privy'
import { useWebCall } from '@/web/useWebCall'
import type { Account, Contact, Recent } from '@/web/workspace-types'
import { MobileOnboarding } from './MobileOnboarding'
import { MobileWorkspace } from './MobileWorkspace'

const chain = createPublicClient({ chain: arcTestnet, transport: http() })

function MobileClient() {
  const privy = usePrivy()
  const { wallets, ready: walletsReady } = useWallets()
  const { createWallet } = useCreateWallet()
  const { exportWallet } = useExportWallet()
  const { sendCode, loginWithCode } = useLoginWithEmail()
  const { initOAuth } = useLoginWithOAuth()
  const [authError, setAuthError] = useState<string | null>(null)
  const [emailBusy, setEmailBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [nativeHandoffUrl, setNativeHandoffUrl] = useState<string | null>(null)
  const [switchingAccount, setSwitchingAccount] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    const hasOAuthReturn = params.has('privy_oauth_state') || params.has('privy_oauth_code')
    return params.get('switch_account') === '1' && !hasOAuthReturn
  })
  const [nativeHint] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    const hint = params.get('login_hint')?.trim()
    if (hint) {
      sessionStorage.setItem('nomino:native-hint', hint)
      return hint
    }
    return sessionStorage.getItem('nomino:native-hint') || ''
  })
  const [nativeMode] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('native_auth') === '1') {
      sessionStorage.setItem('nomino:native-auth', '1')
      const lab = params.get('lab_state') ?? ''
      if (/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(lab))
        sessionStorage.setItem('nomino:lab-state', lab)
      else if (!params.has('privy_oauth_code')) sessionStorage.removeItem('nomino:lab-state')
      const p = params.get('provider')
      if (p) sessionStorage.setItem('nomino:native-provider', p)
      if (params.get('direct') === '1') sessionStorage.setItem('nomino:native-direct', '1')
      return true
    }
    return sessionStorage.getItem('nomino:native-auth') === '1'
  })
  const [nativeDirect] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('direct') === '1' || sessionStorage.getItem('nomino:native-direct') === '1'
  })
  const nativeOAuthStarted = useRef(false)
  const nativeHandoffStarted = useRef(false)
  const nativeSwitchStarted = useRef(false)
  const qc = useQueryClient()
  const did = privy.user?.id

  const session = useQuery({
    queryKey: ['web-session', did, revision],
    enabled: privy.ready && privy.authenticated && !!did && !switchingAccount,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const accessToken = await privy.getAccessToken()
      if (!accessToken) throw Error('Sign-in expired')
      await api('/auth/privy', { method: 'POST', body: JSON.stringify({ accessToken }) })
      return true
    },
  })

  const account = useQuery({
    queryKey: ['account', did],
    enabled: !!session.data && !switchingAccount,
    queryFn: () => api<Account>('/web/account'),
    retry: false,
  })

  const enabled = privy.ready && privy.authenticated && !!did && !!session.data && !!account.data && !switchingAccount

  // Clear any stale browser Privy session when the native app explicitly requests account selection.
  useEffect(() => {
    if (!nativeMode || !privy.ready || !switchingAccount || nativeSwitchStarted.current) return
    nativeSwitchStarted.current = true
    void (async () => {
      try {
        if (privy.authenticated) {
          await api('/auth/logout', { method: 'POST' }).catch(() => {})
          await privy.logout().catch(() => {})
          qc.clear()
        }
      } finally {
        setSwitchingAccount(false)
      }
    })()
  }, [nativeMode, privy.ready, privy.authenticated, switchingAccount, privy, qc])

  useEffect(() => {
    if (!nativeMode || !privy.ready || switchingAccount || privy.authenticated || nativeOAuthStarted.current) return
    const provider = sessionStorage.getItem('nomino:native-provider')
    const hasOAuthReturn = window.location.search.includes('privy_oauth')
    if (provider === 'google' && !hasOAuthReturn) {
      nativeOAuthStarted.current = true
      sessionStorage.removeItem('nomino:native-provider')
      void initOAuth({ provider: 'google' }).catch(() => {
        setAuthError('Tap Continue with Google below to finish signing in.')
      })
    }
  }, [nativeMode, privy.ready, switchingAccount, privy.authenticated, initOAuth])

  useEffect(() => {
    if (!nativeMode || !enabled || !walletsReady || nativeHandoffStarted.current) return
    nativeHandoffStarted.current = true
    void (async () => {
      try {
        if (!account.data?.address) {
          const existing = wallets.find((w) => w.walletClientType === 'privy')
          const address = existing?.address ?? (await createWallet()).address
          await api('/me/wallet', { method: 'PUT', body: JSON.stringify({ address }) })
        }
        const { code } = await api<{ code: string }>('/auth/native-code', { method: 'POST', body: '{}' })
        sessionStorage.removeItem('nomino:native-auth')
        sessionStorage.removeItem('nomino:native-provider')
        sessionStorage.removeItem('nomino:native-direct')
        sessionStorage.removeItem('nomino:native-hint')
        const lab = sessionStorage.getItem('nomino:lab-state')
        sessionStorage.removeItem('nomino:lab-state')
        const deepLink = lab
          ? `io.nomino.app.lab://auth?state=${encodeURIComponent(lab)}&code=${encodeURIComponent(code)}`
          : `io.nomino.app://auth?code=${encodeURIComponent(code)}`
        setNativeHandoffUrl(deepLink)
        window.location.assign(deepLink)
      } catch {
        nativeHandoffStarted.current = false
        setAuthError('Signed in, but could not return to the Nomino app automatically. Tap retry.')
      }
    })()
  }, [nativeMode, enabled, account.data?.address, walletsReady, wallets, createWallet])

  const recents = useQuery({
    queryKey: ['recents', did],
    enabled,
    queryFn: () => api<Recent[]>('/web/recents'),
  })

  const contacts = useQuery({
    queryKey: ['contacts', did],
    enabled,
    queryFn: () => api<Contact[]>('/web/contacts'),
    refetchInterval: 12_000,
  })

  const wallet = account.data?.address as Address | undefined
  const balance = useQuery({
    queryKey: ['wallet-balance', wallet],
    enabled: enabled && !!wallet,
    queryFn: async () =>
      (
        await chain.readContract({
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [wallet!],
        })
      ).toString(),
    refetchInterval: 30_000,
  })

  const live = useWebCall(
    enabled && account.data?.rateConfirmed ? account.data.nominoId : undefined,
    () => void recents.refetch(),
  )
  const [speaker, setSpeaker] = useState(false)
  const inAudioPhase = live.call?.phase === 'connecting' || live.call?.phase === 'active'
  const activeSpeaker = Boolean(inAudioPhase && speaker)
  useEffect(() => {
    if (!inAudioPhase) {
      void stopCallAudio()
      return
    }
    void startCallAudio(false)
    return () => {
      void stopCallAudio()
    }
  }, [inAudioPhase, live.call?.id])

  function toggleSpeaker() {
    const next = !activeSpeaker
    setSpeaker(next)
    void setSpeakerMode(next)
  }

  async function save(path: string, data: object, method = 'PUT') {
    try {
      await api(path, { method, body: JSON.stringify(data) })
    } catch (e) {
      throw Error(apiMessage(e))
    }
  }

  async function contact(target: string, remove = false) {
    await save('/web/contacts', { target, remove })
    await contacts.refetch()
  }

  async function signOut() {
    const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
    const subscription = await registration?.pushManager?.getSubscription().catch(() => null)
    if (subscription) {
      await save('/web/push/unsubscribe', { endpoint: subscription.endpoint }, 'POST').catch(() => {})
      await subscription.unsubscribe().catch(() => {})
    }
    await api('/auth/logout', { method: 'POST' })
    await privy.logout()
    qc.clear()
  }

  async function emailAction(action: () => Promise<unknown>, failure: string) {
    setEmailBusy(true)
    setAuthError(null)
    try {
      await action()
      return true
    } catch {
      setAuthError(failure)
      return false
    } finally {
      setEmailBusy(false)
    }
  }

  const error = session.isError || account.isError
  const loading = !privy.ready || (privy.authenticated && !enabled && !error)
  const user = enabled ? account.data : null
  const embedded = wallets.find((w) => w.address.toLowerCase() === user?.address?.toLowerCase())
  const complete = Boolean(user?.handle && user.address)

  if (nativeMode && (nativeHandoffUrl || enabled || (nativeDirect && !authError))) {
    const openingGoogle = !enabled && !nativeHandoffUrl
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#141923] px-6 text-center text-white">
        <div className="w-full max-w-sm rounded-[28px] border border-white/10 bg-[#1d2330] p-7 shadow-2xl">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#141923] ring-1 ring-white/10">
            <svg width="28" height="28" viewBox="0 0 36 36" fill="none">
              <path d="M9 18h3M15 12v12M21 8v20M27 14v8" stroke="#3fd6a6" strokeWidth="3.2" strokeLinecap="round" />
            </svg>
          </div>
          <h1 className="mt-5 text-[21px] font-semibold tracking-[-0.02em]">
            {openingGoogle ? 'Opening Google accounts…' : 'Returning to Nomino…'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#9ca3af]">
            {openingGoogle
              ? nativeHint
                ? `Continue with ${nativeHint} or choose another Google account.`
                : 'Choose the Google account on your phone to continue.'
              : 'Your Google account is verified. Handing back to Nomino.'}
          </p>
          {nativeHandoffUrl ? (
            <a
              href={nativeHandoffUrl}
              className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-full bg-[#3fd6a6] text-sm font-semibold text-[#0b2a1e]"
            >
              Open Nomino App
            </a>
          ) : (
            <div className="mt-6 flex justify-center">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-[#3fd6a6] border-t-transparent" />
            </div>
          )}
        </div>
      </div>
    )
  }

  if (!complete || !user) {
    return (
      <MobileOnboarding
        onWalletLinked={() => void account.refetch()}
        auth={{
          user,
          signedIn: enabled,
          needs: !user?.handle ? 'username' : !user.address ? 'wallet' : null,
          status: loading ? 'loading' : enabled ? 'signed-in' : 'signed-out',
          emailBusy,
          clearError: () => setAuthError(null),
          error: authError ?? (error ? 'Account backend (/api) is not connected on this deployment yet.' : null),
          retry: error
            ? () => {
                setRevision((r) => r + 1)
                if (account.isError) void account.refetch()
              }
            : undefined,
          signOut,
          signInWithGoogle: () => {
            setAuthError(null)
            if (/\bwv\b|; wv\)/i.test(navigator.userAgent)) {
              setAuthError('Google blocks sign-in inside embedded WebViews. Open in Chrome or use email sign-in.')
              return
            }
            void initOAuth({ provider: 'google' }).catch((err: unknown) => {
              const detail = err instanceof Error ? err.message : ''
              setAuthError(
                detail
                  ? `Google sign-in could not start (${detail}). Ensure ${window.location.origin} is allowlisted in Privy or use email.`
                  : 'Google sign-in could not start. Ensure this domain is allowlisted in Privy Dashboard or use email.',
              )
            })
          },
          sendEmailCode: (email) =>
            emailAction(() => sendCode({ email }), 'Could not send a code. Check your email address and try again.'),
          verifyEmailCode: async (code) => {
            await emailAction(
              () => loginWithCode({ code }),
              'The code could not be verified. Try again or request another code.',
            )
          },
        }}
      />
    )
  }

  return (
    <>
      <RemoteAudio stream={live.remote} volume={!isNativeAudioRouteSupported() && !activeSpeaker ? 0.35 : 1} />
      <MobileWorkspace
        account={user}
        balance={balance.data}
        contacts={contacts.data ?? []}
        recents={recents.data ?? []}
        call={live.call}
        notice={
          live.notice ||
          (recents.isError || contacts.isError
            ? 'Account activity could not be loaded.'
            : balance.isError
              ? 'Wallet balance could not be loaded.'
              : null)
        }
        wrongChain={Boolean(embedded && embedded.chainId !== 'eip155:' + arcTestnet.id)}
        onSwitch={async () => {
          if (!embedded) throw Error('Wallet is still connecting.')
          await embedded.switchChain(arcTestnet.id)
        }}
        onExport={() => exportWallet({ address: user.address! })}
        onCall={async (target) => {
          if (!account.data?.rateConfirmed) throw Error('Open Account to confirm your incoming call rate first.')
          await live.onCall(target)
        }}
        onDelivered={live.onDelivered}
        onAccept={live.onAccept}
        onDecline={live.onDecline}
        onMute={live.onMute}
        speaker={activeSpeaker}
        onSpeaker={toggleSpeaker}
        onEnd={live.onEnd}
        onDismiss={live.onDismiss}
        onSaveProfile={async (p) => {
          await save('/web/account', {
            ...p,
            ratePerSecond: p.ratePerSecond === String(CALL.DEFAULT_RATE_PER_SECOND) ? null : p.ratePerSecond,
          })
          await account.refetch()
        }}
        onAddContact={(target) => contact(target)}
        onRemoveContact={(target) => contact(target, true)}
        onReport={(callId, note) => save('/web/feedback', { callId, note, action: 'report' }, 'POST')}
        onBlock={(callId) => save('/web/feedback', { callId, action: 'block' }, 'POST')}
        onSignOut={signOut}
      />
    </>
  )
}

export default function MobileAppBridge({ appId }: { appId: string }) {
  const [client] = useState(() => new QueryClient())
  return (
    <PrivyProvider appId={appId} config={privyConfig}>
      <QueryClientProvider client={client}>
        <MotionConfig reducedMotion="user">
          <MobileClient />
        </MotionConfig>
        <Toaster position="top-center" />
      </QueryClientProvider>
    </PrivyProvider>
  )
}
