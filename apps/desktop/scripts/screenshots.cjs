// Screenshots of every page, the main editor panels and a few tour steps, in English and Bangla, for the docs and
// for checking the layout by eye. Run after `npm run build`:  node scripts/screenshots.cjs [outDir]
const { _electron } = require('playwright-core')
const { mkdirSync } = require('node:fs')
const { resolve } = require('node:path')

const appDir = resolve(__dirname, '..')
const out = resolve(process.argv[2] ?? resolve(appDir, '../../docs/screenshots'))
mkdirSync(out, { recursive: true })

;(async () => {
  const app = await _electron.launch({ args: ['.'], cwd: appDir, env: { ...process.env, CHALCHITRA_FAKE_CAPTURE: '1' } })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForSelector('[data-testid=home]')
  page.setDefaultTimeout(20_000)
  const shot = (name) => { console.log(name); return page.screenshot({ path: `${out}/${name}.png` }) }
  const nav = async (p) => { await page.click(`[data-testid=${p === 'record' ? 'tool-record' : 'nav-' + p}]`); await page.waitForTimeout(400) }

  for (const lang of ['en', 'bn']) {
    await page.evaluate((l) => { localStorage.clear(); localStorage.setItem('lang', l) }, lang)
    await page.reload()
    await page.waitForSelector('[data-testid=home]')
    await shot(`${lang}-01-home`)
    await page.click('[data-testid=intent-ad]')
    await shot(`${lang}-02-home-howto`)

    // The editor opens with its tour on a sample project.
    await nav('editor')
    await page.waitForSelector('[data-testid=tour]')
    await shot(`${lang}-03-tour-preview`)
    for (let i = 0; i < 50; i++) {
      if ((await page.locator('.tour-bubble h3').textContent())?.match(/2×|2x|Speed|স্পিড/i)) break
      await page.click('[data-testid=tour-next]')
    }
    await page.waitForTimeout(400)
    await shot(`${lang}-04-tour-speed`)
    // Close the tour but keep its sample project to show the panels on (Skip would put the empty project back).
    await page.evaluate(() => globalThis.__editor.setState({ tour: null }))
    const more = page.getByTestId('more-tools')
    if (await more.getAttribute('aria-expanded') === 'false') await more.click()

    for (const [panel, name] of [['zoom', '05-zoom'], ['transitions', '06-transitions'], ['text', '07-text'], ['voice', '08-voice'], ['hooks', '09-hooks'], ['effects', '10-motion']]) {
      await page.click(`[data-testid=tool-${panel}]`)
      if (panel === 'hooks') await page.click('[data-testid=hook-get]')
      await page.waitForTimeout(500)
      await shot(`${lang}-${name}`)
    }
    await page.locator('[data-testid=clip]').first().click()
    await page.waitForTimeout(300)
    await shot(`${lang}-11-clip-bar`)

    await nav('ad')
    await page.fill('[data-testid=ad-product]', lang === 'bn' ? 'কোল্ড ব্রু কফি' : 'Cold brew coffee')
    await page.fill('[data-testid=ad-price]', '৳450')
    await shot(`${lang}-12-ad-step1`)
    await page.click('[data-testid=ad-next]')
    await page.waitForTimeout(1500)
    await shot(`${lang}-13-ad-templates`)
    await page.click('[data-testid=ad-next]')
    await page.waitForSelector('[data-testid=ad-hook]')
    await shot(`${lang}-14-ad-hooks`)

    for (const [p, name] of [['record', '15-record'], ['captions', '16-captions'], ['voice', '17-voice'], ['music', '18-music'], ['brand', '19-brand'], ['myVoices', '22-my-voices'], ['learn', '20-learn'], ['settings', '21-settings']]) {
      await nav(p)
      await page.waitForTimeout(p === 'record' ? 1200 : 400)
      await shot(`${lang}-${name}`)
    }
    await nav('myVoices')
    await page.click('[data-testid=mv-new]')
    await page.click('[data-testid=mv-engine-omnivoice]')
    await page.click(`[data-testid=mv-lang-${lang}]`)
    await page.waitForTimeout(300)
    await shot(`${lang}-23-my-voices-new`)
  }
  if (errors.length) console.error(errors.join('\n'))
  await app.close()
  console.log(`saved to ${out}`)
})().catch((e) => { console.error(e); process.exit(1) })
