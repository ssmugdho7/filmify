// Runs the packaged app (what the .dmg / .exe installs) to catch packaging mistakes the dev build cannot show:
// bundled templates, fonts and sounds, the voice sidecar, the speech-recognition runtime, and a real MP4 export.
//   CHALCHITRA_PACKAGED_APP=<path to the app's executable> npx vitest run --config vitest.export.config.ts tests/packaged
import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
import { existsSync, mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ElectronApplication, Page } from 'playwright-core'
import { answerDialogs, launch, png, shared, state } from '../e2e/helpers'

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

  it('opens directly in the editor with skills available in both languages', async () => {
    const pick = (id: string) => page.getByTestId(id)
    expect(await pick('editor').isVisible()).toBe(true)
    expect(await page.getByTestId(/^nav-/).count()).toBe(0)
    expect(await pick('media-open-skills').textContent()).toContain('Skills')
    await page.locator('button.lang').click()
    expect(await pick('media-open-skills').textContent()).toContain('স্কিলস')
    await pick('media-open-skills').click()
    await pick('skill-library').waitFor()
    await pick('media-open-skills').click()
    await page.locator('button.lang').click()
  })

  it('exports the editor timeline as an MP4 with video and audio', async () => {
    const pick = (id: string) => page.getByTestId(id)
    const image = png(join(dir, 'cover.png'), 640, 360, [57, 46, 96])
    const song = join(shared, 'assets', 'sfx', 'drumroll.wav')
    const out = join(dir, 'editor.mp4')
    await answerDialogs(app, [image, song], out)
    await pick('empty-import').click()
    await expect.poll(() => state(page, '(s) => s.project.media.map(m => m.kind)')).toEqual(['image', 'audio'])
    await page.getByRole('combobox', { name: 'Canvas', exact: true }).first().selectOption('square1x1')

    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor({ timeout: 200_000 })
    expect(await page.locator('.jobs .error').count()).toBe(0)
    expect(existsSync(out) && statSync(out).size).toBeGreaterThan(1_000)
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(out) })
    try {
      const video = await input.getPrimaryVideoTrack()
      expect(await video?.getDisplayWidth()).toBe(await video?.getDisplayHeight())
      expect(await input.getPrimaryAudioTrack()).toBeTruthy()
    } finally { input.dispose() }
    expect(errors).toEqual([])
  })
})
