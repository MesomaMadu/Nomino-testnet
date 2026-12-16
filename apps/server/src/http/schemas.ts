/**
 * JSON schemas for every route with a body (Fastify validates them before the handler runs).
 * `additionalProperties: false` rejects unknown fields (R17); sizes are capped. Amounts are
 * decimal integer strings in 6-decimal ERC-20 units, never floats (R5).
 */

const amount = { type: 'string', pattern: '^[1-9][0-9]{0,77}$' } as const

/** The access token Privy issued after Google sign-in: a compact JWT (three base64url parts). */
export const privyBody = {
  type: 'object',
  additionalProperties: false,
  required: ['accessToken'],
  properties: {
    accessToken: { type: 'string', pattern: '^[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$', minLength: 20, maxLength: 4096 },
  },
} as const

export const usernameBody = {
  type: 'object',
  additionalProperties: false,
  required: ['username'],
  properties: { username: { type: 'string', pattern: '^[a-zA-Z0-9_]{3,20}$' } },
} as const

export const walletBody = {
  type: 'object',
  additionalProperties: false,
  required: ['address'],
  properties: { address: { type: 'string', pattern: '^0x[0-9a-fA-F]{40}$' } },
} as const

export const profileBody = {
  type: 'object',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    ratePerSecond: { anyOf: [amount, { type: 'null' }] },
    available: { type: 'boolean' },
  },
} as const

export const createCallBody = {
  type: 'object',
  additionalProperties: false,
  required: ['payee', 'budget'],
  properties: {
    payee: { type: 'string', pattern: '^[a-zA-Z0-9_]{3,20}$' },
    budget: amount,
    /** The rate the payer saw. If the callee changed it since, the call is refused (409). */
    ratePerSecond: amount,
  },
} as const

export const lockBody = {
  type: 'object',
  additionalProperties: false,
  required: ['txHash'],
  properties: { txHash: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$' } },
} as const

export const nativeExchangeBody = {
  type: 'object',
  additionalProperties: false,
  required: ['code'],
  properties: { code: { type: 'string', pattern: '^[A-Za-z0-9_-]{32,128}$' } },
} as const

export const nativeRefreshBody = {
  type: 'object',
  additionalProperties: false,
  required: ['refreshToken'],
  properties: { refreshToken: { type: 'string', pattern: '^[A-Za-z0-9_-]{32,128}$' } },
} as const
