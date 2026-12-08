import { useState } from 'react'
import { Copy, QrCode, Share2, Fingerprint } from 'lucide-react'
import { buildShareLink } from '@/lib/share'
import { formatId } from '@shared/nomino-id'
import type { Account } from './workspace-types'
import type { Run } from './CallPanel'

export function IdentityCard({ account, run }: { account?: Account | null; run: Run }) {
  const [qr, setQr] = useState('')
  const [showQr, setShowQr] = useState(false)

  async function openQr() {
    if (!account) return
    if (!qr) {
      const [encoder, url] = await Promise.all([import('qrcode'), buildShareLink('/id/' + account.nominoId)])
      setQr(await encoder.default.toDataURL(url, { width: 208, margin: 4 }))
    }
    setShowQr((v) => !v)
  }

  return (
    <section className="ws-identity" aria-label="Your calling identity">
      <div className="ws-identity-art" aria-hidden="true"></div>
      <div className="ws-identity-info">
        <Fingerprint size={22} strokeWidth={1.4} />
        <h2>Your Nomino ID</h2>
        {account ? (
          <>
            <p className="ws-id">{formatId(account.nominoId)}</p>
            {account.handle && <p>@{account.handle}</p>}
          </>
        ) : (
          <p>Sign in to get your own dialable ID and share a link to call you.</p>
        )}
      </div>
      {account && (
        <>
          <div className="ws-actions">
            <button
              className="ws-glass"
              title="Copy Nomino ID"
              onClick={() =>
                void run(() => navigator.clipboard.writeText(formatId(account.nominoId)), 'Nomino ID copied.')
              }
            >
              <Copy size={15} />
              Copy ID
            </button>
            <button
              className="ws-glass"
              title="Copy call link"
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(
                    await buildShareLink(account.handle ? '/@' + account.handle : '/id/' + account.nominoId),
                  )
                }, 'Call link copied.')
              }
            >
              <Share2 size={15} />
              Link
            </button>
            <button
              className="ws-glass"
              title="Show QR code"
              aria-label="Show QR code"
              aria-expanded={showQr}
              onClick={() => void run(openQr)}
            >
              <QrCode size={16} />
            </button>
          </div>
          {showQr && qr && (
            <img
              className="ws-qr"
              src={qr}
              width="208"
              height="208"
              alt="QR code for your public Nomino call link"
            />
          )}
        </>
      )}
    </section>
  )
}
