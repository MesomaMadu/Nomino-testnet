import { useEffect, useState } from 'react'
import { useCreateWallet, useImportWallet, useWallets } from '@privy-io/react-auth'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, KeyRound, PhoneCall, Sparkles, UserRound, WalletCards } from 'lucide-react'
import type { useAuth } from '@/hooks/useAuth'
import { api, apiMessage } from '@/lib/api'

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
    <div className="mt-3 rounded-2xl bg-[var(--surface-muted)] p-3 text-xs text-[var(--muted)]">
      <p className="text-pretty">
        Sign-in is taking longer than it should. In the Privy dashboard, add these under allowed origins, save, then reload this page:
      </p>
      <ul className="mono mt-2 break-all select-all">
        {pageOrigins().map((o) => (
          <li key={o}>{o}</li>
        ))}
      </ul>
    </div>
  )
}

function StepHeader({ n, title, done, active }: { n: number; title: string; done: boolean; active: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
          done ? 'bg-[var(--accent)] text-white' : active ? 'border border-[var(--accent)] text-[var(--accent)]' : 'border text-[var(--subtle)]'
        }`}
      >
        {done ? <Check size={14} /> : n}
      </span>
      <h2 className={`display text-lg font-semibold ${active || done ? '' : 'text-[var(--subtle)]'}`}>{title}</h2>
    </div>
  )
}

/** Steps 1 to 3 of the setup: sign in (Google or email), choose a username, create or import a wallet. */
export function OnboardingPage({ auth }: { auth: Auth }) {
  const signedIn = auth.signedIn
  const haveName = signedIn && auth.needs !== 'username'
  const haveWallet = haveName && auth.needs !== 'wallet'

  return (
    <section className="card p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--accent)] text-white">
          <PhoneCall size={18} />
        </div>
        <div>
          <h1 className="display text-2xl font-bold text-balance">Welcome to calls</h1>
          <p className="text-sm text-[var(--muted)]">Set up in three steps. It takes about a minute.</p>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6">
        <div>
          <StepHeader n={1} title="Sign in" done={signedIn} active={!signedIn} />
          {!signedIn && (
            <>
              <p className="mt-2 text-sm text-[var(--muted)] text-pretty">
                No wallet app needed. Sign in with Google, or with an email code. Google only works when the app is opened in its own browser tab, not inside the Studio preview.
              </p>
              <button className="btn-primary mt-3" disabled={auth.status === 'loading' || auth.status === 'signing'} onClick={auth.signIn}>
                {auth.status === 'signing' ? 'Signing in...' : auth.status === 'loading' ? 'Loading...' : 'Sign in'}
              </button>
              {auth.error && <p className="mt-2 text-sm text-[var(--danger)]">{auth.error}</p>}
              <PrivyStuckHint loading={auth.status === 'loading'} />
            </>
          )}
          {signedIn && auth.accountLabel && <p className="mt-1 text-sm text-[var(--muted)]">Signed in as {auth.accountLabel}.</p>}
        </div>

        <div>
          <StepHeader n={2} title="Choose your username" done={haveName} active={signedIn && !haveName} />
          {signedIn && !haveName && <UsernameStep />}
          {haveName && <p className="mt-1 text-sm text-[var(--muted)]">You are @{auth.user?.handle}. Usernames cannot be changed later.</p>}
        </div>

        <div>
          <StepHeader n={3} title="Set up your wallet" done={haveWallet} active={haveName && !haveWallet} />
          {haveName && !haveWallet && <WalletStep />}
          {haveWallet && <p className="mt-1 text-sm text-[var(--muted)]">Your wallet is ready. You hold its key.</p>}
        </div>
      </div>
    </section>
  )
}

function UsernameStep() {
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
    <div className="mt-2">
      <div className="flex items-center gap-2">
        <UserRound size={16} className="text-[var(--subtle)]" />
        <input
          className="field"
          placeholder="username"
          value={name}
          maxLength={20}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
          aria-label="Username"
        />
      </div>
      {verdict && <p className={`mt-1 text-xs ${check.data?.available && shapeOk ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}`}>{verdict}</p>}
      <p className="mt-1 text-xs text-[var(--subtle)]">This is how people find and call you. It is yours alone and cannot be changed.</p>
      <button className="btn-primary mt-3" disabled={busy || !shapeOk || !check.data?.available || debounced !== name} onClick={() => void claim()}>
        {busy ? 'Saving...' : 'Choose this username'}
      </button>
      {error && <p className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
    </div>
  )
}

function WalletStep() {
  const qc = useQueryClient()
  const { wallets } = useWallets()
  const { createWallet } = useCreateWallet()
  const { importWallet } = useImportWallet()
  const [busy, setBusy] = useState<'create' | 'import' | 'link' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [key, setKey] = useState('')

  // A wallet that already exists in the account (for example from an interrupted attempt) can be used as is.
  const existing = wallets.find((w) => w.walletClientType === 'privy')

  async function link(address: string) {
    await api('/me/wallet', { method: 'PUT', body: JSON.stringify({ address }) })
    await qc.invalidateQueries({ queryKey: ['me'] })
  }

  async function run(kind: 'create' | 'import' | 'link', fn: () => Promise<string>) {
    setBusy(kind)
    setError(null)
    try {
      await link(await fn())
      setKey('')
    } catch (err) {
      const m = err instanceof Error ? err.message : ''
      setError(m && !/^[a-z-]+$/.test(m) ? 'That did not work. Please try again.' : apiMessage(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-3">
      <p className="text-sm text-[var(--muted)] text-pretty">
        Your wallet holds your USDC and signs your payments. You keep the key, and you can export it any time.
      </p>

      {existing && (
        <button className="btn-primary" disabled={busy !== null} onClick={() => void run('link', () => Promise.resolve(existing.address))}>
          {busy === 'link' ? 'Linking...' : 'Use my existing wallet'}
        </button>
      )}

      <div className="rounded-2xl border p-4">
        <div className="flex items-center gap-2 font-semibold">
          <Sparkles size={16} /> Create a new wallet
        </div>
        <p className="mt-1 text-sm text-[var(--muted)]">A new wallet on Arc Testnet, made for you in a moment.</p>
        <button
          className="btn-primary mt-3"
          disabled={busy !== null}
          onClick={() =>
            void run('create', async () => {
              const wallet = await createWallet()
              return wallet.address
            })
          }
        >
          {busy === 'create' ? 'Creating...' : 'Create wallet'}
        </button>
      </div>

      <div className="rounded-2xl border p-4">
        <div className="flex items-center gap-2 font-semibold">
          <KeyRound size={16} /> Import an existing wallet
        </div>
        {!importing ? (
          <>
            <p className="mt-1 text-sm text-[var(--muted)]">Bring a wallet you already own by pasting its private key.</p>
            <button className="mt-3 rounded-full border px-4 py-2 text-sm" disabled={busy !== null} onClick={() => setImporting(true)}>
              I have a private key
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-xs text-[var(--danger)] text-pretty">
              Never share a private key you use for large amounts. The key is passed straight to Privy from this page, is never sent to our
              server, and is cleared when you finish. A fresh wallet is safer.
            </p>
            <input
              className="field mono mt-2 text-sm"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="0x... private key"
              value={key}
              onChange={(e) => setKey(e.target.value.trim())}
              aria-label="Private key"
            />
            <button
              className="btn-primary mt-3"
              disabled={busy !== null || !/^(0x)?[0-9a-fA-F]{64}$/.test(key)}
              onClick={() =>
                void run('import', async () => {
                  const wallet = await importWallet({ privateKey: key })
                  return wallet.address
                })
              }
            >
              {busy === 'import' ? 'Importing...' : 'Import wallet'}
            </button>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-dashed p-4 opacity-70">
        <div className="flex items-center gap-2 font-semibold">
          <WalletCards size={16} /> Smart wallet <span className="rounded-full border px-2 text-xs font-normal">coming later</span>
        </div>
        <p className="mt-1 text-sm text-[var(--muted)]">Gasless and batched transactions. Not available yet.</p>
      </div>

      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
    </div>
  )
}
