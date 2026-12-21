// Never expose pre-v4 payment or voucher routes through the public application.
export function allowedPath(path: string) {
  return path.startsWith('/web/') ||
    /^\/usernames\/[a-z0-9_]{1,40}$/i.test(path) ||
    ['/auth/native-code', '/auth/native-exchange', '/auth/native-refresh', '/auth/native-revoke',
     '/auth/privy', '/auth/logout', '/me/wallet', '/me/username', '/turn-credentials', '/healthz'].includes(path)
}
