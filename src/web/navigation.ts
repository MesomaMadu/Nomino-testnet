import { useSyncExternalStore } from 'react'
import type { WebPage } from './types'

const paths: Record<WebPage, string> = {
  overview: '/app/dashboard',
  calls: '/app/calls',
  wallet: '/app/wallets',
  account: '/app/settings',
}

const aliases: Record<string, WebPage> = {
  '/app/dashboard': 'overview',
  '/app/calls': 'calls',
  '/app/wallets': 'wallet',
  '/app/wallet': 'wallet',
  '/app/settings': 'account',
  '/app/account': 'account',
}

function subscribe(change: () => void) {
  window.addEventListener('popstate', change)
  return () => window.removeEventListener('popstate', change)
}
export function useWebLocation() {
  return useSyncExternalStore(subscribe, () => location.pathname.replace(/\/$/, ''))
}
export function pageAt(path: string): WebPage | undefined {
  return aliases[path.toLowerCase()]
}
export function pathFor(page: WebPage): string {
  return paths[page]
}
export function navigate(page: WebPage | 'onboarding', replace = false) {
  const path = page === 'onboarding' ? '/app' : paths[page]
  if (path === location.pathname) return
  if (replace) history.replaceState(history.state, '', path)
  else history.pushState(null, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
