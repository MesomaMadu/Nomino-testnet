import type { CapacitorConfig } from '@capacitor/cli'

const serverUrl = process.env.CAP_SERVER_URL?.trim()

const config: CapacitorConfig = {
  appId: 'io.nomino.app',
  appName: 'Nomino',
  webDir: 'dist-mobile',
  server: serverUrl
    ? {
        url: serverUrl,
        cleartext: serverUrl.startsWith('http://localhost') || serverUrl.startsWith('http://127.0.0.1'),
      }
    : {
        androidScheme: 'https',
      },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: true,
  },
}

export default config
