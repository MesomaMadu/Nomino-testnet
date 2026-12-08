import type { CapacitorConfig } from '@capacitor/cli'

const serverUrl = process.env.CAP_SERVER_URL?.trim() || 'https://usenomino.vercel.app/mobile'

const config: CapacitorConfig = {
  appId: 'io.nomino.app',
  appName: 'Nomino',
  webDir: 'dist-mobile',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://localhost') || serverUrl.startsWith('http://127.0.0.1'),
    allowNavigation: ['usenomino.vercel.app', 'nomino-testnet.vercel.app', '*.privy.io', 'accounts.google.com'],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: true,
  },
}

export default config
