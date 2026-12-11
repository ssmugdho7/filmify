import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, png, shared, state } from './helpers'

it('builds and exports an animated explainer with system narration and highlighted captions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-explainer-'))
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ app: electron }, path) => electron.setPath('videos', path), dir)
    const portrait = join(dir, 'illustrated-explainer.mp4')
    const hasBangla = await page.evaluate(async () => (await window.api.systemVoices()).some((voice) => /^bn/i.test(voice.languageCode)))
    if (hasBangla) await page.locator('button.lang').click()
    await pick('nav-explainer').click()
    await expect.poll(() => pick('explainer-create').isEnabled()).toBe(false)
    await pick('explainer-sample').click()
    const language = hasBangla ? 'bn' : 'en'
    const options = await pick('explainer-voice').locator('option').evaluateAll((items) => items.map((option) => (option as HTMLOptionElement).value))
    expect(options).toContain(`filmify-${language}-female`)
    expect(options).toContain(`filmify-${language}-male`)
    await pick('narration-delivery').selectOption('energetic')
    // Stay offline in ordinary CI. The benchmark exercises both downloaded neural packs separately.
    const native = await page.evaluate(async (lang) => (await window.api.systemVoices()).find((voice) => voice.languageCode.startsWith(lang))?.id, language)
    if (!native) throw new Error('The test machine needs an installed English or Bangla voice')
    await pick('explainer-voice').selectOption(native)
    await pick('explainer-next').click()
    await expect.poll(() => pick('explainer-art').locator('option').first().textContent()).toMatch(/Roots cutaway|কাটঅ্যাওয়ে/)
    const preview = pick('explainer-preview')
    const frame = () => preview.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
    const before = await frame()
    await pick('explainer-play').click()
    await expect.poll(frame).not.toBe(before)
    await pick('explainer').screenshot({ path: join(dir, 'scene-preview.png') })

    await pick('explainer-create').click()
    await pick('editor').waitFor({ timeout: 30_000 })
    const project = await state<{ scenes: number; moving: boolean; voice: number; script: string }>(page, `(s) => ({
      scenes: s.project.tracks[0].clips.length,
      moving: s.project.tracks.find(t => t.name === 'Illustrations').clips.every(c => c.keyframes.length >= 3),
      voice: s.project.tracks.find(t => t.name === 'Voice')?.clips.length ?? 0,
      script: s.project.captions.flatMap(c => c.words.map(w => w.text)).join(' ')
    })`)
    expect(project).toMatchObject({ scenes: 4, moving: true, voice: 4 })
    expect(project.script).toContain(hasBangla ? 'পানি' : 'water')

    await answerDialogs(app, [], portrait)
    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor({ timeout: 70_000 })
    expect(await page.locator('.jobs .error').count()).toBe(0)
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(portrait) })
    try {
      const video = await input.getPrimaryVideoTrack()
      const audio = await input.getPrimaryAudioTrack()
      expect(video && [await video.getDisplayWidth(), await video.getDisplayHeight()]).toEqual([1080, 1920])
      expect(audio).toBeTruthy()
      expect(await input.computeDuration()).toBeGreaterThan(10)
    } finally { input.dispose() }
    const changedRatio = await page.evaluate(async (path) => {
      const video = document.createElement('video')
      const once = (event: string) => new Promise<void>((resolve, reject) => {
        video.addEventListener(event, () => resolve(), { once: true })
        video.addEventListener('error', () => reject(video.error), { once: true })
      })
      const source = await fetch('media://local/' + encodeURIComponent(path))
      if (!source.ok) throw new Error('Could not read the sample export')
      const url = URL.createObjectURL(await source.blob())
      const loaded = once('loadeddata')
      video.src = url
      await loaded
      const canvas = document.createElement('canvas')
      canvas.width = 270; canvas.height = 480
      const ctx = canvas.getContext('2d')!
      const read = async (time: number) => {
        const ready = once('seeked')
        video.currentTime = time
        await ready
        ctx.drawImage(video, 0, 0, 270, 480)
        return ctx.getImageData(50, 144, 170, 135).data
      }
      const a = await read(0.04), b = await read(0.73)
      URL.revokeObjectURL(url)
      return a.reduce((sum, value, i) => sum + (Math.abs(value - b[i]) > 25 ? 1 : 0), 0) / a.length
    }, portrait)
    expect(changedRatio).toBeGreaterThan(0.01)
    console.log('Explainer sample:', portrait)
  } finally { await app.close() }
})

it('imports a script, a selected image and a recording into a widescreen draft and protects open work', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-explainer-import-'))
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ app: electron, dialog }, path) => {
      electron.setPath('videos', path)
      dialog.showMessageBox = async () => ({ response: 2, checkboxChecked: false })
    }, dir)
    await page.getByRole('textbox', { name: 'Project name' }).fill('Open client edit')
    await pick('nav-explainer').click()
    const script = 'ক্লিপটি আগে টাইমলাইনে আনুন।\nতারপর যেখানে কাট দরকার সেখানে প্লেহেড রাখুন।'
    await pick('explainer-import-script').setInputFiles({ name: 'script.txt', mimeType: 'text/plain', buffer: Buffer.from(script) })
    await expect.poll(() => pick('explainer-script').inputValue()).toBe(script)
    await pick('explainer-title').fill('দুই ধাপে ভিডিও কাট')
    await pick('explainer-aspect').selectOption('landscape16x9')
    const image = png(join(dir, 'client-image.png'), 480, 320, [171, 39, 70])
    const recording = join(shared, 'assets', 'sfx', 'drumroll.wav')
    await answerDialogs(app, [image, recording])
    await pick('explainer-next').click()
    await pick('explainer-shot-image').click()
    await pick('explainer-narration-file').click()
    await pick('explainer-create').click()
    await expect.poll(() => pick('explainer-create').isEnabled()).toBe(true)
    expect(await state(page, '(s) => s.project.name')).toBe('Open client edit')

    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }) })
    await pick('explainer-create').click()
    await pick('editor').waitFor()
    const built = await state<{ aspect: string; audio: number; cutEnd: number; recordingEnd: number; name: string }>(page, `(s) => {
      const v = s.project.tracks.find(t => t.name === 'Voice').clips
      const last = s.project.tracks[0].clips.at(-1)
      return { name: s.project.name, aspect: s.project.aspect, audio: v.length, cutEnd: last.start + last.duration, recordingEnd: v[0].duration }
    }`)
    expect(built).toMatchObject({ name: 'দুই ধাপে ভিডিও কাট', aspect: 'landscape16x9', audio: 1 })
    expect(built.cutEnd).toBeCloseTo(built.recordingEnd, 4)
    const widescreen = join(dir, 'widescreen.mp4')
    await answerDialogs(app, [], widescreen)
    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor()
    expect(await page.locator('.jobs .error').count()).toBe(0)
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(widescreen) })
    try {
      const video = await input.getPrimaryVideoTrack()
      expect(video && [await video.getDisplayWidth(), await video.getDisplayHeight()]).toEqual([1920, 1080])
      expect(await input.getPrimaryAudioTrack()).toBeTruthy()
    } finally { input.dispose() }
  } finally { await app.close() }
})

it('previews the entered script offline and renders the chosen illustration for every scene', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-explainer-live-'))
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ app: electron, session }, path) => {
      electron.setPath('videos', path)
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_, callback) => callback({ cancel: true }))
    }, dir)
    await pick('nav-explainer').click()
    await pick('explainer-empty-preview').waitFor()
    expect(await pick('explainer-preview').count()).toBe(0)
    await pick('explainer-script').fill('A battery stores energy.\nজরিপে ২৫% মানুষ হাত তুললেন।\nThe old brass key was wrapped in blue ribbon.')
    const canvas = pick('explainer-preview')
    const art = () => canvas.getAttribute('data-illustration')
    const frame = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL())
    await expect.poll(art).toBe('energy')
    const energy = await frame()
    await pick('explainer-next').click()
    await expect.poll(art).toBe('data')
    await expect.poll(frame).not.toBe(energy)
    const data = await frame()
    await pick('explainer-next').click()
    await expect.poll(art).toBe('topic')
    await expect.poll(frame).not.toBe(data)
    await pick('explainer-art').selectOption('compare')
    await expect.poll(art).toBe('compare')
    await pick('explainer-art').selectOption('')
    await expect.poll(art).toBe('topic')
    await pick('explainer-aspect').selectOption('landscape16x9')
    await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height])).toEqual([640, 360])
    const before = await frame()
    await pick('explainer-seek').focus()
    await page.keyboard.press('End')
    await expect.poll(frame).not.toBe(before)

    await pick('explainer-voice').selectOption('none')
    const output = join(dir, 'script-driven.mp4')
    await answerDialogs(app, [], output)
    await pick('explainer-create').click()
    await pick('editor').waitFor()
    const project = await state<{ labels: string[]; shots: number }>(page, `(s) => ({
      labels: s.project.media.flatMap(m => m.label ? [m.label] : []),
      shots: s.project.tracks.find(t => t.name === 'Illustrations').clips.length
    })`)
    expect(project.shots).toBe(3)
    expect(project.labels[0]).toContain('battery')
    expect(project.labels[1]).toContain('২৫%')
    expect(project.labels[2]).toContain('brass key')
    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor()
    expect(await page.locator('.jobs .error').count()).toBe(0)
  } finally { await app.close() }
})
