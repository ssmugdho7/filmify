import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// Runs the built app (out/) in Electron to export real MP4 files, then checks them from Node.
export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, '../../shared') } },
  test: { include: ['tests/e2e/**/*.test.ts', 'tests/packaged/**/*.test.ts'], environment: 'node', testTimeout: 240_000, hookTimeout: 240_000, fileParallelism: false,
    // CI virtual machines are slow to screenshot and render; poll for up to 10 s.
    expect: { poll: { timeout: 10_000 } } }
})
