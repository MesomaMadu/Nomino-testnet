import type { ReactNode } from 'react'

const W = 390
const H = 844

/**
 * A phone that shows a real Nomino screen. The screen renders at full size inside a scaled box, so the pieces that are
 * positioned against the screen edge (the bottom bar, the call button) stay inside the phone. It is for show only:
 * inert, so nothing in it can be focused or tapped.
 */
export function PhoneFrame({ scale = 0.6, children, className = '' }: { scale?: number; children: ReactNode; className?: string }) {
  const bezel = 11
  return (
    <div
      className={`relative shrink-0 bg-ink shadow-[0_30px_60px_-20px_rgba(29,35,48,0.45),0_0_0_1.5px_#2b3446_inset] ${className}`}
      style={{ width: W * scale + bezel * 2, height: H * scale + bezel * 2, borderRadius: 46 * scale + 8, padding: bezel }}
    >
      <div className="relative overflow-hidden bg-white" style={{ width: W * scale, height: H * scale, borderRadius: 40 * scale + 4 }}>
        <div
          className="phone-screen absolute left-0 top-0 origin-top-left"
          style={{ width: W, height: H, transform: `scale(${scale})` }}
          aria-hidden="true"
          {...({ inert: '' } as object)}
        >
          {children}
        </div>
      </div>
      <span
        className="absolute left-1/2 top-[15px] h-[18px] w-[64px] -translate-x-1/2 rounded-full bg-ink"
        style={{ transform: `translateX(-50%) scale(${Math.max(scale, 0.7)})` }}
      />
    </div>
  )
}
