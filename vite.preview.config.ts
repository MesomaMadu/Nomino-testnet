import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

/** Builds the design preview (src/preview) on its own: mock data only, no wallet, auth or server code. */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  build: { outDir: 'dist-preview', rollupOptions: { input: path.resolve(__dirname, 'preview.html') } },
})
