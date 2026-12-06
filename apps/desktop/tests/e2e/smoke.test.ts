// Drives the built app's real window with Playwright: add text, edit it, undo, switch to Bangla, play, and check the
// preview draws. Run `npm run build` first (`npm run test:export` does it).
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright-core'

let app: ElectronApplication
let page: Page

beforeAll(async () => {
  app = await electron.launch({ args: ['.'], cwd: resolve(__dirname, '../..') })
  page = await app.firstWindow()
  await page.waitForSelector('[data-testid=preview-canvas]')
})

afterAll(async () => { await app?.close() })

/** Average brightness of the preview's centre area. */
const previewHasContent = () => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('[data-testid=preview-canvas]')!
  const d = c.getContext('2d')!.getImageData(c.width * 0.25, c.height * 0.4, c.width * 0.5, c.height * 0.2).data
  let lit = 0
  for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 200) lit++
  return lit / (d.length / 4)
})

describe('app smoke test', () => {
  it('opens with an empty project', async () => {
    await expect(page.title()).resolves.toBe('Chalchitra Studio')
    expect(await page.locator('[data-testid=clip]').count()).toBe(0)
  })

  it('adds and edits a text layer, then undoes', async () => {
    await page.getByRole('button', { name: /^(Text|টেক্সট)$/ }).click()
    await expect.poll(() => page.locator('[data-testid=clip]').count()).toBe(1)
    await page.locator('[data-testid=text-input]').fill('Smoke test নমস্কার')
    await expect.poll(() => page.locator('[data-testid=clip]').first().textContent()).toContain('নমস্কার')
    // New text fades in over 0.6 s, so look one second in.
    await page.locator('[data-testid=preview-canvas]').click()
    await page.keyboard.press('Shift+ArrowRight')
    await expect.poll(previewHasContent).toBeGreaterThan(0.005)
    const undo = process.platform === 'darwin' ? 'Meta+z' : 'Control+z'
    await page.keyboard.press(undo) // the text edit
    await expect.poll(() => page.locator('[data-testid=clip]').first().textContent()).not.toContain('নমস্কার')
    await page.keyboard.press(undo) // adding the layer
    await expect.poll(() => page.locator('[data-testid=clip]').count()).toBe(0)
  })

  it('switches the interface to Bangla and back', async () => {
    const before = await page.locator('.toolbar').textContent()
    await page.locator('button.lang').click()
    const after = await page.locator('.toolbar').textContent()
    expect(before).not.toBe(after)
    expect(/[ঀ-৿]/.test(after ?? '')).toBe(true)
    await page.locator('button.lang').click()
  })

  it('adds a shape and plays without errors', async () => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.locator('.toolbar select').first().selectOption('star')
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
