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

it('persists Token Saver, sends a smaller opt-in AI draft and avoids automatic writing or retries', async () => {
  const requests: DraftRequest[] = []
  let reply: 'ok' | 'length' | 'unavailable' = 'ok'
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    requests.push(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    if (reply === 'unavailable') res.writeHead(503, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message: 'Temporary problem' } }))
    else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      choices: [{ finish_reason: reply === 'length' ? 'length' : 'stop', message: { content: 'Rinse the paper filter.\n\nPour the rinse water away.' } }]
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
      await page.getByTestId('nav-content').click()
      const saver = page.getByTestId('content-token-saver').getByRole('checkbox')
      await saver.waitFor()
      expect(await saver.isChecked()).toBe(false)

      const title = page.getByTestId('content-title')
      const notes = page.getByTestId('content-notes')
      const script = page.getByTestId('content-script')
      const draft = page.getByTestId('content-ai-draft')
      await title.fill('Paper filter prep')
      const context = 'Rinse the paper filter with hot water. Discard the rinse water before adding coffee.'
      await notes.fill(context)
      await draft.click()
      await expect.poll(() => script.inputValue()).toContain('Pour the rinse water away.')
      expect(requests).toHaveLength(1)

      await script.fill('')
      await saver.check()
      await expect.poll(() => draft.textContent()).toContain('Token Saver')
      await draft.click()
      await expect.poll(() => script.inputValue()).toContain('Pour the rinse water away.')
      expect(requests).toHaveLength(2)
      expect(requests[1].max_tokens).toBeLessThan(requests[0].max_completion_tokens!)
      const prompt = (req: DraftRequest) => req.messages.map((message) => message.content).join('\n')
      expect(prompt(requests[1]).length).toBeLessThan(prompt(requests[0]).length)
      expect(prompt(requests[1])).toContain(context)

      const error = page.getByTestId('content-studio').getByRole('alert')
      reply = 'length'
      await script.fill('')
      await draft.click()
      await expect.poll(() => error.textContent()).toContain('output limit')
      expect(await script.inputValue()).toBe('')
      expect(await notes.inputValue()).toBe(context)

      reply = 'unavailable'
      await draft.click()
      await expect.poll(() => error.textContent()).toContain('Temporary problem')
      expect(requests).toHaveLength(4)

      await page.reload()
      await page.getByTestId('nav-settings').click()
      const saved = page.getByTestId('settings-token-saver').getByRole('checkbox')
      await expect.poll(() => saved.isChecked()).toBe(true)

      await page.getByTestId('nav-ad').click()
      await page.getByTestId('ad-product').fill('Paper filter')
      await page.getByTestId('ad-next').click()
      await page.getByTestId('ad-next').click()
      await page.getByTestId('ad-scenes').waitFor()
      await page.getByTestId('ad-hook').first().waitFor()
      expect(requests).toHaveLength(4)
      await page.getByTestId('nav-home').click()
      await page.getByTestId('wish').fill('Something with a round table and a blue sky')
      await page.getByTestId('wish').press('Enter')
      await page.getByText('Not sure what that is yet:', { exact: false }).waitFor()
      expect(requests).toHaveLength(4)
    } finally {
      await app.close()
    }
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => server.close((e) => e ? reject(e) : resolve()))
  }
})
