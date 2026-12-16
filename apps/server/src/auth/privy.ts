import { importSPKI, jwtVerify, type CryptoKey, type KeyObject } from 'jose'
import { config } from '../config.ts'
import { log } from '../log.ts'

/**
 * Privy sign-in, server side.
 *  - The browser sends the access token Privy issued after Google sign-in.
 *  - The token is an ES256 JWT. It is checked locally against the verification key that Privy publishes
 *    for this app (issuer, audience, expiry, algorithm). No wallet is involved.
 *  - The wallet address is never taken from the browser: the server asks Privy which embedded wallets
 *    belong to the user, using the app secret.
 */

type VerifyKey = CryptoKey | KeyObject | Uint8Array

let cached: { key: VerifyKey; at: number } | null = null
const KEY_TTL_MS = 60 * 60 * 1000

async function fetchVerificationKey(): Promise<VerifyKey> {
  const { appId, authBase } = config.privy
  if (!appId) throw new Error('privy-not-configured')
  const res = await fetch(`${authBase}/api/v1/apps/${appId}`, { headers: { 'privy-app-id': appId }, signal: AbortSignal.timeout(8_000) })
  if (!res.ok) throw new Error(`privy-config-${res.status}`)
  const body = (await res.json()) as { verification_key?: string }
  if (!body.verification_key) throw new Error('privy-no-verification-key')
  const pem = body.verification_key.replace(/\\n/g, '\n')
  return importSPKI(pem, 'ES256')
}

async function verificationKey(force = false): Promise<VerifyKey> {
  if (!force && cached && Date.now() - cached.at < KEY_TTL_MS) return cached.key
  const key = await fetchVerificationKey()
  cached = { key, at: Date.now() }
  return key
}

export function privyConfigured(): boolean {
  return Boolean(config.privy.appId && config.privy.appSecret)
}

/** Returns the user's Privy id, or null when the token is not valid for this app. */
export async function verifyPrivyToken(token: string): Promise<{ did: string } | null> {
  const appId = config.privy.appId
  if (!appId) return null
  const check = async (key: VerifyKey) =>
    jwtVerify(token, key, { issuer: 'privy.io', audience: appId, algorithms: ['ES256'], clockTolerance: 5 })
  try {
    let result
    try {
      result = await check(await verificationKey())
    } catch (err) {
      // A rotated key looks like a bad signature: fetch the key again once before refusing.
      if ((err as { code?: string }).code !== 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED') throw err
      result = await check(await verificationKey(true))
    }
    const sub = result.payload.sub
    if (typeof sub !== 'string' || !/^did:privy:[A-Za-z0-9]+$/.test(sub)) return null
    return { did: sub }
  } catch (err) {
    const code = (err as { code?: string }).code ?? 'unknown'
    // Expected refusals are quiet; a failure to reach Privy is worth a warning.
    if (code === 'unknown' || String(code).startsWith('privy') || (err as Error).message?.startsWith('privy-')) {
      log.warn('privy token check could not run', { error: err })
    }
    return null
  }
}

export interface PrivyWallets {
  /** Embedded Ethereum wallets (created or imported through Privy), lowercase. */
  embedded: string[]
  /** Primary verified email from Google OAuth or Email login, if present. */
  email: string | null
}

interface LinkedAccount {
  type?: string
  address?: string
  email?: string
  chain_type?: string
  wallet_client_type?: string
  wallet_client?: string
  connector_type?: string
}

/** Wallets & verified email Privy holds for this user. External wallets and smart wallets are not payers in version 1. */
export async function getPrivyWallets(did: string): Promise<PrivyWallets> {
  const { appId, appSecret, apiBase } = config.privy
  if (!appId || !appSecret) throw new Error('privy-not-configured')
  const res = await fetch(`${apiBase}/v1/users/${encodeURIComponent(did)}`, {
    headers: {
      'privy-app-id': appId,
      authorization: `Basic ${Buffer.from(`${appId}:${appSecret}`).toString('base64')}`,
    },
    signal: AbortSignal.timeout(8_000),
  })
  if (res.status === 404) return { embedded: [], email: null }
  if (!res.ok) throw new Error(`privy-user-${res.status}`)
  const body = (await res.json()) as { linked_accounts?: LinkedAccount[] }
  const linked = body.linked_accounts ?? []
  const embedded = linked
    .filter((a) => a.type === 'wallet' && typeof a.address === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a.address))
    .filter((a) => (a.chain_type ?? 'ethereum') === 'ethereum')
    .filter((a) => /privy/i.test(String(a.wallet_client_type ?? a.wallet_client ?? '')) || a.connector_type === 'embedded')
    .map((a) => a.address!.toLowerCase())
  const googleEmail = linked.find((a) => a.type === 'google_oauth' && typeof a.email === 'string')?.email
  const directEmail = linked.find((a) => a.type === 'email' && typeof a.address === 'string')?.address
  const rawEmail = (googleEmail ?? directEmail ?? '').trim().toLowerCase()
  const email = rawEmail.includes('@') ? rawEmail : null
  return { embedded: [...new Set(embedded)], email }
}
