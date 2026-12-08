import type { ReactNode } from 'react'
import type { CallForm } from '@/hooks/useCallForm'
import { CallDock, type CallDockProps } from '@/web/CallDock'
import { Frame, type FrameProps } from '@/web/Frame'
import { NewCallDialog } from '@/web/NewCallDialog'
import { AccountPage, type AccountPageProps } from '@/web/pages/Account'
import { CallsPage, type CallsPageProps } from '@/web/pages/Calls'
import { Overview, type OverviewProps } from '@/web/pages/Overview'
import { WalletPage, type WalletPageProps } from '@/web/pages/Wallet'

/** The whole signed-in web experience, drawn from props. The container (or the design preview) supplies the data. */

export interface DashboardProps {
  frame: Omit<FrameProps, 'children'>
  overview: OverviewProps
  calls: CallsPageProps
  wallet: WalletPageProps
  account: AccountPageProps
  dialog: { open: boolean; form: CallForm; onClose: () => void; footer?: ReactNode }
  dock: CallDockProps
}

export function Dashboard({ frame, overview, calls, wallet, account, dialog, dock }: DashboardProps) {
  return (
    <>
      <Frame {...frame}>
        {frame.page === 'overview' && <Overview {...overview} />}
        {frame.page === 'calls' && <CallsPage {...calls} />}
        {frame.page === 'wallet' && <WalletPage {...wallet} />}
        {frame.page === 'account' && <AccountPage {...account} />}
      </Frame>
      <NewCallDialog {...dialog} />
      <CallDock {...dock} />
    </>
  )
}
