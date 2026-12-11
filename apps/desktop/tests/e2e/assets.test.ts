import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { answerDialogs, launch, png, state } from './helpers'

it('browses the complete library, reopens a project with offline assets, and exports it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-assets-'))
  const saved = join(dir, 'assets.filmify.json')
  const video = join(dir, 'assets.mp4')
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    const assets = join(dir, 'Movies')
    mkdirSync(assets)
    await app.evaluate(({ app, session }, path) => {
      app.setPath('videos', path)
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_request, done) => done({ cancel: true }))
    }, assets)

    await answerDialogs(app, [png(join(dir, 'underlay.png'), 640, 360, [27, 110, 180])], saved)
    await pick('empty-import').click()
    await pick('tool-templates').click()
    const templates = pick('template-library')
    const thumbs = pick('template-thumbnail-canvas')
    await expect.poll(() => thumbs.count()).toBe(12)
    const card = pick('template-result-first')
    const still = () => card.locator('canvas').evaluate((canvas: HTMLCanvasElement) => ({
      rendered: canvas.height === 240, color: canvas.getContext('2d')!.getImageData(18, 20, 1, 1).data[3],
      fits: canvas.getBoundingClientRect().height === 84
    }))
    await expect.poll(still).toEqual({ rendered: true, color: 255, fits: true })
    await card.click()
    expect(await pick('template-details').getByTestId('template-thumbnail-canvas').count()).toBe(1)
    await pick('library-graphics').click()
    await expect.poll(() => thumbs.count()).toBe(6)
    const graphic = pick('template-speaker')
    const artwork = await graphic.getByTestId('template-thumbnail-canvas').evaluate((canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d')!
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      return { height: canvas.getBoundingClientRect().height, hasGraphic: pixels.some((channel, index) => index % 4 === 0 && channel > 160) }
    })
    expect(artwork).toEqual({ height: 84, hasGraphic: true })
    await page.mouse.move(4, 4)
    await graphic.hover()
    await pick('template-preview-canvas').waitFor()
    expect(await pick('template-preview-canvas').getAttribute('aria-label')).toBe('Speaker card')
    expect(await pick('template-details').count()).toBe(0)
    await page.mouse.move(4, 4)
    await pick('template-preview-canvas').waitFor({ state: 'detached' })
    await graphic.focus()
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => (document.activeElement as HTMLElement)?.dataset.testid)).toBe('template-quote-card')
    await expect.poll(() => pick('template-preview-canvas').getAttribute('aria-label')).toBe('Pull quote')
    expect(await pick('template-details').count()).toBe(0)
    await pick('library-showcase').click()
    expect(await pick('asset-result-count').textContent()).toBe('703 results')
    await pick('showcase-search').fill('ror_fly recipe')
    await expect.poll(() => pick('showcase-ror-fly-880547').locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(320)
    await pick('showcase-ror-fly-880547').click()
    expect(await templates.locator('figcaption').textContent()).toBe('Suggested Filmify preset')
    expect(await page.getByRole('link', { name: /Open prompt/ }).getAttribute('href')).toContain('/prompts/ror-fly-880547.md')
    await pick('showcase-start-motion').click()
    await pick('motion-preview-image').waitFor()
    expect(await page.getByRole('heading', { name: 'List · Left' }).count()).toBe(1)
    await page.getByRole('button', { name: 'Back to templates' }).click()
    expect(await pick('asset-result-count').textContent()).toBe('320 results')

    await pick('motion-search').fill('type.slam.quick')
    const motion = pick('motion-type.slam.quick')
    await expect.poll(() => motion.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(320)
    await motion.click()
    await expect.poll(() => templates.locator('.asset-thumb-detail img').evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(320)
    await pick('motion-title').fill('অ্যানিমেটেড টাইটেল')
    await page.getByLabel('Clip duration').selectOption('2')
    await pick('motion-preview-image').waitFor()
    const alpha = await pick('motion-preview-image').evaluate(async (el: HTMLImageElement) => {
      await el.decode()
      const canvas = new OffscreenCanvas(el.naturalWidth, el.naturalHeight)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(el, 0, 0)
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      return [image[3], image.some((value, i) => i % 4 === 3 && value > 200)]
    })
    expect(alpha).toEqual([0, true])
    await pick('motion-insert').click()
    await expect.poll(() => state(page, '(s) => s.project.media.at(-1)?.label')).toBe('Slam · Quick')

    await pick('tool-templates').click()
    await pick('library-audio').click()
    expect(await pick('asset-result-count').textContent()).toBe('6678 results')
    await page.getByLabel('Included with Filmify').check()
    expect(await pick('asset-result-count').textContent()).toBe('12 results')
    await pick('asset-audio-search').fill('Whoosh')
    expect(await pick('audio-sound/whoosh').getByTestId('audio-thumbnail').getAttribute('data-pack')).toBe('sounds-editing')
    await pick('audio-sound/whoosh').click()
    expect(await templates.locator('.asset-thumb-detail').getByTestId('audio-thumbnail').count()).toBe(1)
    await pick('asset-listen').click()
    await expect.poll(() => pick('asset-audio-preview').evaluate((el: HTMLAudioElement) => el.duration)).toBeCloseTo(.7, 2)
    await pick('asset-add-audio').click()
    await expect.poll(() => state(page, '(s) => s.project.media.at(-1)?.label')).toBe('Whoosh')
    const cached = fileURLToPath(await state<string>(page, '(s) => s.project.media.at(-1).url'))
    expect(createHash('sha256').update(readFileSync(cached)).digest('hex'))
      .toBe('0d588ebd07aaefb6c5dac408248d159924f1d4bf903d46b6e57962be3ce80320')

    await pick('project-save').click()
    await expect.poll(() => state(page, '(s) => s.dirty')).toBe(false)
    await pick('project-new').click()
    await pick('empty-import').waitFor()
    await answerDialogs(app, [saved], video)
    await pick('project-open').click()
    await expect.poll(() => state(page, '(s) => s.project.media.filter(m => m.label).map(m => m.label)')).toEqual(['Slam · Quick', 'Whoosh'])
    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor({ timeout: 150_000 })
    expect(await page.locator('.jobs .error').count()).toBe(0)

    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(video) })
    try {
      expect(await input.getPrimaryVideoTrack()).toBeTruthy()
      expect(await input.getPrimaryAudioTrack()).toBeTruthy()
    } finally { input.dispose() }
    const { corner: [r, g, b], hasTitle } = await page.evaluate(async (file) => {
      const el = document.createElement('video')
      const url = URL.createObjectURL(await (await fetch('media://local/' + encodeURIComponent(file))).blob())
      try {
        await new Promise<void>((resolve, reject) => { el.onloadeddata = () => resolve(); el.onerror = () => reject(el.error); el.src = url })
        await new Promise<void>((resolve, reject) => { el.onseeked = () => resolve(); el.onerror = () => reject(el.error); el.currentTime = 1.25 })
        const canvas = new OffscreenCanvas(el.videoWidth, el.videoHeight)
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(el, 0, 0)
        return {
          corner: Array.from(ctx.getImageData(30, 30, 1, 1).data),
          hasTitle: ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 === 0 && value > 200)
        }
      } finally { URL.revokeObjectURL(url) }
    }, video)
    expect(r).toBeLessThan(50)
    expect(g).toBeGreaterThan(80)
    expect(b).toBeGreaterThan(150)
    expect(hasTitle).toBe(true)
  } finally {
    await app.close()
  }
})
