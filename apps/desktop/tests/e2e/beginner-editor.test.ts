import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, png, shared, state } from './helpers'

it('guides a first edit from the help icon and opens the right controls from the canvas edge', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'filmify-beginner-'))
  const { app, page } = await launch({}, { fakeMic: true })
  const pick = (id: string) => page.getByTestId(id)
  const ask = async (question: string, tool: string) => {
    await pick('help-btn').click()
    const dialog = pick('editing-help')
    await pick('editing-question').fill(question)
    await dialog.getByRole('button', { name: 'Ask', exact: true }).click()
    await dialog.getByTestId(`help-open-${tool}`).click()
  }
  const videoInfo = () => state<{ duration: number; speed: number; keyframes: { time: number; transform: { scale: number } }[] }>(
    page, '(s) => s.project.tracks[0].clips[0]')
  try {
    await app.evaluate(({ app }, path) => app.setPath('videos', path), dir)
    const icon = pick('show-inspector')
    await icon.waitFor()
    expect(await pick('editor-dock').isVisible()).toBe(false)
    await icon.click()
    await pick('inspector').waitFor()
    await pick('hide-dock').click()
    await icon.waitFor()
    expect(await icon.textContent()).toBe('')
    await page.keyboard.press('?')
    await pick('editing-help').waitFor()
    await page.keyboard.press('Escape')
    expect(await pick('editing-help').count()).toBe(0)

    // Record a small synthetic video in Chromium for the import and retiming workflow.
    const video = join(dir, 'demo.webm')
    const bytes = await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(24)
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const results: Blob[] = []
      const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve() })
      recorder.ondataavailable = ({ data }) => { if (data.size) results.push(data) }
      const paint = (step: number) => {
        ctx.fillStyle = '#173450'
        ctx.fillRect(0, 0, 320, 180)
        ctx.fillStyle = '#ffd244'
        ctx.fillRect(75 + step % 25, 80, 60, 35)
      }
      recorder.start()
      let step = 0
      const timer = setInterval(() => paint(step++), 40)
      await new Promise((resolve) => setTimeout(resolve, 4100))
      recorder.stop()
      await stopped
      clearInterval(timer)
      stream.getTracks().forEach((track) => track.stop())
      return Array.from(new Uint8Array(await new Blob(results).arrayBuffer()))
    })
    writeFileSync(video, Buffer.from(bytes))
    await answerDialogs(app, [video, png(join(dir, 'End.png'), 320, 180, [18, 60, 35])])
    await ask('How do I add media?', 'add')
    await expect.poll(() => pick('clip').count()).toBe(2)
    await pick('clip').filter({ hasText: 'demo.webm' }).dblclick()
    const original = (await videoInfo()).duration

    await ask('How do I change the speed of this video?', 'speed')
    await pick('speed-2').click()
    expect((await videoInfo()).duration).toBeCloseTo(original / 2)
    await pick('speed-1').click()
    await ask('How can I zoom into a detail for two seconds and then return?', 'zoom')
    await pick('zoom-hold').fill('2')
    await pick('zoom-hold').press('Enter')
    await pick('zoom-here').click()
    await pick('preview-canvas').click({ position: { x: 70, y: 90 } })
    const keys = (await videoInfo()).keyframes
    expect(keys[2].time - keys[1].time).toBeCloseTo(2)
    expect(keys[1].transform.scale).toBeGreaterThan(1)
    expect(keys.at(-1)?.transform.scale).toBe(1)

    await ask('How do I add a transition between clips?', 'transitions')
    await pick('transition-crossfade').click()
    await pick('transition-duration').focus()
    await page.keyboard.press('End')
    expect(await state(page, '(s) => s.project.tracks[0].clips[1].transitionDuration')).toBeGreaterThan(0.5)
    expect(await state(page, '(s) => s.project.tracks[0].clips[1].transitionIn')).toBe('crossfade')
    await ask('How do I add an arrow graphic?', 'effects')
    await pick('graphic-arrow').click()
    expect(await state(page, '(s) => s.project.tracks[1].clips.some((c) => c.content.shape?._0.kind === "arrow")')).toBe(true)

    await answerDialogs(app, [join(shared, 'assets', 'sfx', 'drumroll.wav')])
    await ask('Can I import my existing voice recording?', 'voice')
    await pick('voice-import').click()
    const voice = () => state<{ start: number; duration: number; volume: number; speed: number }[]>(
      page, '(s) => s.project.tracks.find((t) => t.name === "Voice")?.clips ?? []')
    await expect.poll(async () => (await voice()).length).toBe(1)
    await ask('How can I mute this clip?', 'audio')
    await pick('clip-mute').click()
    expect((await voice())[0].volume).toBe(0)
    await pick('clip-mute').click()
    expect((await voice())[0].volume).toBe(1)
    await pick('clip-speed').click()
    await pick('speed-0.5').click()
    expect((await voice())[0].speed).toBe(0.5)

    await ask('How do I record narration with my mic?', 'voice')
    await pick('panel-voice').getByRole('checkbox', { name: /^Clean up automatically/ }).uncheck()
    await pick('voice-record').click()
    await pick('voice-stop').waitFor({ timeout: 10000 })
    await expect.poll(() => state<number>(page, '(s) => s.playhead')).toBeGreaterThan(0.65)
    await pick('voice-stop').click()
    await expect.poll(async () => (await voice()).length).toBe(2)
    expect((await voice())[1].duration).toBeGreaterThan(0)
  } finally { await app.close() }
})
