import { useEffect, useState } from 'react'

/**
 * Live local-timezone clock synced across greetings, Today call filters,
 * and call history timestamps. Refreshes automatically every 30 s and
 * immediately whenever the browser tab becomes visible again.
 */
export function useSyncedClock(intervalMs = 30_000): Date {
  const [now, setNow] = useState<Date>(() => new Date())

  useEffect(() => {
    const sync = () => setNow(new Date())
    const timer = window.setInterval(sync, intervalMs)
    const onVis = () => {
      if (document.visibilityState === 'visible') sync()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [intervalMs])

  return now
}

export function getTimeGreeting(now: Date): string {
  const hour = now.getHours()
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  if (hour >= 17 && hour < 22) return 'Good evening'
  return 'Good night'
}

export function formatLiveDateTime(now: Date): string {
  const datePart = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
  const timePart = now.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${datePart} · ${timePart}`
}

export function isSameLocalDay(iso: string, now: Date): boolean {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return false
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

export function formatCallTimestamp(iso: string, now: Date = new Date()): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''

  const timePart = d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })

  if (isSameLocalDay(iso, now)) {
    return `Today · ${timePart}`
  }

  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return `Yesterday · ${timePart}`
  }

  const datePart = d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  })
  return `${datePart} · ${timePart}`
}
