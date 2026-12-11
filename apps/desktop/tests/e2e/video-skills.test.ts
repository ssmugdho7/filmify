import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, shared, state } from './helpers'

it('installs a pinned GitHub collection and a local folder, then inserts a verified video and a trimmed source range', async () => {
  const root = mkdtempSync(join(tmpdir(), 'filmify-skills-'))
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(root, 'profile') })
  const pick = (id: string) => page.getByTestId(id)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  try {
    const clip = await page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 128
      canvas.height = 72
      const ctx = canvas.getContext('2d')!
      const stream = canvas.captureStream(15)
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
      const done = new Promise<Blob>((resolve) => { recorder.ondataavailable = (event) => resolve(event.data) })
      recorder.start()
      let frame = 0
      const timer = setInterval(() => {
        ctx.fillStyle = frame++ % 2 ? 'navy' : 'green'
        ctx.fillRect(0, 0, 128, 72)
      }, 60)
      await new Promise((resolve) => setTimeout(resolve, 750))
      recorder.stop()
      clearInterval(timer)
      stream.getTracks().forEach((track) => track.stop())
      return Array.from(new Uint8Array(await (await done).arrayBuffer()))
    })
    const bytes = Buffer.from(clip)
    const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
    await app.evaluate(({ net }, fixture) => {
      const original = net.fetch
      const api = 'https://api.github.com/repos/demo/video-skill'
      const sha = 'a'.repeat(40), tree = 'b'.repeat(40)
      net.fetch = async (url, options) => {
        if (url === `${api}/commits?per_page=1`) return Response.json([{ sha, commit: { tree: { sha: tree } } }])
        if (url === `${api}/git/trees/${tree}?recursive=1`) return Response.json({ tree: [
          { type: 'blob', mode: '100644', path: 'renders/sample clip.webm', sha: fixture.blob, size: fixture.bytes.length },
          { type: 'blob', mode: '100644', path: 'data/videos.json', sha: 'c'.repeat(40), size: 120 },
          { type: 'blob', mode: '100644', path: 'SKILL.md', sha: 'd'.repeat(40), size: 20 }
        ] })
        const raw = `https://raw.githubusercontent.com/demo/video-skill/${sha}`
        if (url === `${raw}/renders/sample%20clip.webm`) return new Response(Uint8Array.from(fixture.bytes))
        if (url === `${raw}/data/videos.json`) return Response.json([
          { slug: 'recipe', title: 'A recipe in motion', category: 'explainer', author: 'Editor',
            tech_tags: ['canvas', 'recipe'], post_url: 'https://example.com/recipe', prompt: 'Creator notes' },
          { slug: 'bad-link', post_url: 'file:///etc/passwd' }
        ])
        return original.call(net, url, options)
      }
    }, { bytes: clip, blob })
    await pick('media-open-skills').click()
    await pick('skill-repo').fill('https://github.com/demo/video-skill')
    await pick('skill-install').click()
    await expect.poll(() => pick('skill-entry').count()).toBe(2)
    await pick('skill-search').fill('recipe')
    await pick('skill-entry').click()
    expect(await page.getByRole('link', { name: /original/i }).getAttribute('href')).toBe('https://example.com/recipe')
    await pick('skill-start-motion').click()
    expect(await pick('library-motion').getAttribute('aria-pressed')).toBe('true')

    await pick('library-skills').click()
    await pick('skill-search').fill('sample clip')
    await pick('skill-entry').click()
    expect(existsSync(join(root, 'profile', 'video-skill-media', blob, 'sample clip.webm'))).toBe(false)
    await pick('skill-preview-button').click()
    const video = pick('skill-preview').locator('video')
    await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.videoWidth)).toBe(128)
    await pick('skill-use').click()
    await expect.poll(() => state(page, '(s) => s.project.tracks[0].clips.length')).toBe(1)
    expect(readFileSync(join(root, 'profile', 'video-skill-media', blob, 'sample clip.webm'))).toEqual(bytes)

    const folder = join(root, 'camera-kit')
    mkdirSync(folder)
    writeFileSync(join(folder, 'bed.wav'), readFileSync(join(shared, 'assets', 'sfx', 'drumroll.wav')))
    await answerDialogs(app, [folder])
    await pick('skill-library').getByRole('button', { name: 'Back', exact: true }).click()
    await pick('skill-folder').click()
    await pick('skill-entry').filter({ hasText: 'bed.wav' }).click()
    await pick('skill-use').click()
    await expect.poll(() => state(page, '(s) => s.project.media.map(m => m.kind)')).toEqual(['video', 'audio'])
    await pick('media-kind').selectOption('audio')
    await pick('media-source').click()
    const audio = pick('source-monitor').locator('audio')
    await expect.poll(() => audio.evaluate((node: HTMLAudioElement) => node.readyState)).toBeGreaterThan(0)
    await audio.evaluate((node: HTMLAudioElement) => { node.currentTime = 0.2 })
    await pick('source-in').click()
    await audio.evaluate((node: HTMLAudioElement) => { node.currentTime = 0.7 })
    await pick('source-out').click()
    await pick('source-insert').click()
    const range = await state<{ sourceIn: number; duration: number }>(page, '(s) => s.project.tracks.find(t => t.kind === "audio").clips.at(-1)')
    expect(range.sourceIn).toBeCloseTo(0.2, 2)
    expect(range.duration).toBeCloseTo(0.5, 2)

    const divider = page.getByRole('separator', { name: 'Media', exact: true })
    const before = Number(await divider.getAttribute('aria-valuenow'))
    await divider.press('ArrowRight')
    await page.reload()
    await pick('editor').waitFor()
    expect(Number(await divider.getAttribute('aria-valuenow'))).toBe(before + 12)
    await pick('media-open-skills').click()
    await expect.poll(() => pick('skill-collection').locator('option').count()).toBe(2)
    expect(errors).toEqual([])
  } finally { await app.close() }
})
