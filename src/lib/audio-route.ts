import { Capacitor, registerPlugin } from '@capacitor/core'

interface AudioRoutePlugin {
  startCallAudio(options: { speaker: boolean }): Promise<{ speaker: boolean }>
  setSpeaker(options: { enabled: boolean }): Promise<{ speaker: boolean }>
  stopCallAudio(): Promise<{ speaker: boolean }>
}

const AudioRoute = registerPlugin<AudioRoutePlugin>('AudioRoute')

export function isNativeAudioRouteSupported(): boolean {
  return Capacitor.isNativePlatform()
}

export async function startCallAudio(speaker = false): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await AudioRoute.startCallAudio({ speaker }).catch(() => {})
}

export async function setSpeakerMode(enabled: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await AudioRoute.setSpeaker({ enabled }).catch(() => {})
}

export async function stopCallAudio(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await AudioRoute.stopCallAudio().catch(() => {})
}
