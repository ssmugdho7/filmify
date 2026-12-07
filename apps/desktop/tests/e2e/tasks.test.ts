// The everyday jobs from the usability review, done the way a person would, by clicking in the built app:
// a 15 s Reel from three photos with a hook and transitions (exported to a real MP4), then on that video: split and
// delete a middle part, 2× on a section, zoom in, a voice-over recorded with the (fake) microphone and cleaned up,
// and an ad made from a product photo. Run `npm run build` first (`npm run test:export` does it).
import { existsSync, mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ElectronApplication, Page } from 'playwright-core'
import { answerDialogs, launch, mainClips, png, state } from './helpers'

const dir = mkdtempSync(join(tmpdir(), 'chalchitra-tasks-'))
const reel = join(dir, 'reel.mp4')
let app: ElectronApplication
let page: Page
const errors: string[] = []

beforeAll(async () => {
  ;({ app, page } = await launch())
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
  })
  page.on('pageerror', (e) => errors.push(String(e)))
})
afterAll(async () => { await app?.close() })

const click = (id: string) => page.click(`[data-testid="${id}"]`)
const seek = (t: number) => page.evaluate((x) => (globalThis as any).__editor.getState().seek(x), t)
const selectMain = (i: number) => page.evaluate((n) => { const s = (globalThis as any).__editor.getState(); const tr = s.project.tracks.find((t: any) => t.kind === 'visual'); s.select(tr.clips[n].id) }, i)
const near = (a: number, b: number) => Math.abs(a - b) < 0.05

describe('everyday editing tasks', () => {
  it('starts from Home: a wish picks the right card, Start opens the editor ready for it', async () => {
    await page.fill('[data-testid=wish]', 'I want to make a tiktok reel for my shop')
    await page.keyboard.press('Enter')
    await expect.poll(() => page.locator('[data-testid=intent-reel]').getAttribute('aria-pressed')).toBe('true')
    await expect.poll(() => page.locator('[data-testid=howto] li').count()).toBeGreaterThanOrEqual(3)
    await answerDialogs(app, [png(join(dir, 'a.png'), 320, 568, [220, 60, 60]), png(join(dir, 'b.png'), 320, 568, [60, 160, 220]), png(join(dir, 'c.png'), 320, 568, [240, 200, 40])])
    await click('intent-start')
    await page.waitForSelector('[data-testid=editor]')
    await expect.poll(() => state(page, '(s) => s.project.aspect')).toBe('portrait9x16')
    // "Start" for a Reel opens the file picker: three photos land on the main track end to end.
    await expect.poll(async () => (await mainClips(page)).length).toBe(3)
    const clips = await mainClips(page)
    expect(clips.map((c) => c.start)).toEqual([0, 5, 10])
  })

  it('adds a text hook for the first 3 seconds', async () => {
    await click('more-tools')
    await click('tool-hooks')
    await page.fill('[data-testid=hook-topic]', 'summer sale')
    await click('hook-get')
    await expect.poll(() => page.locator('[data-testid=hook-option]').count()).toBe(5)
    await page.locator('[data-testid=hook-option]').first().click()
    const hooks = await state<{ start: number; duration: number }[]>(page, `(s) => s.project.tracks.flatMap((t) => t.clips).filter((c) => c.isHook).map((c) => ({ start: c.start, duration: c.duration }))`)
    expect(hooks).toEqual([{ start: 0, duration: 3 }])
    // A second pick replaces the first hook rather than stacking.
    await page.locator('[data-testid=hook-option]').nth(1).click()
    expect(await state<number>(page, `(s) => s.project.tracks.flatMap((t) => t.clips).filter((c) => c.isHook).length`)).toBe(1)
  })

  it('puts a transition on every cut in one click', async () => {
    await page.locator('[data-testid=cut-btn]').first().click()
    await page.waitForSelector('[data-testid=panel-transitions]')
    await click('transition-slideLeft')
    await click('transition-all')
    const kinds = (await mainClips(page) as unknown as { transitionIn: string }[]).map((c) => c.transitionIn)
    expect(kinds).toEqual(['none', 'slideLeft', 'slideLeft'])
  })

  it('exports the Reel to an MP4', async () => {
    await answerDialogs(app, [], reel)
    await click('export')
    await click('export-go')
    await page.waitForSelector('[data-testid=export-close]', { timeout: 200_000 })
    expect(await page.locator('.jobs .error').count()).toBe(0)
    expect(existsSync(reel) && statSync(reel).size).toBeGreaterThan(50_000)
    await click('export-close')
  })

  it('splits twice and deletes the middle; the gap closes', async () => {
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+n' : 'Control+n')
    await page.click('[data-testid=nav-editor]')
    await answerDialogs(app, [reel])
    await click('empty-import')
    await expect.poll(async () => (await mainClips(page)).length).toBe(1)
    await expect.poll(async () => (await mainClips(page))[0].duration).toBeGreaterThan(14.5)
    const total = (await mainClips(page))[0].duration
    await page.evaluate(() => (globalThis as any).__editor.getState().select(null))
    await seek(4); await page.keyboard.press('s')
    await seek(8); await page.keyboard.press('s')
    expect((await mainClips(page)).length).toBe(3)
    await selectMain(1)
    await click('tool-delete')
    const after = await mainClips(page)
    expect(after.length).toBe(2)
    expect(near(after[1].start, 4)).toBe(true)
    expect(near(after[0].duration + after[1].duration, total - 4)).toBe(true)
  })

  it('plays one section at 2×', async () => {
    await seek(1); await page.keyboard.press('s')
    await seek(3); await page.keyboard.press('s')
    await selectMain(1)
    await click('tool-speed')
    await click('speed-2')
    const c = (await mainClips(page))[1]
    expect(c.speed).toBe(2)
    expect(near(c.duration, 1)).toBe(true)
  })

  it('zooms in at the playhead and punches in at a spot picked in the preview', async () => {
    await selectMain(0)
    await click('tool-zoom')
    await click('zoom-in')
    expect((await mainClips(page) as unknown as { keyframes: unknown[] }[])[0].keyframes.length).toBeGreaterThanOrEqual(2)
    await selectMain(3)
    await seek(5)
    await click('zoom-here')
    const box = (await page.locator('[data-testid=preview-canvas]').boundingBox())!
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.3)
    const kf = (await mainClips(page) as unknown as { keyframes: { transform: { x: number } }[] }[])[3].keyframes
    expect(kf.length).toBeGreaterThanOrEqual(3)
    expect(Math.min(...kf.map((k) => k.transform.x))).toBeLessThan(0.45) // the picture moves left so the right side comes to the centre
  })

  it('records a voice-over with a countdown and cleans it up', async () => {
    await seek(0)
    await click('tool-voice')
    await click('voice-record')
    await page.waitForSelector('[data-testid=voice-stop]', { timeout: 10_000 })
    await page.waitForTimeout(1500)
    await click('voice-stop')
    // The recording lands on the Voice track, cleaned (a new file that remembers the original).
    await expect.poll(() => state(page, `(s) => { const t = s.project.tracks.find((t) => t.name === 'Voice'); return t ? t.clips.length : 0 }`), { timeout: 30_000 }).toBe(1)
    await expect.poll(() => state(page, `(s) => s.project.media.filter((m) => m.derivedFrom).length`), { timeout: 30_000 }).toBe(1)
    // Then a voice effect from the panel, and back to the original.
    await click('fx-deeper')
    await click('fx-apply')
    await page.waitForSelector('[data-testid=fx-original]')
    await expect.poll(() => state(page, `(s) => s.project.media.filter((m) => m.derivedFrom).length`), { timeout: 30_000 }).toBe(2)
    await click('fx-original')
    await expect.poll(() => state(page, `(s) => { const c = s.project.tracks.find((t) => t.name === 'Voice').clips[0]; const m = s.project.media.find((m) => m.id === c.content.media?._0); return !!m && !m.derivedFrom }`), { timeout: 30_000 }).toBe(true)
  })

  it('makes an ad from a product photo and opens it in the editor', async () => {
    await page.click('[data-testid=nav-ad]')
    await page.fill('[data-testid=ad-product]', 'Cold brew coffee')
    await page.fill('[data-testid=ad-price]', '450')
    await answerDialogs(app, [png(join(dir, 'product.png'), 400, 400, [250, 250, 250])])
    await click('ad-add-photos')
    await page.waitForSelector('[data-testid=ad-cutout]')
    await click('ad-next') // templates
    await click('ad-next') // hooks and words
    await page.waitForSelector('[data-testid=ad-hook]')
    await page.locator('[data-testid=ad-hook]').first().click()
    await click('ad-next') // voice and music
    await click('ad-voice-none')
    await click('ad-next') // make it
    await page.waitForSelector('[data-testid=ad-export]', { timeout: 60_000 })
    await click('ad-edit')
    await page.waitForSelector('[data-testid=editor]')
    expect(await state<number>(page, `(s) => s.project.tracks.reduce((n, t) => n + t.clips.length, 0)`)).toBeGreaterThan(3)
    expect(await state<string>(page, `(s) => JSON.stringify(s.project.tracks)`)).toContain('Cold brew')
    expect(errors).toEqual([])
  })
})
