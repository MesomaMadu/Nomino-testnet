import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import type { IncomingMessage, ServerResponse } from 'node:http'
import inject from '@rollup/plugin-inject'
import { createRequire } from 'node:module'

const requireModule = createRequire(import.meta.url)

const webRoutes: Plugin = {
  name: 'nomino-web-routes',
  configureServer(server) { server.middlewares.use(rewriteWebRoute) },
  configurePreviewServer(server) { server.middlewares.use(rewriteWebRoute) },
}
function rewriteWebRoute(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (/\.apk$/i.test(url.pathname)) {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive')
    res.setHeader('Content-Disposition', 'attachment; filename="Nomino-Android-14.apk"')
    next()
    return
  }
  const mobilePage = /^\/(?:mobile(?:\/.*)?|mobile\.html)\/?$/i.test(url.pathname)
  if (mobilePage && req.headers.host === '127.0.0.1:5173') {
    res.writeHead(302, { Location: 'http://localhost:5173' + url.pathname + url.search })
    res.end()
    return
  }
  if (mobilePage) {
    req.url = '/mobile.html' + url.search
    next()
    return
  }
  const webPage = /^\/(?:app(?:\/(?:dashboard|calls|wallet|account))?|@[a-z\d_]{3,20}|id\/[^/]+|app\.html)\/?$/i.test(url.pathname)
  if (webPage && req.headers.host === '127.0.0.1:5173') {
    res.writeHead(302, { Location: 'http://localhost:5173' + url.pathname + url.search })
    res.end()
    return
  }
  if (webPage) req.url = '/app.html' + url.search
  next()
}
export default defineConfig(({ mode }) => ({
  plugins: [webRoutes, react()],
  define: { global: 'globalThis' },
  build: {
    target: 'es2022',
    rollupOptions: {
      plugins: [inject({ include: /\.[cm]?js$/, Buffer: ['buffer', 'Buffer'], process: 'process/browser' })],
      input: mode === 'design-review'
        ? { landing: 'index.html', app: 'app.html', mobile: 'mobile.html', concept: 'landing-concept.html' }
        : { landing: 'index.html', app: 'app.html', mobile: 'mobile.html' },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@shared': fileURLToPath(new URL('./packages/shared/src', import.meta.url)),
      events: requireModule.resolve('events/'),
      buffer: requireModule.resolve('buffer/'),
    },
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    esbuildOptions: { inject: [fileURLToPath(new URL('./src/lib/browser-globals.mjs', import.meta.url))] },
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      '@tanstack/react-query',
      'wagmi',
      'wagmi/chains',
      'wagmi/connectors',
      'viem',
      'viem/chains',
      'framer-motion',
      'lucide-react',
      'sonner',
      'clsx',
      'tailwind-merge',
      'buffer',
      'process/browser',
      'events',
    ],
  },
  server: {
    host: '127.0.0.1',
    watch: {ignored:['**/.nomino-local/**']},
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.nomino-local/**'] },
    cors: false,
    proxy: {
      // Backend (auth + signaling). Vite strips /api, so the server sees /auth/* and /ws.
      '/api': {
        target: 'http://127.0.0.1:3001',
        ws: true,
        // Pass the browser's address on as X-Forwarded-For so per-source rate limits count real clients.
        xfwd: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
    },
  },
}))
