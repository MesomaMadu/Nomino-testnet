import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { WelcomeView } from '@/ui/auth-screens'
import { dialTarget } from '@shared/nomino-id'
import '../index.css'

const MobileAppBridge = lazy(() => import('./MobileAppBridge'))

function BootScreen({ error }: { error?: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <WelcomeView busy error={error ?? null} onGoogle={() => {}} onEmail={() => {}} />
    </MotionConfig>
  )
}

async function start() {
  const root = createRoot(document.getElementById('root')!)
  root.render(<BootScreen />)

  let appId = import.meta.env.VITE_PRIVY_APP_ID?.trim()
  if (!appId) {
    try {
      const res = await fetch('/api/web/config', { signal: AbortSignal.timeout(4000) })
      if (res.ok) appId = (await res.json()).privyAppId
    } catch {
      /* Render configuration error below. */
    }
  }

  const parts = location.pathname.split('/').filter(Boolean)
  const first = parts[0] === 'mobile' ? parts[1] : parts[0]
  const id = parts[0] === 'mobile' ? parts[2] : parts[1]
  const target = dialTarget(first === 'id' ? (id ?? '') : first?.startsWith('@') ? first : '')
  if (target) sessionStorage.setItem('nomino:pending-target', target)

  root.render(
    <StrictMode>
      {appId ? (
        <Suspense fallback={<BootScreen />}>
          <MobileAppBridge appId={appId} />
        </Suspense>
      ) : (
        <BootScreen error="Could not reach the Nomino server. Make sure the desktop server is running and connected." />
      )}
    </StrictMode>,
  )
}

void start()
if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol === 'https:') {
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
}
