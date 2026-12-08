import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { existsSync, renameSync } from 'node:fs'
import inject from '@rollup/plugin-inject'
import { createRequire } from 'node:module'

const requireModule = createRequire(import.meta.url)

/** Builds the mobile web bundle (mobile.html -> dist-mobile/index.html) for Capacitor Android packaging. */
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'rename-mobile-html',
      closeBundle() {
        const from = fileURLToPath(new URL('./dist-mobile/mobile.html', import.meta.url))
        const to = fileURLToPath(new URL('./dist-mobile/index.html', import.meta.url))
        if (existsSync(from)) renameSync(from, to)
      },
    },
  ],
  define: { global: 'globalThis' },
  build: {
    outDir: 'dist-mobile',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      plugins: [inject({ include: /\.[cm]?js$/, Buffer: ['buffer', 'Buffer'], process: 'process/browser' })],
      input: {
        index: fileURLToPath(new URL('./mobile.html', import.meta.url)),
      },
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
})
