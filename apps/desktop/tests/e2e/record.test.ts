// Screen Record end to end with a synthetic screen (CHALCHITRA_FAKE_CAPTURE): countdown, record ~2 s, stop, and the
// recording lands on the timeline with its cursor path, a click and cursor effects switched on.
import { mkdtempSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright-core'

const dir = mkdtempSync(join(tmpdir(), 'chalchitra-record-'))
let app: ElectronApplication
let page: Page

beforeAll(async () => {
  app = await electron.launch({ args: ['.'], cwd: resolve(__dirname, '../..'), env: { ...process.env, CHALCHITRA_FAKE_CAPTURE: '1', CHALCHITRA_RECORD_DIR: dir } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
})
afterAll(async () => { await app?.close() })

describe('screen recording', () => {
  it('records, stops and puts the recording with its cursor data on the timeline', async () => {
    await page.click('[data-testid=tool-record]')
    await page.locator('label:has-text("Microphone") input').uncheck()
    await page.click('[data-testid=record-start]')
    await page.waitForSelector('[data-testid=record-stop]', { timeout: 15_000 })
    await page.waitForTimeout(2200)
    await page.click('[data-testid=record-stop]')
    await page.waitForSelector('[data-testid=record-stop]', { state: 'detached', timeout: 30_000 })
    await expect.poll(() => page.locator('[data-testid=clip]').count()).toBe(1)

    const files = readdirSync(dir)
    expect(files).toHaveLength(1)
    expect(statSync(join(dir, files[0])).size).toBeGreaterThan(10_000)
    // The new clip is selected; the Inspector shows cursor effects with the one click.
    await expect.poll(() => page.locator('[data-testid=inspector]').textContent()).toContain('1 × Click')
    const duration = await page.locator('.transport .time').textContent()
    expect(duration).toMatch(/0:0[1-3]/)
  })
})
