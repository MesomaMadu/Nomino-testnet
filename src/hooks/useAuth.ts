import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLoginWithEmail, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth'
import { ApiError, api, useMe } from '@/lib/api'

/**
 * Sign-in with Google through Privy. Privy proves who the user is; the server turns that proof into
 * its own session cookie (HttpOnly). The page needs both: a live Privy session (it holds the wallet
 * that signs payments) and a live server session.
 */

export type AuthStatus = 'loading' | 'signed-out' | 'signing' | 'signed-in'
/** What the user still has to do before they can call. */
export type AuthNeeds = 'username' | 'wallet' | null

export function useAuth() {
  const { ready, authenticated, login, logout, getAccessToken, user: privyUser } = usePrivy()
  const queryClient = useQueryClient()
  const { sendCode, loginWithCode } = useLoginWithEmail()
  const { initOAuth } = useLoginWithOAuth()
  const me = useMe(true)
  const [working, setWorking] = useState(false)
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const exchanging = useRef(false)

  const serverSignedIn = Boolean(me.data)

  // Once Privy says the user is signed in, trade its token for a server session.
  useEffect(() => {
    if (!ready || !authenticated || serverSignedIn || me.isLoading || exchanging.current || failed) return
    exchanging.current = true
    setWorking(true)
    void (async () => {
      try {
        const token = await getAccessToken()
        if (!token) throw new Error('no-token')
        await api('/auth/privy', { method: 'POST', body: JSON.stringify({ accessToken: token }) })
        await queryClient.invalidateQueries({ queryKey: ['me'] })
      } catch (err) {
        setFailed(true)
        setError(err instanceof ApiError && err.status === 503 ? 'Sign-in is temporarily unavailable.' : 'Sign-in failed. Please try again.')
      } finally {
        exchanging.current = false
        setWorking(false)
      }
    })()
  }, [ready, authenticated, serverSignedIn, me.isLoading, failed, getAccessToken, queryClient])

  const [emailBusy, setEmailBusy] = useState(false)

  /** Google sign-in. It leaves the page, so the result is picked up when Privy reports the user signed in. */
  const signInWithGoogle = useCallback(() => {
    setError(null)
    setFailed(false)
    if (/\bwv\b|; wv\)/i.test(navigator.userAgent)) {
      setError('Google blocks sign-in inside embedded WebViews. Open in Chrome or use email code instead.')
      return
    }
    void initOAuth({ provider: 'google' }).catch((err: unknown) => {
      const detail = err instanceof Error ? err.message : ''
      setError(
        detail
          ? `Google sign-in could not start (${detail}). Try the email code instead.`
          : 'Google sign-in could not start. Try the email code instead.',
      )
    })
  }, [initOAuth])

  /** Step one of the email sign-in: Privy sends a 6-digit code. Resolves true when the code was sent. */
  const sendEmailCode = useCallback(
    async (email: string) => {
      setError(null)
      setFailed(false)
      setEmailBusy(true)
      try {
        await sendCode({ email })
        return true
      } catch {
        setError('We could not send a code. Check the address and try again.')
        return false
      } finally {
        setEmailBusy(false)
      }
    },
    [sendCode],
  )

  /** Step two: Privy checks the code. On success it reports the user signed in and the exchange above takes over. */
  const verifyEmailCode = useCallback(
    async (code: string) => {
      setError(null)
      setEmailBusy(true)
      try {
        await loginWithCode({ code })
        return true
      } catch {
        setError('That code did not work. Check it and try again.')
        return false
      } finally {
        setEmailBusy(false)
      }
    },
    [loginWithCode],
  )

  const clearError = useCallback(() => setError(null), [])

  const signIn = useCallback(() => {
    setError(null)
    setFailed(false)
    if (authenticated) return // the exchange effect picks up from here
    login()
  }, [authenticated, login])

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined)
    queryClient.clear() // nothing from this account may show for the next one
    setFailed(false)
    await logout().catch(() => undefined)
  }, [logout, queryClient])

  /** The server ended the session (expired, or signed out elsewhere). A live Privy session signs in again by itself. */
  const markSignedOut = useCallback(() => {
    setFailed(false)
    queryClient.clear()
  }, [queryClient])

  const signedIn = serverSignedIn && authenticated
  const user = me.data?.user ?? null
  const needs: AuthNeeds = !signedIn || !user ? null : !user.handle ? 'username' : !user.address ? 'wallet' : null

  const status: AuthStatus = !ready || (me.isLoading && !me.data) ? 'loading' : signedIn ? 'signed-in' : working || (authenticated && !failed) ? 'signing' : 'signed-out'

  return {
    status,
    signedIn,
    needs,
    user,
    /** The Google account name or the email Privy knows, for display only. */
    accountLabel: privyUser?.google?.name ?? privyUser?.google?.email ?? privyUser?.email?.address ?? null,
    signIn,
    signInWithGoogle,
    sendEmailCode,
    verifyEmailCode,
    emailBusy,
    clearError,
    signOut,
    markSignedOut,
    error,
  }
}
