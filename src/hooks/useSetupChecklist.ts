import { useMe } from '@/lib/api'
import { useFlag } from '@/lib/flags'
import { useUsdcBalance } from '@/lib/balance'

/** Spec 10.2 and 10.3: the caller's six steps and the callee's four, with live progress. Shared by app and web. */
export function useSetupChecklist({ connected, onArcTestnet, signedIn }: { connected: boolean; onArcTestnet: boolean; signedIn: boolean }) {
  const { data: me } = useMe(signedIn)
  const { data: balance } = useUsdcBalance()
  const mic = useFlag('micTest')
  const ack = useFlag('billingAck')

  const caller = [window.isSecureContext, connected && onArcTestnet, signedIn, balance !== undefined && balance > 0n, mic, ack]
  const user = me?.user
  const callee = [caller.slice(0, 4).every(Boolean), Boolean(user?.handle && user.ratePerSecond), me?.settlerReady === true, user?.available === true]
  return {
    caller,
    callee,
    callerDone: caller.every(Boolean),
    calleeDone: callee.every(Boolean),
    doneCount: caller.filter(Boolean).length,
  }
}

export type SetupChecklist = ReturnType<typeof useSetupChecklist>
