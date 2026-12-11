import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, png, state } from './helpers'
import { decodePNG } from './png'

it('collapses the workspace, previews an edit, and saves, hides and exports a timed annotation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-workspace-'))
  const profile = join(dir, 'data')
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: profile })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {} })
    await page.setViewportSize({ width: 1100, height: 700 })
    await pick('editor-view').click()
    await pick('view-timeline').selectOption('large')
    expect(await pick('editor').evaluate((node) => node.classList.contains('timeline-large'))).toBe(true)
    await pick('view-timeline').selectOption('hidden')
    expect(await pick('timeline').isVisible()).toBe(false)
    await page.reload()
    await pick('editor').waitFor()
    await pick('editor-view').click()
    expect(await pick('view-timeline').inputValue()).toBe('hidden')
    await pick('view-timeline').selectOption('standard')
    await page.keyboard.press('Escape')

    const file = png(join(dir, 'screen.png'), 480, 270, [25, 50, 100])
    const saved = join(dir, 'annotated.filmify.json')
    await answerDialogs(app, [file], saved)
    await pick('empty-import').click()
    await pick('clip').first().waitFor()
    expect(await pick('tool-effects').isVisible()).toBe(false)
    await pick('more-tools').click()
    expect(await pick('tool-effects').isVisible()).toBe(true)
    await pick('more-tools').click()

    await pick('tool-annotate').click()
    const overlay = await pick('ink-surface').boundingBox()
    const frame = await pick('preview-canvas').boundingBox()
    expect(overlay).toEqual(frame)
    const { x, y, width, height } = overlay!
    await pick('ink-box').click()
    await page.mouse.move(x + width * 0.18, y + height * 0.22)
    await page.mouse.down()
    await page.mouse.move(x + width * 0.58, y + height * 0.57, { steps: 6 })
    await page.mouse.up()
    await expect.poll(() => state(page, '(s) => s.project.tracks.find((t) => t.name === "Annotations")?.clips[0]?.duration')).toBe(3)

    await pick('preview-focus').click()
    expect(await pick('timeline').isVisible()).toBe(false)
    expect(await page.locator('.nav').isVisible()).toBe(false)
    expect(await pick('preview-canvas').isVisible()).toBe(true)
    await page.keyboard.press('Escape')
    expect(await pick('timeline').isVisible()).toBe(true)

    await pick('project-save').click()
    await expect.poll(() => existsSync(saved)).toBe(true)
    const savedProject = JSON.parse(readFileSync(saved, 'utf8'))
    expect(savedProject.tracks.find((track: { name: string }) => track.name === 'Annotations').clips[0].annotation.kind).toBe('box')
    const grab = async (name: string) => {
      const path = join(dir, name)
      await answerDialogs(app, [], path)
      await page.getByRole('button', { name: 'Export Frame', exact: true }).click()
      await expect.poll(() => existsSync(path)).toBe(true)
      const png = decodePNG(readFileSync(path))
      const offset = (Math.round(png.height * 0.22) * png.width + Math.round(png.width * 0.35)) * png.channels
      return [...png.data.slice(offset, offset + 3)]
    }
    const visible = await grab('visible.png')
    expect(visible[0]).toBeGreaterThan(210)
    await page.getByRole('button', { name: 'Hide track · Annotations' }).click()
    const hidden = await grab('hidden.png')
    expect(hidden[0]).toBeLessThan(50)
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false }) })
    await answerDialogs(app, [saved])
    await pick('project-open').click()
    await expect.poll(() => state(page, '(s) => s.project.tracks.find((t) => t.name === "Annotations")?.isHidden')).toBe(false)
    expect(await pick('clip').count()).toBe(2)
  } finally { await app.close() }
})

it('manages editor tools and reclaims model storage while preserving saved projects', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'filmify-modules-'))
  const model = join(profile, 'models', 'hf', 'test-model.bin')
  mkdirSync(join(profile, 'models', 'hf'), { recursive: true })
  writeFileSync(model, Buffer.alloc(2 * 1024 * 1024))
  const marker = join(profile, 'client.filmify.json')
  writeFileSync(marker, '{}')
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: profile })
  const pick = (id: string) => page.getByTestId(id)
  try {
    const openStorage = async () => {
      await pick('help-btn').click()
      await pick('help-ai-settings').click()
      await pick('settings-modules').click()
    }
    await openStorage()
    await expect.poll(() => pick('modules-model-size').textContent()).toBe('2 MB')
    await pick('module-aiEdit').uncheck()
    await pick('modules-clear').click()
    expect(existsSync(model)).toBe(true)
    await pick('modules-clear-confirm').click()
    await expect.poll(() => pick('modules-model-size').textContent()).toBe('0 MB')
    expect(existsSync(model)).toBe(false)
    expect(existsSync(marker)).toBe(true)
    await page.evaluate(() => localStorage.setItem('filmify.disabledModules', JSON.stringify(['music', 'aiEdit'])))
    await page.reload()
    await pick('editor').waitFor()
    expect(await pick('nav-music').count()).toBe(0)
    expect(await pick('tool-aiEdit').count()).toBe(0)
    await openStorage()
    await pick('module-aiEdit').check()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    expect(await pick('tool-aiEdit').isVisible()).toBe(true)
  } finally { await app.close() }
})
