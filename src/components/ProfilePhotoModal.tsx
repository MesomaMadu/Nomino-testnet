import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, Image as ImageIcon, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { SILK } from '@/ui/motion'

const AVATAR_EVENT = 'nomino:profile-photo-updated'

function storageKey(handle: string) {
  const clean = handle.replace(/^@/, '').trim().toLowerCase() || 'default'
  return `nomino:profile-photo:${clean}`
}

export function useProfilePhoto(handle: string, serverUrl?: string | null) {
  const key = storageKey(handle)
  const [localPhoto, setLocalPhoto] = useState<string | null>(() => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  })

  useEffect(() => {
    if (!serverUrl) return
    try {
      if (!localStorage.getItem(key)) localStorage.setItem(key, serverUrl)
    } catch {
      // Ignore storage errors
    }
  }, [key, serverUrl])

  useEffect(() => {
    function sync() {
      try {
        setLocalPhoto(localStorage.getItem(key))
      } catch {
        setLocalPhoto(null)
      }
    }
    window.addEventListener(AVATAR_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(AVATAR_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [key])

  const photo = localPhoto ?? serverUrl ?? null

  function savePhoto(dataUrl: string | null) {
    try {
      if (dataUrl) localStorage.setItem(key, dataUrl)
      else localStorage.removeItem(key)
      setLocalPhoto(dataUrl)
      window.dispatchEvent(new Event(AVATAR_EVENT))
    } catch {
      toast.error('Could not save profile photo in browser storage.')
    }
    void api('/web/avatar', {
      method: 'PUT',
      body: JSON.stringify({ avatarUrl: dataUrl }),
    }).catch(() => {
      // Offline / unauthenticated preview — local cache still holds it.
    })
  }

  return { photo, savePhoto }
}

function cropSquareToDataUrl(source: CanvasImageSource, width: number, height: number): string {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const minSide = Math.min(width, height)
  const sx = (width - minSide) / 2
  const sy = (height - minSide) / 2
  ctx.drawImage(source, sx, sy, minSide, minSide, 0, 0, size, size)
  return canvas.toDataURL('image/jpeg', 0.88)
}

export function ProfilePhotoModal({
  open,
  handle,
  initials,
  onClose,
}: {
  open: boolean
  handle: string
  initials: string
  onClose: () => void
}) {
  const { photo, savePhoto } = useProfilePhoto(handle)
  const galleryRef = useRef<HTMLInputElement>(null)
  const cameraFallbackRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [cameraOn, setCameraOn] = useState(false)
  const [cameraErr, setCameraErr] = useState('')

  function releaseCameraTracks() {
    for (const track of streamRef.current?.getTracks() ?? []) track.stop()
    streamRef.current = null
  }

  function stopCamera() {
    releaseCameraTracks()
    setCameraOn(false)
  }

  function handleClose() {
    stopCamera()
    setCameraErr('')
    onClose()
  }

  useEffect(() => {
    if (!open) {
      releaseCameraTracks()
      return
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        releaseCameraTracks()
        setCameraOn(false)
        setCameraErr('')
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      releaseCameraTracks()
    }
  }, [open, onClose])

  const activeCamera = open && cameraOn
  const activeCameraErr = open ? cameraErr : ''

  useEffect(() => {
    if (activeCamera && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      void videoRef.current.play().catch(() => {})
    }
  }, [activeCamera])

  function handleFile(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        savePhoto(cropSquareToDataUrl(img, img.naturalWidth, img.naturalHeight))
        toast.success('Profile photo updated.')
        onClose()
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  }

  async function startCamera() {
    setCameraErr('')
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraFallbackRef.current?.click()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOn(true)
    } catch {
      setCameraErr('Camera access was blocked or unavailable. You can still pick a photo from your device.')
      cameraFallbackRef.current?.click()
    }
  }

  function captureFromVideo() {
    const v = videoRef.current
    if (!v || !v.videoWidth || !v.videoHeight) return
    savePhoto(cropSquareToDataUrl(v, v.videoWidth, v.videoHeight))
    toast.success('Profile photo captured.')
    handleClose()
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 cursor-default bg-[#0e1626]/45 backdrop-blur-sm"
            onClick={handleClose}
          />
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Update profile photo"
            className="relative w-full max-w-[400px] overflow-hidden rounded-[28px] border border-hair bg-white p-6 shadow-[0_32px_90px_-24px_rgba(10,20,50,0.45)]"
            initial={{ opacity: 0, y: 26, scale: 1.04 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ duration: 0.52, ease: SILK }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Profile photo</h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={handleClose}
                className="grid h-9 w-9 place-items-center rounded-full bg-canvas text-ink transition hover:bg-chip"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 flex flex-col items-center">
              {activeCamera ? (
                <div className="relative h-56 w-56 overflow-hidden rounded-full border-4 border-brandSoft bg-ink shadow-inner">
                  <video ref={videoRef} playsInline muted className="h-full w-full scale-x-[-1] object-cover" />
                </div>
              ) : (
                <div className="relative grid h-28 w-28 place-items-center overflow-hidden rounded-full border-2 border-hair bg-ink text-[28px] font-semibold text-white shadow-sm">
                  {photo ? <img src={photo} alt="Profile" className="h-full w-full object-cover" /> : initials}
                </div>
              )}
              {activeCameraErr && <p className="mt-3 text-center text-[12.5px] text-bad">{activeCameraErr}</p>}
            </div>

            <input
              ref={galleryRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <input
              ref={cameraFallbackRef}
              type="file"
              accept="image/*"
              capture="user"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />

            {activeCamera ? (
              <div className="mt-6 flex gap-2.5">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="h-12 flex-1 rounded-full border border-hair bg-canvas text-[14px] font-semibold text-ink transition hover:bg-chip"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={captureFromVideo}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-ink text-[14px] font-semibold text-white transition hover:bg-inkHover"
                >
                  <Camera size={16} /> Capture
                </button>
              </div>
            ) : (
              <div className="mt-6 flex flex-col gap-2.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => galleryRef.current?.click()}
                  className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-ink text-[14px] font-semibold text-white transition-colors hover:bg-inkHover"
                >
                  <ImageIcon size={17} /> Choose from gallery
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => void startCamera()}
                  className="flex h-12 w-full items-center justify-center gap-2.5 rounded-full border border-line bg-white text-[14px] font-semibold text-ink transition-colors hover:bg-canvas"
                >
                  <Camera size={17} /> Take photo with camera
                </motion.button>
                {photo && (
                  <button
                    type="button"
                    onClick={() => {
                      savePhoto(null)
                      toast.success('Profile photo removed.')
                      onClose()
                    }}
                    className="mt-1 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full text-[13px] font-medium text-bad transition-colors hover:bg-badSoft"
                  >
                    <Trash2 size={15} /> Remove photo
                  </button>
                )}
              </div>
            )}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
