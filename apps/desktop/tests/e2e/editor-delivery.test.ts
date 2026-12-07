import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, png, state } from './helpers'

it('protects and reopens a client revision and exports its exact delivery settings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-delivery-'))
  const project = join(dir, 'client.filmify.json')
  const revision = join(dir, 'client-v2.filmify.json')
  const video = join(dir, 'delivery.mp4')
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
  const pick = (id: string) => page.getByTestId(id)
  const confirm = (response: number) => app.evaluate(({ dialog }, value) => {
    dialog.showMessageBox = async () => ({ response: value, checkboxChecked: false })
  }, response)

  try {
    await page.setViewportSize({ width: 1100, height: 700 })
    await answerDialogs(app, [png(join(dir, 'shot.png'), 640, 360, [10, 80, 155])], project)
    await pick('nav-editor').click()
    await pick('empty-import').click()
    await pick('clip').first().waitFor()
    await pick('clip').first().press('Enter')
    expect(await pick('clip').first().getAttribute('aria-pressed')).toBe('true')
    await pick('timeline-snap').click()
    expect(await pick('timeline-snap').getAttribute('aria-pressed')).toBe('false')
    await pick('timeline-fit').click()
    await pick('project-settings').click()
    await pick('project-fps').selectOption('50')
    await page.locator('input[name=width]').fill('640')
    await page.locator('input[name=height]').fill('360')
    await pick('apply-canvas-size').click()

    await confirm(2)
    await pick('project-new').click()
    await expect.poll(() => state(page, '(s) => s.dirty')).toBe(true)
    await pick('clip').first().waitFor()
    await pick('project-save').click()
    await expect.poll(() => existsSync(project)).toBe(true)
    await expect.poll(() => state(page, '(s) => s.dirty')).toBe(false)

    await answerDialogs(app, [], revision)
    await page.getByRole('textbox', { name: 'Project name' }).first().fill('Client revision 2')
    await pick('project-save-as').click()
    await expect.poll(() => existsSync(revision)).toBe(true)
    await expect.poll(() => state(page, '(s) => s.dirty')).toBe(false)
    expect(JSON.parse(readFileSync(project, 'utf8')).name).not.toBe('Client revision 2')
    expect(JSON.parse(readFileSync(revision, 'utf8')).name).toBe('Client revision 2')

    await page.getByRole('textbox', { name: 'Project name' }).first().fill('Client revision 2 approved')
    await confirm(0)
    await pick('project-new').click()
    await pick('empty-import').waitFor()
    await answerDialogs(app, [revision], video)
    await pick('project-open').click()
    await pick('clip').first().waitFor()
    expect(await state(page, '(s) => s.project.name')).toBe('Client revision 2 approved')
    expect(await state(page, '(s) => s.project.fps')).toBe(50)

    await pick('export').click()
    await page.getByText('Encoding settings', { exact: true }).click()
    await pick('export-fps').selectOption('24')
    await pick('export-bitrate').fill('101')
    expect(await pick('export-go').isDisabled()).toBe(true)
    await pick('export-bitrate').fill('4')
    await pick('export-go').click()
    await pick('export-close').waitFor()
    expect(await page.locator('.jobs .error').count()).toBe(0)
    expect(readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toEqual([])

    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(video) })
    try {
      const track = await input.getPrimaryVideoTrack()
      expect(await track?.getDisplayWidth()).toBe(640)
      expect(await track?.getDisplayHeight()).toBe(360)
      expect((await track?.computePacketStats())?.averagePacketRate).toBeCloseTo(24, 1)
    } finally { input.dispose() }

    await pick('export-close').click()
    await answerDialogs(app, [], join(dir, 'missing', 'failed.mp4'))
    await pick('export').click()
    await pick('export-go').click()
    await pick('export-close').waitFor()
    expect(await page.getByRole('heading', { name: 'Export did not finish' }).count()).toBe(1)
    expect(await page.locator('.jobs .error').count()).toBe(1)
  } finally {
    await app.close()
  }
})
