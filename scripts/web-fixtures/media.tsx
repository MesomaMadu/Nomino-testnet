// This entry runs only on the integration-test server with isolated session cookies.
import { createRoot } from 'react-dom/client'
import { LiveDashboard } from '../../src/web/LiveDashboard'
import { navigate, pageAt, useWebLocation } from '../../src/web/navigation'
import type { Account } from '../../src/web/workspace-types'
import { useWebCall } from '../../src/web/useWebCall'
import { RemoteAudio } from '../../src/components/RemoteAudio'
import { useEffect } from 'react'
function MediaFixture({ account }: { account: Account }) {
  const live = useWebCall(account.nominoId, () => {})
  const path = useWebLocation()
  useEffect(() => { navigate('overview', true) }, [])
  return <><RemoteAudio stream={live.remote} />
    <LiveDashboard account={account} page={pageAt(path) ?? 'overview'} wrongChain={false}
      onSwitch={async () => {}} onExport={async () => {}} {...live} /></>
}
const account = await fetch('/api/web/account').then(r => r.json())
createRoot(document.getElementById('root')!).render(<MediaFixture account={account} />)