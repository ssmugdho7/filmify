import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, png, shared, state } from './helpers'
import { decodePNG } from './png'

it('opens editable properties from the yellow caption, text, and media in the timeline and preview', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'filmify-properties-'))
  const { app, page } = await launch()
  const pick = (id: string) => page.getByTestId(id)
  const caption = pick('caption-input')
  try {
    await answerDialogs(app, [png(join(tmp, 'Clip.png'), 640, 360, [40, 170, 90]), join(shared, 'assets', 'sfx', 'drumroll.wav')])
    await pick('empty-import').click()
    await pick('clip').first().waitFor()
    await pick('tool-captions').click()
    await page.getByRole('button', { name: 'Add line at playhead' }).click()
    await expect.poll(() => caption.evaluate((el) => el === document.activeElement)).toBe(true)
    await pick('tool-captions').click()
    await pick('capstyle-gradientBar').click()
    await pick('hide-dock').click()
    await pick('caption-clip').dblclick()
    await expect.poll(() => caption.evaluate((el) => el === document.activeElement)).toBe(true)
    await caption.fill('Updated caption')
    await expect.poll(() => pick('caption-clip').textContent()).toBe('Updated caption')
    await pick('inspector').getByLabel('Start time (s)', { exact: true }).fill('0.5')
    await pick('inspector').getByLabel('Start time (s)', { exact: true }).press('Enter')
    await expect.poll(() => state(page, '(s) => s.project.captions[0].words[0].start')).toBe(0.5)

    const canvas = pick('preview-canvas')
    let bounds = (await canvas.boundingBox())!
    await page.mouse.dblclick(bounds.x + bounds.width / 2, bounds.y + bounds.height * 0.78)
    expect(await caption.evaluate((el) => el === document.activeElement)).toBe(true)

    await pick('tool-text').click()
    await pick('add-text').click()
    await expect.poll(() => pick('text-input').evaluate((el) => el === document.activeElement)).toBe(true)
    await pick('tool-captions').click()
    await pick('clip').filter({ hasText: 'Your text' }).dblclick()
    const text = pick('text-input')
    await expect.poll(() => text.evaluate((el) => el === document.activeElement)).toBe(true)
    await text.fill('Editable title')
    const fontSize = pick('inspector').getByLabel('Size', { exact: true })
    await fontSize.fill('')
    await fontSize.pressSequentially('12')
    await fontSize.press('Enter')
    await expect.poll(() => fontSize.inputValue()).toBe('12')
    await expect.poll(() => pick('clip').filter({ hasText: 'Editable title' }).count()).toBe(1)

    await pick('clip').filter({ hasText: 'drumroll.wav' }).dblclick()
    await pick('inspector').getByRole('heading', { name: 'drumroll.wav' }).waitFor({ timeout: 5000 })
    await pick('inspector').getByRole('slider', { name: /^Volume/ }).waitFor({ timeout: 5000 })
    expect(await pick('inspector').getByRole('heading', { name: 'Media size' }).count()).toBe(0)
    await pick('clip').filter({ hasText: 'Clip.png' }).dblclick()
    await pick('inspector').getByRole('heading', { name: 'Media size' }).waitFor()
    const width = pick('inspector').getByLabel('Width (%)', { exact: true })
    const height = pick('inspector').getByLabel('Height (%)', { exact: true })
    await width.fill('55')
    await width.press('Enter')
    expect(await height.inputValue()).toBe('100')

    const initial = (await pick('resize-bottom').boundingBox())!
    await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2)
    await page.mouse.down()
    await page.mouse.move(initial.x + initial.width / 2, initial.y - 40, { steps: 5 })
    await page.mouse.up()
    await expect.poll(async () => Number(await height.inputValue())).toBeLessThan(100)
    expect(await width.inputValue()).toBe('55')
    await pick('tool-undo').click()
    await expect.poll(() => height.inputValue()).toBe('100')
    await height.fill('50')
    await height.press('Enter')

    // The saved project and exported PNG share the independent width and height.
    const project = join(tmp, 'Resize.filmify.json'), frame = join(tmp, 'Resize.png')
    await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} })
    await answerDialogs(app, [], project)
    await pick('project-save').click()
    await expect.poll(() => {
      try { return JSON.parse(readFileSync(project, 'utf8')).tracks[0].clips[0].baseTransform } catch { return null }
    }).toMatchObject({ stretchX: 0.55, stretchY: 0.5 })
    await answerDialogs(app, [], frame)
    await page.getByRole('button', { name: 'Export Frame', exact: true }).click()
    await expect.poll(() => {
      try { return readFileSync(frame).length } catch { return 0 }
    }).toBeGreaterThan(0)
    const image = decodePNG(readFileSync(frame))
    const pixel = (x: number, y: number) => [...image.data.slice((y * image.width + x) * image.channels, (y * image.width + x) * image.channels + 3)]
    expect(pixel(960, 330)).toEqual([40, 170, 90])
    expect(pixel(300, 480)).toEqual([0, 0, 0])
    expect(pixel(960, 180)).toEqual([0, 0, 0])

    await answerDialogs(app, [project])
    await pick('project-open').click()
    await pick('clip').filter({ hasText: 'Clip.png' }).dblclick()
    await expect.poll(() => width.inputValue()).toBe('55')
    expect(await height.inputValue()).toBe('50')

    bounds = (await pick('timeline').boundingBox())!
    const separator = page.getByRole('separator', { name: 'Resize timeline' })
    const grip = (await separator.boundingBox())!
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.mouse.move(grip.x + grip.width / 2, grip.y - 55, { steps: 5 })
    await page.mouse.up()
    await expect.poll(async () => (await pick('timeline').boundingBox())!.height).toBeGreaterThan(bounds.height + 40)
    await separator.press('ArrowDown')
    await expect.poll(async () => (await pick('timeline').boundingBox())!.height).toBeLessThan(bounds.height + 55)
  } finally { await app.close() }
})
