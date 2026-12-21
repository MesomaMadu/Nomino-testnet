import webpush from 'web-push'
import { db } from '../db/index.ts'
import { config } from '../config.ts'

export const pushKey = process.env.WEB_PUSH_PUBLIC_KEY ?? ''
const configured = Boolean(pushKey && process.env.WEB_PUSH_PRIVATE_KEY && process.env.WEB_PUSH_SUBJECT)
if (configured)
  webpush.setVapidDetails(process.env.WEB_PUSH_SUBJECT!, pushKey, process.env.WEB_PUSH_PRIVATE_KEY!)
export function validPushEndpoint(raw: string) {
  try {
    const url = new URL(raw)
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.hostname === 'fcm.googleapis.com' ||
        url.hostname.endsWith('.push.apple.com') ||
        url.hostname.endsWith('.push.services.mozilla.com') ||
        url.hostname.endsWith('.notify.windows.com'))
    )
  } catch {
    return false
  }
}
export async function notifyInvite(userId: string, callId: string, expiresAt: number, cancel = false) {
  if (!configured) return
  const { rows } = await db().query(
    'select endpoint,keys from web_push where owner=$1 order by last_used_at desc,endpoint limit $2',
    [userId, config.maxPushSubscriptions],
  )
  await Promise.allSettled(
    rows.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify({ callId, expiresAt, cancel }),
          { TTL: cancel ? 30 : Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)), timeout: 4000 },
        )
      } catch (e) {
        if ([404, 410].includes((e as { statusCode: number }).statusCode))
          await db().query('delete from web_push where owner=$1 and endpoint=$2', [userId, sub.endpoint])
      }
    }),
  )
}
