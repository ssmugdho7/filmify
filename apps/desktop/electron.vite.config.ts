import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = resolve(__dirname, '../../shared')

export default defineConfig({
  main: { build: { externalizeDeps: true } },
  preload: { build: { externalizeDeps: true } },
  renderer: {
    resolve: { alias: { '@shared': shared, '@engine': resolve(__dirname, 'src/renderer/src/engine') } },
    server: { fs: { allow: [resolve(__dirname), shared] } },
    plugins: [react()]
  }
})
