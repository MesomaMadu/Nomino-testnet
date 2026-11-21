import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { usePrivy } from '@privy-io/react-auth'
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
    signOut,
    markSignedOut,
    error,
  }
}
