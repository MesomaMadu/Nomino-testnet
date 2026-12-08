import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'

export interface CallRow {
  id: string
  role: 'payer' | 'payee'
  counterparty: string
  state: string
  endReason: string | null
  createdAt: string
  seconds: number
  amount: string
  claimTx: string | null
  finalizeTx: string | null
  lockTx: string | null
  sessionId: `0x${string}`
  chainExpiry: number
}

export function useHistory(enabled = true) {
  return useQuery({
    queryKey: ['history'],
    queryFn: () => api<{ calls: CallRow[] }>('/calls'),
    refetchInterval: 6000,
    enabled,
  })
}

/** A call that ended with nothing owed and no time spent is shown as missed. */
export const isMissed = (c: CallRow) => c.seconds === 0 && BigInt(c.amount) === 0n
