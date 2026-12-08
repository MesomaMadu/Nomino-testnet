import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { WebWelcomeView } from './auth-views'
import { WebAuthShell } from './WebAuthShell'
import { dialTarget } from '@shared/nomino-id'
import { installShareSync } from '@/lib/share'
import '../index.css'

installShareSync()
const Bridge = lazy(() => import('./AppBridge'))
function Welcome({ error }: { error?: string }) {
  return <WebAuthShell stage="welcome"><WebWelcomeView busy error={error ?? null} onGoogle={() => {}} onEmail={() => {}} /></WebAuthShell>
}
async function start() {
  const root = createRoot(document.getElementById('root')!)
  root.render(<Welcome />)
  let appId = import.meta.env.VITE_PRIVY_APP_ID?.trim()
  if (!appId) {
    try {
      const res = await fetch('/api/web/config', { signal: AbortSignal.timeout(4000) })
      if (res.ok) appId = (await res.json()).privyAppId
    } catch { /* Render the configuration message below. */ }
  }
  const [first, id] = location.pathname.split('/').filter(Boolean)
  const target = dialTarget(first === 'id' ? id ?? '' : first?.startsWith('@') ? first : '')
  if (target) sessionStorage.setItem('nomino:pending-target', target)
  root.render(<StrictMode>{appId
    ? <Suspense fallback={<Welcome />}><Bridge appId={appId} /></Suspense>
    : <Welcome error="Privy sign-in needs an app ID. Check the local configuration and reload." />}</StrictMode>)
}
void start()
if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('/sw.js').catch(() => {})
