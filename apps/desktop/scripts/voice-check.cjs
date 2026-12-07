// Real check of a local cloning engine, end to end in the built app: set up the engine (downloads on first run),
// clone a voice from a reference clip, then press "Check clarity" (speak a test sentence, transcribe it with the
// on-device Whisper, score it). Prints the score and what Whisper heard. Not part of CI: it downloads gigabytes.
//   npm run build && node scripts/voice-check.cjs <reference.wav> [omnivoice|chatterbox] [bn|en]
const { _electron } = require('playwright-core')
const { mkdtempSync, readFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')

const [ref, engine = 'omnivoice', lang = 'bn'] = process.argv.slice(2)
if (!ref) { console.error('usage: node scripts/voice-check.cjs <reference.wav> [omnivoice|chatterbox] [bn|en]'); process.exit(2) }
const userData = mkdtempSync(join(tmpdir(), 'chalchitra-voicecheck-'))

;(async () => {
  const app = await _electron.launch({ args: ['.'], cwd: resolve(__dirname, '..'), env: { ...process.env, CHALCHITRA_USER_DATA: userData } })
  const page = await app.firstWindow()
  page.on('console', (m) => { if (m.type() === 'error') console.error('[window]', m.text()) })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForSelector('[data-testid=home]')
  await page.evaluate(() => { localStorage.setItem('tour.editor', 'skipped'); localStorage.setItem('tip.myVoices', '1') })
  await page.click('[data-testid=nav-myVoices]')
  await page.click('[data-testid=mv-new]')
  await page.fill('[data-testid=mv-name]', 'Check')
  await page.click(`[data-testid=mv-engine-${engine}]`)
  if (await page.locator(`[data-testid=mv-setup-${engine}]`).count()) {
    console.log('setting up', engine, '(first run downloads the model)…')
    await page.click(`[data-testid=mv-setup-${engine}]`)
    await page.waitForSelector(`[data-testid=mv-setup-${engine}]`, { state: 'detached', timeout: 60 * 60_000 })
    const err = await page.locator('[data-testid=mv-error], .mv-form .error').allTextContents()
    if (err.length) throw new Error(err.join('\n'))
  }
  await page.click(`[data-testid=mv-lang-${lang}]`)
  await app.evaluate(({ dialog }, files) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files }) }, [resolve(ref)])
  await page.click('[data-testid=mv-add-files]')
  await page.waitForSelector('[data-testid=mv-samples] li')
  await page.check('[data-testid=mv-consent]')
  await page.click('[data-testid=mv-clone]')
  await page.waitForSelector('[data-testid=mv-voice]', { timeout: 120_000 })
  const t0 = Date.now()
  await page.click('[data-testid=mv-check]')
  await page.waitForSelector('[data-testid=mv-clarity], [data-testid=mv-voice] .error', { timeout: 60 * 60_000 })
  const err = await page.locator('[data-testid=mv-voice] .error').allTextContents()
  if (err.length) throw new Error(err.join('\n'))
  console.log(await page.locator('[data-testid=mv-clarity]').textContent())
  console.log(await page.locator('[data-testid=mv-heard]').textContent())
  console.log(`speak + transcribe took ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  const voices = JSON.parse(readFileSync(join(userData, 'voices', 'voices.json'), 'utf8'))
  console.log(JSON.stringify(voices[0].clarity))
  await page.screenshot({ path: join(userData, 'my-voices.png') })
  console.log('screenshot:', join(userData, 'my-voices.png'))
  await app.close()
})().catch((e) => { console.error(e); process.exit(1) })
