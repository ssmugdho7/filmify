import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, shared, state } from './helpers'

it('turns a Bangla script into animated scenes, uses a recording, and exports the edited cartoon offline', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-cartoon-'))
  const videos = join(dir, 'Videos')
  const saved = join(dir, 'cartoon.filmify.json')
  const exported = join(dir, 'cartoon.mp4')
  mkdirSync(videos)
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'profile') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ app, session }, directory) => {
      app.setPath('videos', directory)
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, done) => done({ cancel: true }))
    }, videos)
    await pick('nav-cartoon').click()
    await pick('cartoon-guide').click()
    await expect.poll(() => pick('tour').locator('.tour-spot').count()).toBe(1)
    await pick('tour-skip').click()
    await pick('cartoon-script').fill('[গ্রাম]\nমীরা: কোথায় যাবে?\nরাফি: নদীর ধারে যাব।\n\n[নদী]\nমীরা আর রাফি হাঁটতে হাঁটতে নদীর ধারে গেল।\n\n[রাত]\nমীরা: চাঁদটা দেখো।')
    await pick('cartoon-plan').click()
    expect(await pick('cartoon-shot-1').textContent()).toContain('Village')
    expect(await pick('cartoon-shot-2').textContent()).toContain('Riverside')
    expect(await pick('cartoon-shot-3').textContent()).toContain('Moonlit night')
    const strip = await page.locator('.cartoon-strip').evaluate((el) => ({
      visible: el.clientHeight, content: el.scrollHeight
    }))
    expect(strip.visible).toBeGreaterThan(50)
    expect(strip.visible).toBe(strip.content)

    await pick('cartoon-tab-cast').click()
    const people = page.getByRole('combobox', { name: 'Character', exact: true })
    expect(await people.locator('option').allTextContents()).toEqual(['মীরা', 'রাফি'])
    const options = await people.locator('option').evaluateAll((nodes) => nodes.map((node) => (node as HTMLOptionElement).value))
    await pick('cartoon-character-voice').selectOption('none')
    await people.selectOption(options[1])
    await pick('cartoon-character-voice').selectOption('none')
    await pick('cartoon-narrator').selectOption('none')

    await pick('cartoon-shot-3').click()
    await pick('cartoon-include').uncheck()
    await pick('cartoon-shot-2').click()
    await page.getByRole('button', { name: 'Move earlier' }).click()
    expect(await pick('cartoon-shot-1').textContent()).toContain('Riverside')
    expect(await pick('cartoon-action').inputValue()).toBe('walk')
    const frame = () => pick('cartoon-preview').evaluate((el: HTMLCanvasElement) => el.toDataURL())
    const drawn = await frame()
    await pick('cartoon-style').selectOption('diorama')
    await expect.poll(frame).not.toBe(drawn)
    const styled = await frame()
    await pick('cartoon-play').click()
    await expect.poll(frame).not.toBe(styled)
    await pick('cartoon-play').click()

    await pick('cartoon-shot-2').click()
    await page.getByText('Scene background and recording', { exact: true }).click()
    await answerDialogs(app, [join(shared, 'assets', 'sfx', 'drumroll.wav')], saved)
    await pick('cartoon-pick-recording').click()
    await page.getByText('drumroll.wav', { exact: true }).waitFor()
    await pick('cartoon-create').click()
    await pick('editor').waitFor({ timeout: 100_000 })
    expect(await state(page, '(s) => s.project.tracks[0].clips.length')).toBe(2)
    expect(await state(page, '(s) => s.project.captions.length')).toBeGreaterThan(0)
    expect(await state(page, '(s) => s.project.media.filter(m => m.kind === "audio").length')).toBe(1)
    await pick('project-save').click()
    await expect.poll(() => state(page, '(s) => s.dirty')).toBe(false)
    await pick('project-new').click()
    await pick('empty-import').waitFor()
    await answerDialogs(app, [saved], exported)
    await pick('project-open').click()
    await expect.poll(() => state(page, '(s) => s.project.tracks[0].clips.length')).toBe(2)
    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor({ timeout: 100_000 })
    expect(await page.locator('.jobs .error').count()).toBe(0)
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(exported) })
    try {
      expect(await (await input.getPrimaryVideoTrack())?.getDisplayHeight()).toBe(1920)
      expect(await input.getPrimaryAudioTrack()).toBeTruthy()
      expect(await input.computeDuration()).toBeGreaterThan(4.9)
    } finally { input.dispose() }
  } finally { await app.close() }
})
