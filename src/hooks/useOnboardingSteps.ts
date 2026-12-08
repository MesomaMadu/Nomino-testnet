import { useEffect, useRef, useState } from 'react'
import { useCreateWallet, useImportWallet, useWallets } from '@privy-io/react-auth'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { api, apiMessage } from '@/lib/api'

/**
 * The logic of the three setup steps, shared by the app's onboarding and the web version's. Each surface draws its own
 * screens; none of this knows how they look.
 */

type Auth = { sendEmailCode: (address: string) => Promise<boolean>; clearError: () => void }

export const RESEND_SECONDS = 45

/** Email sign-in: send the code, remember the address, count down to "resend". */
export function useEmailStep(auth: Auth) {
  const [email, setEmail] = useState<string | null>(null)
  const [resendIn, setResendIn] = useState(0)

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

  function back() {
    auth.clearError()
    setEmail(null)
  }

  return { email, resendIn, send, back }
}

const USERNAME_SHAPE = /^[a-z0-9_]{3,20}$/
const USERNAME_REASONS: Record<string, string> = {
  'username-taken': 'That username is already taken.',
  'reserved-username': 'That username is reserved. Please pick another.',
  'invalid-username': 'That username is not allowed.',
}

/** Choosing a username: debounced availability check, then claim. */
export function useUsernameStep() {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [debounced, setDebounced] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebounced(name), 350)
    return () => clearTimeout(t)
  }, [name])

  const shapeOk = USERNAME_SHAPE.test(name)
  const check = useQuery({
    queryKey: ['username', debounced],
    queryFn: () => api<{ available: boolean; reason?: string }>(`/usernames/${debounced}`),
    enabled: debounced.length >= 3 && USERNAME_SHAPE.test(debounced) && debounced === name,
    retry: false,
  })

  async function claim() {
    setBusy(true)
    setError(null)
    try {
      await api('/me/username', { method: 'PUT', body: JSON.stringify({ username: name }) })
      await qc.invalidateQueries({ queryKey: ['account'] })
    } catch (err) {
      setError(apiMessage(err))
    } finally {
      setBusy(false)
    }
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
            ? (USERNAME_REASONS[check.data.reason ?? ''] ?? 'Not available.')
            : null

  return { name, setName, verdict, available, busy, error, claim }
}

/** Setting up the wallet: create one, import a key, or use one already in the account. */
export function useWalletStep(onLinked: () => void) {
  const qc = useQueryClient()
  const { wallets } = useWallets()
  const { createWallet } = useCreateWallet()
  const { importWallet } = useImportWallet()
  const [choice, setChoice] = useState<'create' | 'import'>('create')
  const keyInput = useRef<HTMLInputElement>(null)
  const [keyOk, setKeyOk] = useState(false)
  function clearKey() {
    if (keyInput.current) keyInput.current.value = ''
    setKeyOk(false)
  }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A wallet that already exists in the account (for example from an interrupted attempt) can be used as is.
  const existing = wallets.find((w) => w.walletClientType === 'privy')

  async function link(address: string) {
    await api('/me/wallet', { method: 'PUT', body: JSON.stringify({ address }) })
    // Tell the page first, so it can hold the "all set" step open once the account becomes complete.
    onLinked()
    await qc.invalidateQueries({ queryKey: ['account'] })
  }

  async function run(fn: () => Promise<string>) {
    setBusy(true)
    setError(null)
    try {
      await link(await fn())
    } catch (err) {
      const m = err instanceof Error ? err.message : ''
      setError(m && !/^[a-z-]+$/.test(m) ? 'That did not work. Please try again.' : apiMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return {
    choice,
    setChoice(next: 'create' | 'import') {
      if (next !== choice) clearKey()
      setChoice(next)
    },
    keyInput,
    clearKey,
    validateKey: (value: string) => setKeyOk(/^(0x)?[0-9a-fA-F]{64}$/.test(value)),
    busy,
    error,
    hasExisting: Boolean(existing),
    canContinue: choice === 'create' || keyOk,
    useExisting: () => {
      clearKey()
      if (existing) void run(() => Promise.resolve(existing.address))
    },
    submit: () =>
      void run(async () => {
        if (choice === 'create') return (await createWallet()).address
        const privateKey = keyInput.current?.value.trim() ?? ''
        clearKey()
        return (await importWallet({ privateKey })).address
      }),
  }
}
