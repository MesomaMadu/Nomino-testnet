import { useEffect, useState } from 'react'

/** Origins Privy must allow: this page, and every page that frames it (the Studio preview sits inside another site). */
function pageOrigins(): string[] {
  const ancestors = Array.from(window.location.ancestorOrigins ?? [])
  return Array.from(new Set([window.location.origin, ...ancestors]))
}

/** Shown when Privy has not become ready: almost always the site is missing from its allowed origins. */
export function PrivyStuckHint({ loading }: { loading: boolean }) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!loading) return
    const t = setTimeout(() => setLate(true), 8000)
    return () => clearTimeout(t)
  }, [loading])
  if (!loading || !late) return null
  return (
    <div className="mt-3 rounded-2xl bg-chip p-3 text-xs text-mute">
      <p className="text-pretty">Sign-in is taking longer than it should. In the Privy dashboard, add these under allowed origins, save, then reload this page:</p>
      <ul className="mono mt-2 break-all select-all">
        {pageOrigins().map((o) => (
          <li key={o}>{o}</li>
        ))}
      </ul>
    </div>
  )
}
