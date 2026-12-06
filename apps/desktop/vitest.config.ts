import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, '../../shared'), '@engine': resolve(__dirname, 'src/renderer/src/engine') } },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' }
})
