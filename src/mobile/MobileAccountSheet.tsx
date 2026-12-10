import { useState } from 'react'
import { BatteryCharging, Camera, Check, Copy, QrCode, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { CALL } from '@shared/config/call'
import { dialTarget, formatId } from '@shared/nomino-id'
import { ProfilePhotoModal, useProfilePhoto } from '@/components/ProfilePhotoModal'
import { SignOutConfirmModal } from '@/components/SignOutConfirmModal'
import { buildShareLink } from '@/lib/share'
import { BG, Icon, IconButton, OutlineButton, Pill, PrimaryButton, Screen } from '@/ui/kit'
import { VoicePass } from '@/web/parts/VoicePass'
import { labelTarget, minuteRate } from '@/web/workspace-format'
import type { Account, Contact } from '@/web/workspace-types'

export function MobileAccountSheet({
  account,
  contacts,
  onSaveProfile,
  onAddContact,
  onRemoveContact,
  onSignOut,
  onClose,
}: {
  account: Account
  contacts: Contact[]
  onSaveProfile: (p: { handle: string; displayName: string; ratePerSecond: string }) => Promise<void>
  onAddContact: (target: string) => Promise<void>
  onRemoveContact: (target: string) => Promise<void>
  onSignOut: () => Promise<void>
  onClose: () => void
}) {
  const initialRate = account.ratePerSecond ?? String(CALL.DEFAULT_RATE_PER_SECOND)
  const [rate, setRate] = useState(initialRate)
  const [contactInput, setContactInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [qr, setQr] = useState('')
  const [showQr, setShowQr] = useState(false)
  const [photoOpen, setPhotoOpen] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [copiedPass, setCopiedPass] = useState(false)
  const [bgEnabled, setBgEnabled] = useState(() => {
    try {
      return localStorage.getItem('nomino:run-in-background') === '1'
    } catch {
      return false
    }
  })
  const { photo } = useProfilePhoto(account.handle ?? account.nominoId, account.avatarUrl)
  const initials = (account.handle ?? account.nominoId).replace(/^@/, '').slice(0, 2).toUpperCase() || 'NM'

  async function enableRunInBackground() {
    if ('Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => {})
    }
    try {
      localStorage.setItem('nomino:run-in-background', '1')
    } catch { /* ignore */ }
    setBgEnabled(true)
    toast.success('Background call readiness enabled. On Android, set Battery to Unrestricted in App Info for instant ringing.')
  }

  const validRate =
    /^\d{1,12}$/.test(rate) &&
    BigInt(rate) >= CALL.MIN_RATE_PER_SECOND &&
    BigInt(rate) <= CALL.MAX_RATE_PER_SECOND
  const rateSaved = account.rateConfirmed && rate === initialRate
  const parsedContact = dialTarget(contactInput)

  async function run(action: () => Promise<void>, success?: string) {
    setBusy(true)
    try {
      await action()
      if (success) toast.success(success)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleQr() {
    if (!qr) {
      const [encoder, url] = await Promise.all([import('qrcode'), buildShareLink('/id/' + account.nominoId)])
      setQr(await encoder.default.toDataURL(url, { width: 200, margin: 3 }))
    }
    setShowQr((v) => !v)
  }

  return (
    <Screen bg={BG.canvas}>
      <div className="flex flex-col gap-4 px-5 pb-14 pt-7">
        <div className="flex items-center justify-between">
          <span className="text-[26px] font-bold tracking-[-0.03em]">Account</span>
          <IconButton label="Close" onClick={onClose}>
            <Icon name="close" size={22} />
          </IconButton>
        </div>

        {/* Profile Photo Updater (Gallery or Camera) */}
        <section className="flex items-center justify-between gap-4 rounded-card bg-white p-5">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => setPhotoOpen(true)}
              aria-label="Update profile photo"
              className="relative grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-ink text-base font-semibold text-white"
            >
              {photo ? <img src={photo} alt="Profile" className="h-full w-full object-cover" /> : initials}
              <span className="absolute bottom-0 right-0 grid h-5 w-5 place-items-center rounded-full border-2 border-white bg-brand text-white">
                <Camera size={10} />
              </span>
            </button>
            <div>
              <h2 className="text-[16px] font-semibold">Profile photo</h2>
              <p className="text-[12.5px] text-mute">Choose from gallery or take a photo</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPhotoOpen(true)}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-canvas px-4 text-sm font-medium text-ink"
          >
            <Camera size={14} /> Update
          </button>
        </section>

        <div className="flex flex-col gap-3">
          <VoicePass
            nominoId={formatId(account.nominoId)}
            handle={account.handle ?? ''}
            rateLabel={
              account.ratePerSecond
                ? `Rate · $${((Number(account.ratePerSecond) * 60) / 1e6).toFixed(5)}/min`
                : 'Default rate · $0.00006/min'
            }
            copied={copiedPass}
            onCopy={() => {
              void run(async () => {
                await navigator.clipboard.writeText(account.nominoId)
                setCopiedPass(true)
                setTimeout(() => setCopiedPass(false), 1800)
              }, 'Nomino ID copied.')
            }}
          />
          <section className="rounded-card bg-white p-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void run(() => navigator.clipboard.writeText(account.nominoId), 'Nomino ID copied.')}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-canvas px-4 text-sm font-medium"
              >
                <Copy size={15} /> Copy ID
              </button>
              <button
                type="button"
                onClick={() =>
                  void run(async () => {
                    const url = await buildShareLink(account.handle ? '/@' + account.handle : '/id/' + account.nominoId)
                    await navigator.clipboard.writeText(url)
                  }, 'Call link copied.')
                }
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-canvas px-4 text-sm font-medium"
              >
                <Share2 size={15} /> Copy link
              </button>
              <button
                type="button"
                aria-expanded={showQr}
                onClick={() => void run(toggleQr)}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-canvas px-4 text-sm font-medium"
              >
                <QrCode size={15} /> QR
              </button>
            </div>
            {showQr && qr && (
              <img
                src={qr}
                width={200}
                height={200}
                alt="QR code for your Nomino call link"
                className="mx-auto mt-4 rounded-2xl border border-hair"
              />
            )}
          </section>
        </div>

        <section className="rounded-card bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold">Incoming call rate</h2>
            <Pill tone={account.rateConfirmed ? 'good' : 'bad'}>
              {account.rateConfirmed ? 'Confirmed' : 'Required'}
            </Pill>
          </div>
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (validRate) {
                void run(
                  () =>
                    onSaveProfile({
                      handle: account.handle ?? '',
                      displayName: account.displayName ?? '',
                      ratePerSecond: rate,
                    }),
                  'Call rate saved.',
                )
              }
            }}
          >
            <label htmlFor="mobile-rate" className="block text-[13px] text-mute">
              USDC base units per second (1,000,000 = 1 USDC). {validRate ? minuteRate(rate) : ''}
            </label>
            <input
              id="mobile-rate"
              className="field mt-2"
              inputMode="numeric"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            <div className="mt-3">
              <PrimaryButton type="submit" disabled={!validRate || rateSaved || busy}>
                {rateSaved ? 'Rate confirmed' : 'Confirm rate'}
              </PrimaryButton>
            </div>
          </form>
        </section>

        <section className="rounded-card bg-white p-5">
          <h2 className="text-[16px] font-semibold">Contacts</h2>
          <p className="mt-1 text-[13px] text-mute">
            Add your desktop account’s Nomino ID or @handle here so it can call this phone for free.
          </p>
          <form
            className="mt-3 flex flex-col gap-2.5"
            onSubmit={(e) => {
              e.preventDefault()
              if (parsedContact) {
                void run(async () => {
                  await onAddContact(parsedContact)
                  setContactInput('')
                }, 'Contact saved.')
              }
            }}
          >
            <input
              aria-label="Contact Nomino ID or handle"
              className="field"
              placeholder="Search for ID or @"
              value={contactInput}
              onChange={(e) => setContactInput(e.target.value)}
              spellCheck={false}
              autoCapitalize="none"
            />
            <PrimaryButton type="submit" disabled={!parsedContact || busy}>
              Add contact
            </PrimaryButton>
          </form>
          {contacts.length > 0 && (
            <ul className="mt-4 divide-y divide-hair">
              {contacts.map((c) => (
                <li key={c.nominoId} className="flex items-center gap-2 py-2.5 text-sm">
                  <Check size={15} className="shrink-0 text-good" />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {c.handle ? `@${c.handle} · ` : ''}
                    {labelTarget(c.nominoId)}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => onRemoveContact(c.nominoId), 'Contact removed.')}
                    className="text-xs font-semibold text-bad disabled:opacity-50"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Run in Background Permission (Android / Mobile) */}
        <section className="rounded-card bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BatteryCharging size={18} className="text-good" />
              <h2 className="text-[16px] font-semibold">Run in background</h2>
            </div>
            <Pill tone={bgEnabled ? 'good' : 'neutral'}>{bgEnabled ? 'Enabled' : 'Off'}</Pill>
          </div>
          <p className="mt-1.5 text-[13px] leading-relaxed text-mute">
            Keep Nomino active in the background so incoming calls ring reliably even when your phone screen is locked.
          </p>
          <div className="mt-3">
            <OutlineButton onClick={() => void enableRunInBackground()} disabled={bgEnabled}>
              {bgEnabled ? 'Background running enabled' : 'Allow run in background'}
            </OutlineButton>
          </div>
        </section>

        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmSignOut(true)}
          className="h-12 rounded-full bg-white text-base font-semibold text-bad"
        >
          Sign out
        </button>
      </div>
      <ProfilePhotoModal
        open={photoOpen}
        handle={account.handle ?? account.nominoId}
        avatarUrl={account.avatarUrl}
        initials={initials}
        onClose={() => setPhotoOpen(false)}
      />
      <SignOutConfirmModal
        open={confirmSignOut}
        busy={busy}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={() => {
          setConfirmSignOut(false)
          void run(onSignOut)
        }}
      />
    </Screen>
  )
}
