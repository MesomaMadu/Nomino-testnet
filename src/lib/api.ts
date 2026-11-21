import { useQuery } from '@tanstack/react-query'

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

/** All calls go through the Vite proxy at /api, so cookies stay same-origin. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...init.headers } : init?.headers,
  })
  const body = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, body.error ?? 'error')
  return body as T
}

export interface Me {
  user: { id: string; address: string | null; handle: string | null; ratePerSecond: string | null; available: boolean }
  settlerReady: boolean | null
  platform: {
    chainId: number
    escrow: string | null
    settler: string | null
    blockSeconds: number
    ringTimeoutSeconds: number
    minBudgetBlocks: number
  }
}

/** Current user plus what this deployment offers (escrow, settler, block length). */
export function useMe(enabled = true) {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/me'),
    refetchInterval: 8000,
    enabled,
    // A 401 only means "not signed in": do not keep asking.
    retry: (count, err) => !(err instanceof ApiError && err.status === 401) && count < 2,
  })
}

const MESSAGES: Record<string, string> = {
  'escrow-not-deployed': 'The escrow contract is not deployed yet.',
  'callee-unavailable': 'That person is not available for calls.',
  'callee-offline': 'That person is not online right now.',
  'callee-busy': 'That person is on another call.',
  'callee-not-ready': 'That person has not finished setting up to receive paid calls.',
  'already-in-call': 'You already have a call in progress.',
  'not-connected': 'Your call connection is not ready yet. Try again in a moment.',
  'invalid-budget': 'Budget is outside the allowed range.',
  'budget-too-small': 'The budget must cover at least two billing blocks at this rate.',
  'handle-taken': 'That handle is already taken.',
  'username-taken': 'That username is already taken.',
  'username-set': 'Your username is already chosen and cannot be changed.',
  'invalid-username': 'Use 3 to 20 lowercase letters, numbers or underscores, with no leading or doubled underscore.',
  'reserved-username': 'That username is reserved. Please pick another.',
  'wallet-required': 'Create or import a wallet first.',
  'wallet-not-yours': 'That wallet does not belong to your account.',
  'wallet-already-set': 'A wallet is already linked to your account.',
  'wallet-in-use': 'That wallet is linked to another account.',
  'invalid-token': 'Sign-in could not be verified. Please try again.',
  'sign-in-unavailable': 'Sign-in is temporarily unavailable.',
  'invalid-rate': 'That rate is not allowed.',
  'profile-incomplete': 'Set a handle and a rate first.',
  'settler-not-set': 'Register the platform settler first (step 2).',
  'rate-changed': 'The rate changed while you were setting up. Check the new rate and try again.',
  'rate-limited': 'Too many requests. Slow down for a moment.',
}

export function apiMessage(err: unknown): string {
  if (err instanceof ApiError) return MESSAGES[err.code] ?? 'Something went wrong. Please try again.'
  return 'Something went wrong. Please try again.'
}
