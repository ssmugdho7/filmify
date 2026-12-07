// The guided tour in the built app: the editor tour starts by itself the first time and every one of its steps finds
// the thing it points at (and its "Try it" works); Skip is remembered and leaves the project as it was; Learn replays
// a single feature; "Reset all tips" brings the tour back. Run `npm run build` first.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ElectronApplication, Page } from 'playwright-core'
import { launch, state } from './helpers'

let app: ElectronApplication
let page: Page
const errors: string[] = []

beforeAll(async () => {
  ;({ app, page } = await launch({}, { keepTour: true }))
  page.on('pageerror', (e) => errors.push(String(e)))
})
afterAll(async () => { await app?.close() })

const kicker = () => page.locator('.tour-kicker').textContent()
const clipCount = () => state<number>(page, '(s) => s.project.tracks.reduce((n, t) => n + t.clips.length, 0)')

/** Walks a running tour to its end, checking that each step lights up its target, and pressing "Try it" where offered. */
async function walk(total: number) {
  for (let i = 0; i < total; i++) {
    await expect.poll(kicker).toContain(`${i + 1}/${total}`)
    await expect.poll(() => page.locator('.tour-spot').count(), { message: `step ${i + 1} target` }).toBe(1)
    if (await page.locator('[data-testid=tour-try]').count()) {
      await page.click('[data-testid=tour-try]')
      await expect.poll(() => page.locator('[data-testid=tour-try]').textContent()).toContain('✓')
    }
    await page.click('[data-testid=tour-next]')
  }
  await expect.poll(() => page.locator('[data-testid=tour]').count()).toBe(0)
}

describe('feature tour', () => {
  it('introduces content creation and Token Saver from Home and records completion', async () => {
    await page.click('[data-testid=quick-start-play]')
    await page.waitForSelector('[data-testid=tour]')
    const total = Number((await kicker())!.match(/\/(\d+)/)![1])
    expect(total).toBeGreaterThanOrEqual(6)
    await walk(total)
    expect(await page.evaluate(() => localStorage.getItem('tour.quickStart'))).toBe('done')
    await page.click('[data-testid=nav-home]')
    expect(await page.getByTestId('home-quick-start').count()).toBe(0)
  })

  it('starts by itself in the editor; Skip is remembered and puts the empty project back', async () => {
    await page.click('[data-testid=nav-editor]')
    await page.waitForSelector('[data-testid=tour]')
    expect(await clipCount()).toBeGreaterThan(0) // the sample project to try things on
    await page.click('[data-testid=tour-next]')
    await page.click('[data-testid=tour-back]')
    await expect.poll(kicker).toMatch(/ 1\/\d+/)
    await page.click('[data-testid=tour-skip]')
    await expect.poll(() => page.locator('[data-testid=tour]').count()).toBe(0)
    expect(await page.evaluate(() => localStorage.getItem('tour.editor'))).toBe('skipped')
    expect(await clipCount()).toBe(0)
    await page.click('[data-testid=nav-home]')
    await page.click('[data-testid=nav-editor]')
    await page.waitForTimeout(500)
    expect(await page.locator('[data-testid=tour]').count()).toBe(0)
  })

  it('runs the whole editor tour from the Help menu: every step finds its target', async () => {
    await page.click('[data-testid=tool-text]')
    await page.getByRole('textbox', { name: 'Project name' }).fill('Client working draft')
    const session = () => state(page, '(s) => ({ project: s.project, undo: s.undoStack, redo: s.redoStack, dirty: s.dirty, path: s.path })')
    const before = await session()
    await page.click('[data-testid=help-btn]')
    await page.click('[data-testid=help-tour]')
    await page.waitForSelector('[data-testid=tour]')
    const total = Number((await kicker())!.match(/\/(\d+)/)![1])
    expect(total).toBeGreaterThanOrEqual(25)
    await walk(total)
    expect(await page.evaluate(() => localStorage.getItem('tour.editor'))).toBe('done')
    expect(await session()).toEqual(before)
  })

  it('runs the tour of the other pages', async () => {
    await page.click('[data-testid=nav-learn]')
    await page.click('[data-testid=learn-tour-pages]')
    await page.waitForSelector('[data-testid=tour]')
    await walk(Number((await kicker())!.match(/\/(\d+)/)![1]))
  })

  it('replays one feature from Learn, found by a Bangla search', async () => {
    await page.click('[data-testid=nav-learn]')
    await page.fill('[data-testid=learn-search]', 'জুম')
    await expect.poll(() => page.locator('[data-testid=learn-play-zoom]').count()).toBe(1)
    await page.click('[data-testid=learn-play-zoom]')
    await page.waitForSelector('[data-testid=editor]')
    await expect.poll(kicker).toMatch(/1\/\d+/)
    await expect.poll(() => page.locator('[data-testid=panel-zoom]').count()).toBe(1)
    await page.click('[data-testid=tour-skip]')
  })

  it('"Reset all tips" brings the tour and tips back', async () => {
    await page.click('[data-testid=nav-settings]')
    await page.click('[data-testid=reset-tips]')
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('tour.') || k.startsWith('tip.')))).toEqual([])
    await page.click('[data-testid=nav-editor]')
    await page.waitForSelector('[data-testid=tour]')
    await page.click('[data-testid=tour-skip]')
    expect(errors).toEqual([])
  })
})
