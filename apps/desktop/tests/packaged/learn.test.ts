import type { ElectronApplication, Page } from 'playwright-core'
import { afterAll, beforeAll, expect, it } from 'vitest'
import course from '@shared/learn/course.json'
import bangla from '@shared/learn/course-bn.json'
import { launch, state } from '../e2e/helpers'

let app: ElectronApplication
let page: Page

beforeAll(async () => { ({ app, page } = await launch()) })
afterAll(async () => { await app?.close() })

it('plays and seeks through the offline course without changing the editor project', async () => {
  const pick = (id: string) => page.getByTestId(id)
  await page.getByRole('textbox', { name: 'Project name' }).fill('Work in progress')
  await pick('help-btn').click()
  await pick('help-learn').click()
  await pick('learn-page').waitFor()
  const video = pick('learn-video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0)
  expect(await pick('learn-page').locator('.learn-chapter').count()).toBe(course.length)
  expect(course.length).toBeGreaterThanOrEqual(20)

  // Every chapter and poster must be available from the bundled resource directory.
  const failures = await page.evaluate(async (ids) => {
    const missing: string[] = []
    for (const id of ids) {
      const base = `media://shared/learn/${id}`
      const response = await fetch(`${base}.webm`, { headers: { Range: 'bytes=0-31' } })
      if (response.status !== 206 || response.headers.get('content-type') !== 'video/webm' || (await response.arrayBuffer()).byteLength !== 32) missing.push(id)
      if (!(await fetch(`${base}.jpg`)).ok) missing.push(`${id}.jpg`)
    }
    return missing
  }, [...course.map((lesson) => lesson.id), ...bangla.map((lesson) => `bn/${lesson.id}`)])
  expect(failures).toEqual([])

  await pick('learn-watch-all').click()
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2)
  await video.evaluate((v: HTMLVideoElement) => { v.currentTime = v.duration - 0.12 })
  await expect.poll(() => video.getAttribute('src')).toMatch(/source\.webm$/)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.1)

  await pick('learn-marker-zoom').click()
  await expect.poll(() => video.getAttribute('src')).toMatch(/zoom\.webm$/)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.1)
  await pick('learn-captions').click()
  expect(await video.evaluate((v: HTMLVideoElement) => v.textTracks[0].mode)).toBe('showing')
  expect(await video.evaluate((v: HTMLVideoElement) => v.textTracks[0].cues?.length)).toBeGreaterThan(2)
  await video.evaluate((v: HTMLVideoElement) => v.pause())
  const data = course.find((lesson) => lesson.id === 'zoom')!
  const start = course.slice(0, course.indexOf(data)).reduce((sum, lesson) => sum + lesson.duration, 0)
  await pick('learn-seek').fill(String(start + 5))
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(5, 0)
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)

  await pick('learn-language').selectOption('bn')
  await expect.poll(() => video.getAttribute('src')).toMatch(/bn\/zoom\.webm$/)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.textTracks[0]?.language)).toBe('bn')
  expect(await video.evaluate((v: HTMLVideoElement) => ((v.textTracks[0].cues?.[0]) as VTTCue).text)).toMatch(/[\u0980-\u09ff]/)
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true)
  expect(await video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(1)
  await pick('learn-language').selectOption('en')
  await expect.poll(() => video.getAttribute('src')).toMatch(/learn\/zoom\.webm$/)

  await pick('learn-search').fill('green screen')
  expect(await pick('learn-chapter-background').isVisible()).toBe(true)
  expect(await pick('learn-chapter-workspace').isVisible()).toBe(false)
  await pick('learn-chapter-background').click()
  await expect.poll(() => video.getAttribute('src')).toMatch(/background\.webm$/)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.1)
  await pick('learn-language').selectOption('bn')
  await expect.poll(() => video.getAttribute('src')).toMatch(/bn\/background\.webm$/)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false)
  await pick('learn-search').fill('')
  await pick('learn-chapter-finale').click()
  await expect.poll(() => video.getAttribute('src')).toMatch(/bn\/finale\.webm$/)
  const finale = bangla.at(-1)!
  for (const [i, step] of finale.steps.entries()) {
    await pick(`learn-export-${i}`).click()
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThanOrEqual((step as { playbackStart?: number }).playbackStart! - 0.06)
  }
  await pick('learn-back').click()
  expect(await state(page, '(s) => ({ name: s.project.name, dirty: s.dirty, undo: s.undoStack.length })'))
    .toEqual({ name: 'Work in progress', dirty: true, undo: 1 })
  await pick('open-learn').click()
  await pick('learn-page').waitFor()
})
