import { createHmac } from 'node:crypto'
import { config } from '../config.ts'

/**
 * ICE servers for one user. When TURN is configured, credentials are time-limited and
 * derived from a shared secret (the coturn "REST API" scheme): username is "expiry:userId",
 * credential is base64(HMAC-SHA1(secret, username)). The relay can verify them without
 * calling us, and they stop working after the TTL.
 */

export interface IceServer {
  urls: string[]
  username?: string
  credential?: string
}

export interface TurnCredentials {
  iceServers: IceServer[]
  turn: boolean
  ttlSeconds: number
}

export function turnCredentialsFor(userId: string, now = Date.now()): TurnCredentials {
  const servers: IceServer[] = config.stunUrls.length ? [{ urls: [...config.stunUrls] }] : []
  if (config.turnUrls.length === 0 || !config.turnSecret) {
    return { iceServers: servers, turn: false, ttlSeconds: 0 }
  }
  const expiry = Math.floor(now / 1000) + config.turnTtlSeconds
  const username = `${expiry}:${userId}`
  const credential = createHmac('sha1', config.turnSecret).update(username).digest('base64')
  servers.push({ urls: [...config.turnUrls], username, credential })
  return { iceServers: servers, turn: true, ttlSeconds: config.turnTtlSeconds }
}
