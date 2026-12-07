// My Voices in the built app, with the local engine replaced by a stand-in (CHALCHITRA_FAKE_VOICES copies the
// reference clip instead of running a model) and the fake microphone: set up the engine, record a sample, see that
// cloning waits for consent, clone, hear it, use it for a voice-over, delete it. Paid services are not called.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ElectronApplication, Page } from 'playwright-core'
import { launch, state } from './helpers'

const userData = mkdtempSync(join(tmpdir(), 'chalchitra-voices-'))
let app: ElectronApplication
let page: Page
const errors: string[] = []

beforeAll(async () => {
  ;({ app, page } = await launch({ CHALCHITRA_FAKE_VOICES: '1', CHALCHITRA_USER_DATA: userData }))
  page.on('pageerror', (e) => errors.push(String(e)))
})
afterAll(async () => { await app?.close() })

const click = (id: string) => page.click(`[data-testid="${id}"]`)
const voicesFile = () => join(userData, 'voices', 'voices.json')

describe('My Voices', () => {
  it('shows each engine with its licence badge', async () => {
    await click('nav-myVoices')
    await page.waitForSelector('[data-testid=my-voices]')
    await expect.poll(() => page.locator('.lic-table [data-testid=badge-personal]').count()).toBe(1)
    expect(await page.locator('.lic-table [data-testid=badge-commercial]').count()).toBe(1)
    expect(await page.locator('.lic-table [data-testid=badge-plan]').count()).toBe(1)
  })

  it('clones only after setup, a long enough sample and consent', async () => {
    await click('mv-new')
    await page.fill('[data-testid=mv-name]', 'আমার কণ্ঠ')
    await click('mv-engine-omnivoice')
    await click('mv-setup-omnivoice')
    await expect.poll(() => page.locator('[data-testid=mv-setup-omnivoice]').count()).toBe(0)
    await click('mv-lang-bn')
    expect(await page.locator('[data-testid=mv-clone]').isDisabled()).toBe(true)

    // Chatterbox cannot speak Bangla: the form says so.
    await click('mv-engine-chatterbox')
    await expect.poll(() => page.locator('.mv-form .error').count()).toBeGreaterThan(0)
    await click('mv-engine-omnivoice')

    await click('mv-record')
    await page.waitForSelector('[data-testid=mv-stop]')
    await page.waitForTimeout(6000)
    await click('mv-stop')
    await expect.poll(() => page.locator('[data-testid=mv-samples] li').count()).toBe(1)
    await expect.poll(() => page.locator('[data-testid=mv-sample-check]').getAttribute('class')).toMatch(/hint/)
    expect(await page.locator('[data-testid=mv-clone]').isDisabled()).toBe(true) // still no consent
    await expect.poll(() => page.locator('[data-testid=mv-why]').textContent()).toMatch(/consent/i)

    await page.check('[data-testid=mv-consent]')
    await expect.poll(() => page.locator('[data-testid=mv-clone]').isDisabled()).toBe(false)
    await click('mv-clone')
    await expect.poll(() => page.locator('[data-testid=mv-voice]').count(), { timeout: 20_000 }).toBe(1)
    expect(await page.locator('[data-testid=mv-voice] [data-testid=badge-personal]').count()).toBe(1)

    const saved = JSON.parse(readFileSync(voicesFile(), 'utf8'))
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ name: 'আমার কণ্ঠ', engine: 'omnivoice', language: 'bn', consent: { version: 1, speaker: 'me' } })
    expect(saved[0].samples).toHaveLength(1)
    expect(existsSync(saved[0].samples[0])).toBe(true) // the 10 s reference clip, kept in the app's data folder
  })

  it('speaks with the cloned voice', async () => {
    await click('mv-play')
    await expect.poll(() => page.locator('[data-testid=mv-play]').textContent()).not.toMatch(/…/)
    expect(await page.locator('[data-testid=mv-voice] .error').count()).toBe(0)
  })

  it('appears in the voice picker and makes a voice-over on the timeline', async () => {
    await click('nav-voice')
    await page.fill('[data-testid=voice-text]', 'আজ আমরা একটি ভিডিও বানাব।')
    await page.selectOption('[data-testid=voice-engine]', 'myVoices')
    await expect.poll(() => page.locator('[data-testid=voice-select] option').count()).toBe(1)
    await expect.poll(() => page.locator('.page [data-testid=badge-personal]').count()).toBe(1) // licence shown where it is used
    await click('voice-generate')
    await expect.poll(() => state(page, `(s) => { const t = s.project.tracks.find((t) => t.name === 'Voice'); return t ? t.clips.length : 0 }`), { timeout: 20_000 }).toBe(1)
  })

  it('deletes the voice and its samples after confirming', async () => {
    await click('nav-myVoices')
    const sample = JSON.parse(readFileSync(voicesFile(), 'utf8'))[0].samples[0]
    await click('mv-delete')
    await click('mv-delete-yes')
    await expect.poll(() => page.locator('[data-testid=mv-voice]').count()).toBe(0)
    expect(JSON.parse(readFileSync(voicesFile(), 'utf8'))).toEqual([])
    expect(existsSync(sample)).toBe(false)
    expect(errors).toEqual([])
  })
})
