import { useEffect, useState } from 'react'
import { PrivyProvider, useExportWallet, useLoginWithEmail, useLoginWithOAuth, usePrivy, useWallets } from '@privy-io/react-auth'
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
  const { wallets } = useWallets()
  const { exportWallet } = useExportWallet()
  const { sendCode, loginWithCode } = useLoginWithEmail()
  const { initOAuth } = useLoginWithOAuth()
  const [authError, setAuthError] = useState<string | null>(null)
  const [emailBusy, setEmailBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const qc = useQueryClient()
  const did = privy.user?.id

  const session = useQuery({
    queryKey: ['web-session', did, revision],
    enabled: privy.ready && privy.authenticated && !!did,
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
    enabled: !!session.data,
    queryFn: () => api<Account>('/web/account'),
    retry: false,
  })

  const enabled = privy.ready && privy.authenticated && !!did && !!session.data && !!account.data

  const recents = useQuery({
    queryKey: ['recents', did],
    enabled,
    queryFn: () => api<Recent[]>('/web/recents'),
  })

  const contacts = useQuery({
    queryKey: ['contacts', did],
    enabled,
    queryFn: () => api<Contact[]>('/web/contacts'),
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
