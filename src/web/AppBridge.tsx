import { useEffect, useState } from 'react'
import { PrivyProvider, useExportWallet, useWallets, useLoginWithEmail, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth'
import { createPublicClient, erc20Abi, http, type Address } from 'viem'
import { arcTestnet } from 'viem/chains'
import { useQuery, QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { privyConfig } from '@/lib/privy'
import { api, apiMessage } from '@/lib/api'
import { RemoteAudio } from '@/components/RemoteAudio'
import { USDC_ADDRESS } from '@/lib/escrow'
import { CALL } from '@shared/config/call'
import type { Account, Contact, Recent } from './workspace-types'
import { WebOnboarding } from './WebOnboarding'
import { LiveDashboard } from './LiveDashboard'
import { navigate, pageAt, useWebLocation } from './navigation'
import { MotionConfig } from 'framer-motion'
import { Toaster } from 'sonner'
import { useWebCall } from './useWebCall'

const chain = createPublicClient({ chain: arcTestnet, transport: http() })
function Client() {
  const privy = usePrivy()
  const { wallets } = useWallets()
  const { exportWallet } = useExportWallet()
  const { sendCode, loginWithCode } = useLoginWithEmail()
  const { initOAuth } = useLoginWithOAuth()
  const [authError, setAuthError] = useState<string | null>(null)
  const [emailBusy, setEmailBusy] = useState(false)
  const [finishedFor, setFinishedFor] = useState<string | null>(null)
  const path = useWebLocation()
  const qc = useQueryClient()
  const did = privy.user?.id
  const [revision, setRevision] = useState(0)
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
  const error = session.isError || account.isError
  const loading = !privy.ready || (privy.authenticated && !enabled && !error)
  const user = enabled ? account.data : null
  const embedded = wallets.find(w => w.address.toLowerCase() === user?.address?.toLowerCase())
  const complete = !!(user?.handle && user.address)
  const finished = !!did && finishedFor === did
  useEffect(() => {
    if (loading) return
    if (!complete || finished) {
      const requested = pageAt(path)
      if (requested) sessionStorage.setItem('nomino:next-page', requested)
      navigate('onboarding', true)
    } else if (!pageAt(path)) {
      const next = sessionStorage.getItem('nomino:next-page')
      sessionStorage.removeItem('nomino:next-page')
      navigate(next === 'calls' || next === 'wallet' || next === 'account' ? next : 'overview', true)
    }
  }, [path, complete, finished, loading])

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
    setFinishedFor(null)
    sessionStorage.removeItem('nomino:next-page')
    navigate('onboarding', true)
  }
  async function emailAction(action: () => Promise<unknown>, failure: string) {
    setEmailBusy(true)
    setAuthError(null)
    try { await action(); return true }
    catch { setAuthError(failure); return false }
    finally { setEmailBusy(false) }
  }
  if (!complete || finished) {
    return <WebOnboarding finished={complete && finished} onDone={() => setFinishedFor(null)}
      onWalletLinked={() => setFinishedFor(did ?? null)}
      auth={{
        user, signedIn: enabled, needs: !user?.handle ? 'username' : !user.address ? 'wallet' : null,
        status: loading ? 'loading' : enabled ? 'signed-in' : 'signed-out', emailBusy,
        clearError: () => setAuthError(null), error: authError ?? (error ? 'Account backend (/api) is not connected on this deployment yet.' : null),
        retry: error ? () => { setRevision(r => r + 1); if (account.isError) void account.refetch() } : undefined,
        signOut, signInWithGoogle: () => {
          setAuthError(null)
          if (/\bwv\b|; wv\)/i.test(navigator.userAgent)) {
            setAuthError('Google blocks sign-in inside embedded WebViews. Open usenomino.vercel.app in Chrome or use email sign-in.')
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
        sendEmailCode: email => emailAction(() => sendCode({ email }), 'Could not send a code. Check your email address and try again.'),
        verifyEmailCode: async code => { await emailAction(() => loginWithCode({ code }), 'The code could not be verified. Try again or request another code.') },
      }} />
  }
  return (
    <>
      <RemoteAudio stream={live.remote} />
      <LiveDashboard
        key={user.nominoId}
        wrongChain={!!embedded && embedded.chainId !== 'eip155:' + arcTestnet.id}
        onSwitch={async () => { if (!embedded) throw Error('Wallet is still connecting.'); await embedded.switchChain(arcTestnet.id) }}
        onExport={() => exportWallet({ address: user.address! })}
        {...live}
        page={pageAt(path) ?? 'overview'}
        account={user}
        notice={live.notice || (recents.isError || contacts.isError ? 'Account activity could not be loaded. Refresh to retry.' : balance.isError ? 'Wallet balance could not be loaded.' : null)}
        balance={balance.data}
        contacts={contacts.data ?? []}
        recents={recents.data ?? []}
        onSignOut={signOut}
        onAddFunds={() => {
          window.open('https://faucet.circle.com', '_blank', 'noopener,noreferrer')
        }}
        onEnableNotifications={async () => {
          if (!import.meta.env.PROD) throw Error('Notifications are available in the HTTPS production build.')
          const permission = await Notification.requestPermission()
          if (permission !== 'granted')
            throw Error('Allow notifications in your browser settings to receive call alerts.')
          const { key } = await api<{ key: string }>('/web/push-key')
          if (!key) throw Error('This deployment has not configured call notifications.')
          const registration = await navigator.serviceWorker.ready
          const subscription =
            (await registration.pushManager.getSubscription()) ??
            (await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
                c.charCodeAt(0),
              ),
            }))
          await save('/web/push', { endpoint: subscription.endpoint, keys: subscription.toJSON().keys })
        }}
        onCall={async (target) => {
          if (!account.data?.rateConfirmed)
            throw Error('Open Settings to confirm your incoming call rate first.')
          await live.onCall(target)
        }}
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
      />
    </>
  )
}
export default function AppBridge({ appId }: { appId: string }) {
  const [client] = useState(() => new QueryClient())
  return (
    <PrivyProvider appId={appId} config={privyConfig}>
      <QueryClientProvider client={client}>
        <MotionConfig reducedMotion="user"><Client /></MotionConfig><Toaster position="top-center" />
      </QueryClientProvider>
    </PrivyProvider>
  )
}
