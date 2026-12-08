/** Speech preferences stay optional so a headset or browser can use its supported settings. */
export const voiceCapture: MediaStreamConstraints = {
  audio: {
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: true },
    autoGainControl: { ideal: true },
    channelCount: { ideal: 1 },
  },
  video: false,
}
