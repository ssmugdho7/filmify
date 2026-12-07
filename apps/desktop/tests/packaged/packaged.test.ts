// Runs the packaged app (what the .dmg / .exe installs) to catch packaging mistakes the dev build cannot show:
// bundled templates, fonts and sounds, the voice sidecar, the speech-recognition runtime, and a real MP4 export.
//   CHALCHITRA_PACKAGED_APP=<path to the app's executable> npx vitest run --config vitest.export.config.ts tests/packaged
import { existsSync, mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ElectronApplication, Page } from 'playwright-core'
import { answerDialogs, launch, state } from '../e2e/helpers'

const exe = process.env.CHALCHITRA_PACKAGED_APP
const dir = mkdtempSync(join(tmpdir(), 'chalchitra-packaged-'))
let app: ElectronApplication
let page: Page
const errors: string[] = []

describe.skipIf(!exe)('packaged app', () => {
  beforeAll(async () => {
    ;({ app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') }))
    page.on('pageerror', (e) => errors.push(String(e)))
  })
  afterAll(async () => { await app?.close() })

  it('is the packaged build and carries its resources', async () => {
    const r = await app.evaluate(({ app: a }) => {
      const fs = process.getBuiltinModule('fs') as typeof import('fs')
      const res = process.resourcesPath
      return { packaged: a.isPackaged, version: a.getVersion(), sidecar: fs.existsSync(`${res}/sidecar/voice_server.py`),
        templates: fs.existsSync(`${res}/shared/templates`) || fs.existsSync(`${res}/shared/ads`), fonts: fs.readdirSync(`${res}/shared/assets/fonts`).length,
        music: fs.readdirSync(`${res}/shared/assets/music`).length, tours: fs.existsSync(`${res}/shared/tours/tours.json`) }
    })
    expect(r.packaged).toBe(true)
    expect(r.sidecar).toBe(true)
    expect(r.tours).toBe(true)
    expect(r.fonts).toBeGreaterThan(10)
    expect(r.music).toBeGreaterThanOrEqual(4)
  })

  it('loads the bundled Bangla fonts', async () => {
    await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Hind Siliguri"', 'বাংলা'))).toBe(true)
  })

  it('opens every page without errors', async () => {
    for (const p of ['content', 'ad', 'editor', 'captions', 'voice', 'myVoices', 'music', 'brand', 'learn', 'settings', 'home']) {
      await page.click(`[data-testid=nav-${p}]`)
      await page.waitForTimeout(300)
    }
    await page.click('[data-testid=tool-record]')
    await page.waitForTimeout(500)
    expect(errors).toEqual([])
  })

  it('builds an ad from the bundled templates and exports a real MP4', async () => {
    await page.click('[data-testid=nav-ad]')
    await page.fill('[data-testid=ad-product]', 'Packaged test')
    await page.click('[data-testid=ad-next]')
    await page.click('[data-testid=ad-next]')
    await page.waitForSelector('[data-testid=ad-hook]')
    await page.click('[data-testid=ad-next]')
    await page.click('[data-testid=ad-voice-none]')
    await page.click('[data-testid=ad-next]')
    await page.waitForSelector('[data-testid=ad-export]', { timeout: 60_000 })
    expect(await state<number>(page, '(s) => s.project.tracks.reduce((n, t) => n + t.clips.length, 0)')).toBeGreaterThan(3)
    const out = join(dir, 'ad.mp4')
    await answerDialogs(app, [], out)
    await page.click('[data-testid=ad-export]')
    await page.click('[data-testid=export-go]')
    await page.waitForSelector('[data-testid=export-close]', { timeout: 200_000 })
    expect(await page.locator('.jobs .error').count()).toBe(0)
    expect(existsSync(out) && statSync(out).size).toBeGreaterThan(100_000)
    expect(errors).toEqual([])
  })
})
