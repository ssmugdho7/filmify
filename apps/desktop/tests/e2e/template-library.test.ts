import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, mainClips, png, state } from './helpers'

it('opens an original project template, replaces a shot, and adds an undoable graphic and grounded hook offline', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-template-library-'))
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ session }) => {
      const global = globalThis as typeof globalThis & { templateRequests: number }
      global.templateRequests = 0
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_request, allow) => {
        global.templateRequests++
        allow({ cancel: true })
      })
    })
    await page.setViewportSize({ width: 1100, height: 700 })
    await pick('tool-templates').click()
    await pick('template-library').waitFor()
    const library = pick('template-library')
    expect(await library.locator('.template-catalog li').count()).toBe(12)
    await pick('template-format').selectOption('landscape16x9')
    expect(await library.locator('.template-catalog li').count()).toBe(3)
    expect(await pick('template-result-first').count()).toBe(0)
    await pick('template-format').selectOption('portrait9x16')
    await pick('template-result-first').click()
    await pick('template-preview-canvas').waitFor()
    expect(await pick('template-preview-canvas').evaluate((node: HTMLCanvasElement) => node.width < node.height)).toBe(true)
    await pick('template-play').click()
    expect(await pick('template-play').getAttribute('aria-pressed')).toBe('true')
    await pick('template-use').click()
    await pick('template-replace-shot').waitFor()
    const initial = await mainClips(page)
    expect(initial).toHaveLength(4)
    const shot = png(join(dir, 'coffee-shot.png'), 270, 480, [22, 44, 70])
    await answerDialogs(app, [shot])
    await pick('template-replace-shot').click()
    await expect.poll(() => state(page, '(s) => s.project.tracks[0].clips[0].content.media?._0 === s.project.media[0]?.id')).toBe(true)
    expect(await mainClips(page)).toEqual(initial)

    const count = () => state<number>(page, '(s) => s.project.tracks.flatMap(t => t.clips).length')
    const before = await count()
    await pick('tool-templates').click()
    await pick('library-graphics').click()
    await pick('template-speaker').click()
    await pick('template-use').click()
    expect(await count()).toBeGreaterThan(before + 1)
    await pick('tool-undo').click()
    expect(await count()).toBe(before)

    await pick('tool-hooks').click()
    await pick('hook-topic').fill('Cabinet slides')
    await pick('hook-detail').fill('The drawer closes with one finger')
    await pick('hook-get').click()
    expect(await pick('hook-option').count()).toBe(5)
    await pick('hook-more').click()
    expect(await pick('hook-option').count()).toBe(16)
    await pick('hook-goal').selectOption('demo')
    await pick('panel-hooks').locator('.hook-look summary').click()
    await pick('hook-look').selectOption('quiet')
    await pick('hook-duration').selectOption('4')
    const proof = pick('hook-option').filter({ hasText: 'Show the proof' })
    await proof.click()
    expect(await state(page, '(s) => s.project.tracks.flatMap(t => t.clips).filter(c => c.isHook).map(c => [c.duration, c.baseTransform.y, c.content.text._0.text])'))
      .toEqual([[4, 0.68, 'The drawer closes with one finger · A closer look at Cabinet slides']])
    const recorded = join(dir, 'template.mp4')
    await answerDialogs(app, [], recorded)
    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor({ timeout: 150_000 })
    expect(await page.locator('.jobs .error').count()).toBe(0)
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(recorded) })
    try {
      const video = await input.getPrimaryVideoTrack()
      expect(await video?.getDisplayWidth()).toBe(1080)
      expect(await video?.getDisplayHeight()).toBe(1920)
      expect(await input.computeDuration()).toBeCloseTo(14, 1)
    } finally { input.dispose() }
    expect(await app.evaluate(() => (globalThis as typeof globalThis & { templateRequests: number }).templateRequests)).toBe(0)
  } finally { await app.close() }
})
