import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, png, shared, state } from './helpers'
import { decodePNG } from './png'

it('browses media, draws audio waveforms, and keeps a disabled clip disabled across save and reopen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-workbench-'))
  const saved = join(dir, 'Desk.filmify.json')
  const frame = join(dir, 'Frame.png')
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'profile') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} })
    await answerDialogs(app, [png(join(dir, 'Garden.png'), 640, 360, [20, 140, 70]),
      join(shared, 'assets', 'sfx', 'drumroll.wav')], saved)
    await pick('empty-import').click()
    await expect.poll(() => pick('media-card').count()).toBe(2)
    await pick('media-kind').selectOption('audio')
    expect(await pick('media-card').count()).toBe(1)
    await expect.poll(() => pick('media-card').getByTestId('media-waveform').count()).toBe(1)
    await pick('media-kind').selectOption('all')
    await pick('media-search').fill('garden')
    expect(await pick('media-card').count()).toBe(1)
    expect(await pick('media-card').locator('img').count()).toBe(1)
    await pick('clip').filter({ hasText: 'Garden.png' }).first().press('Enter')
    await pick('track-lock').first().click()
    await page.keyboard.press('Delete')
    await expect.poll(() => state(page, '(s) => s.project.tracks[0].clips.length')).toBe(1)
    await page.getByRole('alert').getByText('Unlock the track to change its contents.').click()
    await pick('track-lock').first().click()
    await pick('clip-toggle-visibility').click()
    await expect.poll(() => state(page, '(s) => s.project.tracks[0].clips[0].disabled')).toBe(true)
    await pick('project-save').click()
    await expect.poll(() => state(page, '(s) => s.dirty')).toBe(false)
    await pick('project-new').click()
    await pick('empty-import').waitFor()
    await answerDialogs(app, [saved], frame)
    await pick('project-open').click()
    await expect.poll(() => state(page, '(s) => s.project.tracks[0].clips[0]?.disabled')).toBe(true)
    await page.getByRole('button', { name: 'Export Frame', exact: true }).click()
    await expect.poll(() => {
      try { return Array.from(decodePNG(readFileSync(frame)).data.slice(0, 3)) } catch { return [] }
    }).toEqual([0, 0, 0])
  } finally { await app.close() }
})

// Kept as a regression reference for the retired standalone Cartoon Studio.
it.skip('restores the edited cartoon, exports a poster and honors a selected length', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-cartoon-kit-'))
  const videos = join(dir, 'Videos')
  mkdirSync(videos)
  const thumbnail = join(dir, 'thumbnail.png')
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'profile') })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ app }, path) => app.setPath('videos', path), videos)
    await pick('nav-cartoon').click()
    await page.getByText('Write from an idea', { exact: true }).click()
    await pick('cartoon-topic').fill('The missing notebook')
    await pick('cartoon-write-local').click()
    expect(await pick('cartoon-script').inputValue()).toContain('The missing notebook')
    await pick('cartoon-plan').click()
    await pick('cartoon-duration').selectOption('30')
    await pick('cartoon-tab-cast').click()
    await pick('cartoon-look-reader').click()
    expect(await page.getByLabel('Hair & headwear').inputValue()).toBe('braids')
    const cast = page.getByRole('combobox', { name: 'Character', exact: true })
    const ids = await cast.locator('option').evaluateAll((els) => els.map((el) => (el as HTMLOptionElement).value))
    for (const id of ids) {
      await cast.selectOption(id)
      await pick('cartoon-character-voice').selectOption('none')
    }
    await pick('cartoon-narrator').selectOption('none')
    await pick('cartoon-shot-3').click()
    await pick('cartoon-include').uncheck()
    await page.reload()
    await pick('nav-cartoon').click()
    await expect.poll(() => pick('cartoon-duration').inputValue()).toBe('30')
    expect(await pick('cartoon-shot-3').textContent()).toContain('Excluded')
    await pick('cartoon-tab-publish').click()
    expect(await pick('cartoon-youtubeTitle').inputValue()).toBe('The missing notebook')
    await pick('cartoon-youtubeTitle').fill('The notebook nobody saw')
    await answerDialogs(app, [], thumbnail)
    await pick('cartoon-thumbnail').click()
    await page.getByText('Thumbnail saved.', { exact: true }).waitFor()
    const image = decodePNG(readFileSync(thumbnail))
    expect([image.width, image.height]).toEqual([1080, 1920])
    expect(image.data.some((byte) => byte > 200)).toBe(true)
    await pick('cartoon-create').click()
    await pick('editor').waitFor({ timeout: 120_000 })
    const total = await state<number>(page, '(s) => s.project.tracks[0].clips.reduce((sum, clip) => sum + clip.duration, 0)')
    expect(total).toBeGreaterThanOrEqual(30)
  } finally { await app.close() }
})
