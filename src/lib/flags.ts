import { useSyncExternalStore } from 'react'

/** Small per-browser flags (onboarding progress). Nothing here is sensitive. */
export type Flag = 'micTest' | 'billingAck'

const key = (f: Flag) => `calls.${f}`
const EVENT = 'calls:flags'

/** Storage can be blocked (private mode, strict settings): flags then simply stay off for this visit. */
export function readStored(name: string): boolean {
  try {
    return localStorage.getItem(name) === '1'
  } catch {
    return false
  }
}

export function writeStored(name: string, on: boolean) {
  try {
    localStorage.setItem(name, on ? '1' : '0')
  } catch {
    /* not persisted */
  }
}

export function getFlag(f: Flag): boolean {
  return readStored(key(f))
}

export function setFlag(f: Flag, on: boolean) {
  writeStored(key(f), on)
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

export function useFlag(f: Flag): boolean {
  return useSyncExternalStore(subscribe, () => getFlag(f))
}
