import { createServer } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { expect, it } from 'vitest'
import { launch } from './helpers'

interface DraftRequest {
  max_completion_tokens?: number
  max_tokens?: number
  messages: { role: string; content: string }[]
}

it('persists Token Saver, makes shorter opt-in hook requests and falls back to local ideas without retrying', async () => {
  const requests: DraftRequest[] = []
  let reply: 'ok' | 'unavailable' = 'ok'
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    requests.push(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    if (reply === 'unavailable') res.writeHead(503, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message: 'Temporary problem' } }))
    else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(['Start with a warm filter', 'Pour the rinse water away', 'See the paper turn translucent']) } }]
    }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('Mock writing endpoint has no address')
    const dir = mkdtempSync(join(tmpdir(), 'filmify-token-saver-'))
    const { app, page } = await launch({ CHALCHITRA_USER_DATA: join(dir, 'data') })
    try {
      await page.evaluate((port) => window.api.saveAISettings({
        configs: { openAICompatible: { baseURL: `http://127.0.0.1:${port}/v1`, models: { text: 'filmify-test-draft' } } }
      }), address.port)
      const openAISettings = async () => {
        await page.getByTestId('help-btn').click()
        await page.getByTestId('help-ai-settings').click()
        return page.getByTestId('settings-token-saver').getByRole('checkbox')
      }
      const saver = await openAISettings()
      expect(await saver.isChecked()).toBe(false)
      await page.keyboard.press('Escape')

      await page.getByTestId('tool-hooks').click()
      await page.getByTestId('hook-topic').fill('Paper filter prep')
      const context = 'Rinse the paper filter with hot water. Discard the rinse water before adding coffee.'
      await page.getByTestId('hook-detail').fill(context)
      const options = page.getByTestId('hook-option')
      await page.getByTestId('hook-get').click()
      await expect.poll(() => options.count()).toBe(5)
      expect(requests).toHaveLength(0)
      await page.getByTestId('hook-ai').click()
      await expect.poll(() => options.nth(1).textContent()).toContain('Pour the rinse water away')

      await (await openAISettings()).check()
      await page.keyboard.press('Escape')
      await page.getByTestId('hook-ai').click()
      await expect.poll(() => requests.length).toBe(2)
      expect(requests[1].max_tokens).toBeLessThan((requests[0].max_tokens ?? requests[0].max_completion_tokens)!)
      const prompt = (req: DraftRequest) => req.messages.map((message) => message.content).join('\n')
      expect(prompt(requests[1]).length).toBeLessThan(prompt(requests[0]).length)
      expect(prompt(requests[1])).toContain('Creator detail: ' + context.replace(/\.$/, ''))

      reply = 'unavailable'
      await page.getByTestId('hook-ai').click()
      await expect.poll(() => options.count()).toBe(5)
      expect(requests).toHaveLength(3)
      expect(await page.getByTestId('hook-detail').inputValue()).toBe(context)

      await page.reload()
      await page.getByTestId('editor').waitFor()
      const persisted = await openAISettings()
      await expect.poll(() => persisted.isChecked()).toBe(true)
    } finally {
      await app.close()
    }
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close((e) => e ? reject(e) : resolve()))
  }
})
