import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ElectronApplication, Page } from 'playwright-core'
import { launch, state } from './helpers'

const dir = mkdtempSync(join(tmpdir(), 'filmify-record-'))
let app: ElectronApplication
let page: Page
const pick = (id: string) => page.getByTestId(id)
const files = () => readdirSync(dir).filter((name) => !name.endsWith('.tmp'))

beforeAll(async () => {
  ;({ app, page } = await launch({ CHALCHITRA_RECORD_DIR: dir, CHALCHITRA_USER_DATA: join(dir, 'profile') }))
})
afterAll(async () => { await app?.close() })

async function start() {
  await pick('record-start').click()
  await pick('record-stop').waitFor({ timeout: 15_000 })
}

describe('recording studio', () => {
  it('saves microphone audio without a video track and leaves the project alone', async () => {
    await pick('tool-record').click()
    await pick('capture-mode-audio').click()
    await pick('record-start').click()
    await pick('record-cancel').click()
    await pick('record-start').waitFor()
    expect(files().filter((file) => file.startsWith('Recording'))).toEqual([])
    await start()
    await expect.poll(() => page.locator('.capture-status time').textContent()).toMatch(/0:0[1-9]/)
    await pick('record-stop').click()
    await pick('capture-result').waitFor()
    const name = files().find((file) => file.endsWith('.m4a') || file.endsWith('.webm'))
    expect(name).toBeDefined()
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(join(dir, name!)) })
    try {
      expect(await input.getPrimaryAudioTrack()).toBeTruthy()
      expect(await input.getPrimaryVideoTrack()).toBeNull()
      expect(await input.computeDuration()).toBeGreaterThan(0.5)
    } finally { input.dispose() }
    expect(await state(page, '(s) => s.project.media.length')).toBe(0)
  })

  it('records the webcam with the mic off', async () => {
    const before = files()
    await pick('capture-again').click()
    await pick('capture-mode-camera').click()
    await page.getByLabel('Microphone', { exact: true }).uncheck()
    await start()
    await expect.poll(() => page.locator('.capture-status time').textContent()).toMatch(/0:0[1-9]/)
    await pick('record-stop').click()
    await pick('capture-result').waitFor()
    const name = files().find((file) => !before.includes(file))
    const input = new Input({ formats: ALL_FORMATS, source: new FilePathSource(join(dir, name!)) })
    try {
      expect(await input.getPrimaryVideoTrack()).toBeTruthy()
      expect(await input.getPrimaryAudioTrack()).toBeNull()
    } finally { input.dispose() }
  })

  it('draws on a frozen display frame, records the mark and opens the take for editing', async () => {
    await pick('capture-again').click()
    await pick('capture-mode-screen').click()
    await start()
    expect(await page.locator('.nav').getAttribute('inert')).not.toBeNull()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('record:drawRequested'))
    await pick('ink-surface').waitFor()
    const box = (await pick('ink-surface').boundingBox())!
    await pick('ink-box').click()
    await page.mouse.move(box.x + box.width * 0.20, box.y + box.height * 0.20)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.42, { steps: 5 })
    await page.mouse.up()
    await expect.poll(() => page.locator('.capture-status time').textContent()).toMatch(/0:0[1-9]/)
    await page.waitForTimeout(600)
    await pick('record-stop').click()
    await pick('capture-result').waitFor()

    const yellow = await pick('capture-result').locator('video').evaluate(async (video: HTMLVideoElement) => {
      if (!Number.isFinite(video.duration)) {
        const loaded = new Promise((resolve) => video.addEventListener('durationchange', resolve, { once: true }))
        video.currentTime = 100_000
        await loaded
      }
      const seeked = new Promise((resolve) => video.addEventListener('seeked', resolve, { once: true }))
      video.currentTime = video.duration - 0.2
      await seeked
      const canvas = document.createElement('canvas')
      canvas.width = 320; canvas.height = 180
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(video, 0, 0, 320, 180)
      // The synthetic screen's moving block is below this region. Allow for codec and scaling differences.
      const pixels = ctx.getImageData(82, 32, 70, 10).data
      let lit = 0
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 175 && pixels[i + 1] > 125 && pixels[i + 2] < 115) lit++
      }
      return lit > 35
    })
    expect(yellow).toBe(true)
    await pick('capture-edit').click()
    await pick('editor').waitFor()
    expect(await pick('clip').count()).toBe(1)
    expect(await state<number>(page, '(s) => s.project.media[0].duration')).toBeGreaterThan(0.5)
    expect(readdirSync(dir).some((name) => name.endsWith('.tmp'))).toBe(false)
  })
})
