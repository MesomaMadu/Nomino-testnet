import { useEffect, useState } from 'react'
import { useCreateWallet, useImportWallet, useWallets } from '@privy-io/react-auth'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { useAuth } from '@/hooks/useAuth'
import { api, apiMessage } from '@/lib/api'
import { Slides } from '@/ui/motion'
import { UsernameView, VerifyView, WalletSetupView, WelcomeView, type WalletChoice } from '@/ui/auth-screens'

type Auth = ReturnType<typeof useAuth>

/** Origins Privy must allow: this page, and every page that frames it (the Studio preview sits inside another site). */
function pageOrigins(): string[] {
  const ancestors = Array.from(window.location.ancestorOrigins ?? [])
  return Array.from(new Set([window.location.origin, ...ancestors]))
}

/** Shown when Privy has not become ready: almost always the site is missing from its allowed origins. */
function PrivyStuckHint({ loading }: { loading: boolean }) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!loading) return
    const t = setTimeout(() => setLate(true), 8000)
    return () => clearTimeout(t)
  }, [loading])
  if (!loading || !late) return null
  return (
    <div className="mt-3 rounded-2xl bg-chip p-3 text-xs text-mute">
      <p className="text-pretty">Sign-in is taking longer than it should. In the Privy dashboard, add these under allowed origins, save, then reload this page:</p>
      <ul className="mono mt-2 break-all select-all">
        {pageOrigins().map((o) => (
          <li key={o}>{o}</li>
        ))}
      </ul>
    </div>
  )
}

const RESEND_SECONDS = 45
const STAGE_ORDER = { welcome: 0, verify: 1, username: 2, wallet: 3 } as const

/** The three setup steps as full screens: sign in (Google or email code), choose a username, set up a wallet. They slide forward and back. */
export function OnboardingPage({ auth }: { auth: Auth }) {
  const [email, setEmail] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)
  const waiting = auth.status === 'loading' || auth.status === 'signing'

  useEffect(() => {
    if (resendIn <= 0) return
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000)
    return () => clearTimeout(t)
  }, [resendIn])

  async function send(address: string) {
    if (await auth.sendEmailCode(address)) {
      setEmail(address)
      setResendIn(RESEND_SECONDS)
    }
  }

  const stage = !auth.signedIn ? (email ? 'verify' : 'welcome') : auth.needs === 'username' ? 'username' : 'wallet'

  return (
    <Slides id={stage} order={STAGE_ORDER[stage]}>
      {stage === 'verify' && email && (
        <VerifyView
          email={email}
          busy={auth.emailBusy || waiting}
          error={auth.error}
          resendIn={resendIn}
          onVerify={(code) => void auth.verifyEmailCode(code)}
          onResend={() => void send(email)}
          onBack={() => {
            auth.clearError()
            setEmail(null)
          }}
        />
      )}
      {stage === 'welcome' && (
        <WelcomeView
          busy={auth.emailBusy || waiting}
          error={auth.error}
          onGoogle={auth.signInWithGoogle}
          onEmail={(address) => void send(address)}
          hint={
            <>
              <p className="mt-3 text-center text-xs text-mute">Google only works when the app is open in its own browser tab, not in a preview frame.</p>
              <PrivyStuckHint loading={auth.status === 'loading'} />
            </>
          }
        />
      )}
      {stage === 'username' && <UsernameStep auth={auth} />}
      {stage === 'wallet' && <WalletStep auth={auth} />}
    </Slides>
  )
}

function UsernameStep({ auth }: { auth: Auth }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [debounced, setDebounced] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(name), 350)
    return () => clearTimeout(t)
  }, [name])

  const shapeOk = /^[a-z0-9_]{3,20}$/.test(name)
  const check = useQuery({
    queryKey: ['username', debounced],
    queryFn: () => api<{ available: boolean; reason?: string }>(`/usernames/${debounced}`),
    enabled: debounced.length >= 3 && /^[a-z0-9_]{3,20}$/.test(debounced) && debounced === name,
    retry: false,
  })

  async function claim() {
    setBusy(true)
    setError(null)
    try {
      await api('/me/username', { method: 'PUT', body: JSON.stringify({ username: name }) })
      await qc.invalidateQueries({ queryKey: ['me'] })
    } catch (err) {
      setError(apiMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const reasons: Record<string, string> = {
    'username-taken': 'That username is already taken.',
    'reserved-username': 'That username is reserved. Please pick another.',
    'invalid-username': 'That username is not allowed.',
  }
  const available = Boolean(check.data?.available) && shapeOk && debounced === name
  const verdict = !name
    ? null
    : !shapeOk
      ? 'Use 3 to 20 lowercase letters, numbers or underscores.'
      : check.isFetching || debounced !== name
        ? 'Checking...'
        : check.data?.available
          ? 'Available.'
          : check.data
            ? (reasons[check.data.reason ?? ''] ?? 'Not available.')
            : null

  return (
    <UsernameView
      name={name}
      onName={setName}
      verdict={verdict}
      verdictGood={available}
      busy={busy}
      error={error}
      canSubmit={available}
      onSubmit={() => void claim()}
      onSignOut={() => void auth.signOut()}
    />
  )
}

function WalletStep({ auth }: { auth: Auth }) {
  const qc = useQueryClient()
  const { wallets } = useWallets()
  const { createWallet } = useCreateWallet()
  const { importWallet } = useImportWallet()
  const [choice, setChoice] = useState<WalletChoice>('create')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A wallet that already exists in the account (for example from an interrupted attempt) can be used as is.
  const existing = wallets.find((w) => w.walletClientType === 'privy')

  async function link(address: string) {
    await api('/me/wallet', { method: 'PUT', body: JSON.stringify({ address }) })
    await qc.invalidateQueries({ queryKey: ['me'] })
  }

  async function run(fn: () => Promise<string>) {
    setBusy(true)
    setError(null)
    try {
      await link(await fn())
      setKey('')
    } catch (err) {
      const m = err instanceof Error ? err.message : ''
      setError(m && !/^[a-z-]+$/.test(m) ? 'That did not work. Please try again.' : apiMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const keyOk = /^(0x)?[0-9a-fA-F]{64}$/.test(key)
  return (
    <WalletSetupView
      choice={choice}
      onChoice={setChoice}
      privateKey={key}
      onPrivateKey={setKey}
      busy={busy}
      error={error}
      existing={Boolean(existing)}
      canContinue={choice === 'create' || keyOk}
      onUseExisting={() => existing && void run(() => Promise.resolve(existing.address))}
      onContinue={() =>
        void run(async () => {
          if (choice === 'create') return (await createWallet()).address
          return (await importWallet({ privateKey: key })).address
        })
      }
      onBack={() => void auth.signOut()}
    />
  )
}
