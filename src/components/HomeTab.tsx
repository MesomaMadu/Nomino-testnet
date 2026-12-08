import { useMemo, useState, type ReactNode } from 'react'
import { useHistory } from '@/lib/history'
import { dateLabelFor, greetingFor, mmss, money, shortAddr, usdc, whenLabel } from '@/lib/format'
import { HomeView } from '@/ui/app-screens'

export function HomeTab({
  handle,
  lockedRaw,
  live,
  onOpenCall,
  onCallHandle,
  menu,
  onMenu,
  children,
}: {
  handle: string
  lockedRaw: bigint
  live: { peer: string; seconds: number } | null
  onOpenCall: () => void
  onCallHandle: (handle: string) => void
  menu: ReactNode
  onMenu: () => void
  children?: ReactNode
}) {
  const { data } = useHistory()
  const calls = useMemo(() => data?.calls ?? [], [data])
  const [today] = useState(() => new Date().toDateString())

  const { spent, count, recent } = useMemo(() => {
    const mine = calls.filter((c) => c.role === 'payer' && new Date(c.createdAt).toDateString() === today)
    const seen = new Set<string>()
    const people = calls
      .filter((c) => {
        if (seen.has(c.counterparty)) return false
        seen.add(c.counterparty)
        return true
      })
      .slice(0, 6)
    return { spent: mine.reduce((sum, c) => sum + BigInt(c.amount), 0n), count: mine.length, recent: people }
  }, [calls, today])

  return (
    <HomeView
      dateLabel={dateLabelFor()}
      greeting={greetingFor()}
      handle={handle}
      live={live ? { peer: shortAddr(live.peer), time: mmss(live.seconds), onOpen: onOpenCall } : null}
      escrow={usdc(lockedRaw, 2)}
      spent={money(spent)}
      spentNote={`${count} ${count === 1 ? 'call' : 'calls'}`}
      recent={recent.map((c) => ({
        name: shortAddr(c.counterparty),
        sub: `Last call ${whenLabel(c.createdAt).toLowerCase()}`,
        // Only a username can be dialled; an address-only counterparty just opens the form.
        onCall: () => onCallHandle(c.counterparty.startsWith('0x') ? '' : c.counterparty),
      }))}
      onMenu={onMenu}
      menu={menu}
    >
      {children}
    </HomeView>
  )
}
