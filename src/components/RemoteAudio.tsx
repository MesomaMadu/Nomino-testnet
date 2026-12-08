import { useEffect, useRef } from 'react'

/** Plays the other person's audio. Mounted once at the top of the app so a minimised call keeps playing. */
export function RemoteAudio({ stream, volume = 1 }: { stream: MediaStream | null; volume?: number }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = stream
    if (stream) void el.play().catch(() => {})
  }, [stream])
  useEffect(() => {
    if (ref.current) ref.current.volume = Math.max(0, Math.min(1, volume))
  }, [volume])
  return <audio ref={ref} autoPlay playsInline />
}
