import { importPKCS8, SignJWT } from 'jose'
import { z } from 'zod'
import { db } from '../db/index.ts'
import { config } from '../config.ts'

const credentials = z.object({
  project_id: z.string().regex(/^[a-z0-9-]+$/),
  client_email: z.email(),
  private_key: z.string(),
})
type Credentials = z.infer<typeof credentials>
let cached: { value: string, until: number } | undefined
async function bearer(account: Credentials) {
  if (cached && cached.until > Date.now()) return cached.value
  const endpoint = 'https://oauth2.googleapis.com/token'
  const key = await importPKCS8(account.private_key, 'RS256')
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256' }).setIssuer(account.client_email).setAudience(endpoint)
    .setIssuedAt().setExpirationTime('5m').sign(key)
  const response = await fetch(endpoint, {
    method: 'POST', signal: AbortSignal.timeout(1800),
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  if (!response.ok) throw Error('push-authorization')
  const token = z.object({ access_token: z.string(), expires_in: z.number() }).parse(await response.json())
  cached = { value: token.access_token, until: Date.now() + (token.expires_in - 60) * 1000 }
  return cached.value
}

export async function androidPush(owner: string, callId: string, expiresAt: number, cancel = false) {
  if (!process.env.FCM_SERVICE_ACCOUNT_JSON) return
  const account = credentials.parse(JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON))
  const { rows } = await db().query(
    "select token from android_push where owner=$1 and updated_at>now()-interval '30 days' order by updated_at desc limit $2",
    [owner, config.maxPushSubscriptions])
  if (!rows.length) return
  const auth = await bearer(account)
  const ttl = cancel ? 30 : Math.floor((expiresAt - Date.now()) / 1000)
  if (ttl <= 0) return
  await Promise.allSettled(rows.map(async ({ token }) => {
    const result = await fetch('https://fcm.googleapis.com/v1/projects/' + account.project_id + '/messages:send', {
      method: 'POST', signal: AbortSignal.timeout(2200),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth },
      body: JSON.stringify({ message: {
        token, data: { callId, expiresAt: String(expiresAt), action: cancel ? 'cancel' : 'invite' },
        android: { priority: 'HIGH', ttl: ttl + 's', collapse_key: 'nomino-call' },
      } }),
    })
    if (result.status === 401) cached = undefined
    if (result.status === 404 && (await result.text()).includes('UNREGISTERED'))
      await db().query('delete from android_push where owner=$1 and token=$2', [owner, token])
  }))
}
