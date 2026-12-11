import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { launch } from './helpers'

it.skipIf(!['darwin', 'win32'].includes(process.platform))('shows a download button on the Editor when a compatible release appears', async () => {
  const { app, page } = await launch({ CHALCHITRA_USER_DATA: mkdtempSync(join(tmpdir(), 'filmify-updates-')) })
  const pick = (id: string) => page.getByTestId(id)
  try {
    await page.evaluate(() => window.api.checkRelease())
    const target = await app.evaluate(({ app, net, shell }) => {
      const platform = process.platform
      const arch = process.arch
      const name = platform === 'darwin' ? `Filmify-1.0.0-${arch}.dmg` : `Filmify-Setup-1.0.0-${arch}.exe`
      const url = `https://github.com/ssmugdho7/filmify/releases/download/v1.0.0/${name}`
      const global = globalThis as typeof globalThis & { openedRelease?: string; newerRelease?: boolean }
      const originalFetch = net.fetch
      net.fetch = (input, options) => input === 'https://api.github.com/repos/ssmugdho7/filmify/releases/latest'
        ? Promise.resolve(Response.json({
          tag_name: global.newerRelease ? 'v1.0.0' : `v${app.getVersion()}`, draft: false, prerelease: false,
          assets: [{ name, state: 'uploaded', browser_download_url: url }]
        }))
        : originalFetch.call(net, input, options)
      shell.openExternal = async (opened) => { global.openedRelease = opened }
      // Age the startup result so the reloaded window rechecks the release.
      const now = Date.now
      Date.now = () => now() + (global.newerRelease ? 10 : 5) * 60 * 60 * 1000
      return url
    })
    await pick('help-btn').click()
    await pick('help-updates').click()
    await page.getByText('You have the latest version.', { exact: true }).waitFor()
    expect(await pick('editor-update').count()).toBe(0)
    await app.evaluate(() => { (globalThis as typeof globalThis & { newerRelease?: boolean }).newerRelease = true })
    if (process.env.CHALCHITRA_PACKAGED_APP) {
      await page.reload()
    } else {
      await pick('help-btn').click()
      await pick('help-updates').click()
    }
    await expect.poll(() => pick('editor-update').getAttribute('title')).toBe('Download Filmify 1.0.0')
    await pick('editor-update').click()
    await expect.poll(() => app.evaluate(() => (globalThis as typeof globalThis & { openedRelease?: string }).openedRelease)).toBe(target)
  } finally { await app.close() }
})
