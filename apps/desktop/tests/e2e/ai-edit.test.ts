import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { answerDialogs, launch, mainClips, png, state } from './helpers'

it('reviews text, a brief and an image with a configured model, applies once and supports undo', async () => {
  type Part = { type: string; text?: string; image_url?: { url: string } }
  const requests: { max_tokens?: number; messages: { role: string; content: string | Part[] }[] }[] = []
  let edits: object[] = [
    { op: 'trimStart', clip: 1, at: 1 },
    { op: 'trimEnd', clip: 1, at: 3 },
    { op: 'aspect', value: 'portrait9x16' },
    { op: 'title', text: 'Summer sale', at: 0, duration: 2 }
  ]
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    requests.push(JSON.parse(Buffer.concat(chunks).toString()))
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ edits, message: '' }) } }]
    }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing mock model port')
    const dir = mkdtempSync(join(tmpdir(), 'filmify-ai-edit-'))
    const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
    const pick = (name: string) => page.getByTestId(name)
    try {
      const asset = png(join(dir, 'cover.png'), 640, 360, [100, 40, 150])
      await answerDialogs(app, [asset])
      await pick('empty-import').click()
      await pick('clip').first().waitFor()
      await pick('tool-aiEdit').click()
      await pick('ai-edit-prompt').fill('Keep this edit brief while I configure my model.')
      await pick('ai-edit-setup').click()
      await page.getByRole('dialog', { name: 'AI Providers' }).waitFor()
      await page.keyboard.press('Escape')
      expect(await pick('ai-edit-prompt').inputValue()).toContain('configure my model')
      expect(await state(page, '(s) => s.page')).toBe('editor')
      await pick('tool-aiEdit').click()
      await page.evaluate((port) => window.api.saveAISettings({
        tokenSaver: true,
        configs: { openAICompatible: { baseURL: `http://127.0.0.1:${port}/v1`, models: { text: 'test-vision' } } }
      }), address.port)
      await pick('tool-aiEdit').click()
      await pick('ai-edit-prompt').fill('Trim to three seconds and add a title for Reels.')
      await page.locator('input[aria-label="Attach brief"]').setInputFiles({
        name: 'client-brief.md', mimeType: 'text/markdown', buffer: Buffer.from('Use the words Summer sale.')
      })
      await page.locator('input[aria-label="Reference image"]').setInputFiles(asset)
      expect(requests).toHaveLength(0)
      await pick('ai-edit-generate').click()
      await pick('ai-edit-review').waitFor()
      expect(await pick('ai-edit-review').textContent()).toContain('Trim end')
      expect((await mainClips(page))[0].duration).toBe(5)
      expect(requests).toHaveLength(1)
      expect(requests[0].max_tokens).toBe(750)
      const parts = requests[0].messages[1].content as Part[]
      expect(parts[0].text).toContain('Use the words Summer sale.')
      expect(parts[0].text).toContain('Trim to three seconds')
      expect(parts[1].image_url?.url).toMatch(/^data:image\/jpeg;base64,/)
      await pick('ai-edit-apply').click()
      expect((await mainClips(page))[0].duration).toBe(3)
      expect(await state(page, '(s) => s.project.aspect')).toBe('portrait9x16')
      await pick('tool-undo').click()
      expect((await mainClips(page))[0].duration).toBe(5)
      expect(await state(page, '(s) => s.project.aspect')).toBe('landscape16x9')

      await pick('ai-edit-generate').click()
      await pick('ai-edit-review').waitFor()
      await page.getByRole('textbox', { name: 'Project name' }).fill('Updated after AI review')
      expect(await pick('ai-edit-apply').isDisabled()).toBe(true)

      edits = [{ op: 'title', text: 'Never applied', at: 0, duration: 2 }, { op: 'remove', clip: 999 }]
      await pick('ai-edit-generate').click()
      await pick('ai-edit-panel').getByRole('alert').waitFor()
      expect(await pick('ai-edit-apply').count()).toBe(0)
      expect(await pick('clip').count()).toBe(1)
    } finally { await app.close() }
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close((e) => e ? reject(e) : resolve()))
  }
})
