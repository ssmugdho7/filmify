// Drives the built app's real window with Playwright: add text, edit it, undo, switch to Bangla, play, and check the
// preview draws. Run `npm run build` first (`npm run test:export` does it).
import { resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { decodePNG } from './png'
import type { ElectronApplication, Page } from 'playwright-core'
import { launch } from './helpers'

let app: ElectronApplication
let page: Page
const consoleLines: string[] = []
const appDir = resolve(__dirname, '../..')

beforeAll(async () => {
  ;({ app, page } = await launch())
  page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`))
  page.on('pageerror', (e) => consoleLines.push(`pageerror: ${e}`))
  await page.click('[data-testid=nav-editor]')
  await page.waitForSelector('[data-testid=preview-canvas]')
})

// On failure, keep a screenshot and the window's console for CI to upload.
afterEach(async (ctx) => {
  if (ctx.task.result?.state !== 'fail' || !page) return
  const name = ctx.task.name.replace(/\W+/g, '-')
  await page.screenshot({ path: resolve(appDir, `smoke-failure-${name}.png`) }).catch(() => undefined)
  const info = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-testid=preview-canvas]')
    return { canvas: c ? [c.width, c.height, c.clientWidth, c.clientHeight] : null, time: document.querySelector('.transport .time')?.textContent, window: [innerWidth, innerHeight] }
  }).catch((e) => String(e))
  writeFileSync(resolve(appDir, `smoke-failure-${name}.txt`), JSON.stringify(info) + '\n' + consoleLines.join('\n'))
})

afterAll(async () => { await app?.close() })

/**
 * Share of bright pixels in the centre of the preview, read from a screenshot of what is on screen (reading the
 * canvas back with getImageData returns black on some GPU-less CI Macs even though it displays fine).
 */
const previewHasContent = async () => {
  // A clipped page screenshot: on CI Macs this is what showed the preview correctly.
  const box = (await page.locator('[data-testid=preview-canvas]').boundingBox())!
  const shot = decodePNG(await page.screenshot({ clip: box, scale: 'css' }))
  const { width: w, height: h, channels: ch, data } = shot
  let lit = 0, n = 0
  for (let y = Math.floor(h * 0.4); y < h * 0.6; y++) for (let x = Math.floor(w * 0.25); x < w * 0.75; x++, n++) {
    const i = (y * w + x) * ch
    if (data[i] + data[i + 1] + data[i + 2] > 200) lit++
  }
  consoleLines.push(`previewHasContent: ${lit}/${n} in ${w}x${h} (${ch} channels)`)
  return lit / n
}

describe('app smoke test', () => {
  it('opens with an empty project', async () => {
    await expect(page.title()).resolves.toBe('Filmify')
    expect(await page.locator('[data-testid=clip]').count()).toBe(0)
  })

  it('adds and edits a text layer, then undoes', async () => {
    await page.click('[data-testid=tool-text]')
    await page.click('[data-testid=add-text]')
    await expect.poll(() => page.locator('[data-testid=clip]').count()).toBe(1)
    await page.locator('[data-testid=clipbar-text]').fill('Smoke test নমস্কার')
    await expect.poll(() => page.locator('[data-testid=clip]').first().textContent()).toContain('নমস্কার')
    // New text fades in over 0.6 s, so look one second in.
    await page.locator('[data-testid=preview-canvas]').click()
    await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(previewHasContent, { timeout: 20_000 }).toBeGreaterThan(0.005)
    const undo = process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    await page.keyboard.press(undo) // the text edit
    await expect.poll(() => page.locator('[data-testid=clip]').first().textContent()).not.toContain('নমস্কার')
    await page.keyboard.press(undo) // adding the layer
    await expect.poll(() => page.locator('[data-testid=clip]').count()).toBe(0)
  })

  it('switches the interface to Bangla and back', async () => {
    const before = await page.locator('.nav').textContent()
    await page.locator('button.lang').click()
    const after = await page.locator('.nav').textContent()
    expect(before).not.toBe(after)
    expect(/[ঀ-৿]/.test(after ?? '')).toBe(true)
    await page.locator('button.lang').click()
  })

  it('adds a sticker and plays without errors', async () => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.click('[data-testid=more-tools]')
    await page.click('[data-testid=tool-stickers]')
    await page.click('[data-testid="emoji-🔥"]')
    await expect.poll(() => page.locator('[data-testid=clip]').count()).toBe(1)
    await page.locator('[data-testid=preview-canvas]').click()
    await page.keyboard.press('Space')
    await page.waitForTimeout(600)
    await page.keyboard.press('Space')
    const time = await page.locator('.transport .time').textContent()
    expect(time).not.toMatch(/^0:00\.0/)
    expect(errors).toEqual([])
  })
})
