import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAccount, useDisconnect, useSignMessage } from 'wagmi'
import { createSiweMessage } from 'viem/siwe'
import { CHAIN_ID } from '@/lib/escrow'
import { api } from '@/lib/api'

/** Sign-In With Ethereum against the calls server. The session lives in an HttpOnly cookie. */

type Status = 'loading' | 'signed-out' | 'signing' | 'signed-in'

export function useAuth() {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const queryClient = useQueryClient()
  const { signMessageAsync } = useSignMessage()
  const [sessionAddress, setSessionAddress] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    // GET /me answers 401 without a session, which simply means "signed out".
    api<{ user: { address: string } }>('/me')
      .then((r) => {
        if (cancelled) return
        setSessionAddress(r.user.address)
        setStatus('signed-in')
      })
      .catch(() => {
        if (!cancelled) setStatus('signed-out')
      })
    return () => {
      cancelled = true
    }
  }, [])

  // A session only counts while the connected wallet is the one that signed in.
  const matches =
    status === 'signed-in' && address !== undefined && sessionAddress?.toLowerCase() === address.toLowerCase()

  const signIn = useCallback(async () => {
    if (!address) return
    setError(null)
    setStatus('signing')
    try {
      const { nonce } = await api<{ nonce: string }>('/auth/nonce', { method: 'POST' })
      const message = createSiweMessage({
        address,
        chainId: CHAIN_ID,
        domain: window.location.host,
        nonce,
        uri: window.location.origin,
        version: '1',
        statement: 'Sign in to calls. This does not cost anything or move any funds.',
        issuedAt: new Date(),
        expirationTime: new Date(Date.now() + 5 * 60 * 1000),
      })
      const signature = await signMessageAsync({ message })
      const res = await api<{ address: string }>('/auth/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message, signature }),
      })
      setSessionAddress(res.address)
      setStatus('signed-in')
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : ''
      setError(msg.includes('user rejected') || msg.includes('user denied') ? null : 'Sign-in failed. Please try again.')
      setStatus('signed-out')
    }
  }, [address, signMessageAsync])

  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined)
    setSessionAddress(null)
    setStatus('signed-out')
    queryClient.clear() // nothing from this account may show for the next one
    disconnect()
  }, [disconnect, queryClient])

  /** The server ended the session (expired, or signed out elsewhere). */
  const markSignedOut = useCallback(() => {
    setSessionAddress(null)
    setStatus('signed-out')
    queryClient.clear()
  }, [queryClient])

  return {
    isConnected,
    status: matches ? 'signed-in' : status === 'signed-in' ? 'signed-out' : status,
    signedIn: matches,
    signIn,
    signOut,
    markSignedOut,
    error,
  }
}
