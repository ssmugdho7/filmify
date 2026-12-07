import { describe, expect, it } from 'vitest'
import {
  canClone, checkSamples, clarity, editDistance, elevenLabsAddForm, elevenLabsDeletePath, engineInfo, ENGINES, newConsent, normalizeForCompare, speaks, TEST_SENTENCES, verdict
} from '../../src/renderer/src/engine/clones'

describe('cloning engines', () => {
  it('labels each engine with what its licence allows', () => {
    expect(engineInfo('omnivoice').license).toBe('personal') // model weights CC BY-NC
    expect(engineInfo('chatterbox').license).toBe('commercial') // MIT
    expect(engineInfo('elevenLabs').license).toBe('plan')
    expect(ENGINES.filter((e) => e.local).map((e) => e.id)).toEqual(['omnivoice', 'chatterbox'])
  })

  it('knows which engine speaks Bangla', () => {
    expect(speaks('omnivoice', 'bn')).toBe(true)
    expect(speaks('elevenLabs', 'bn')).toBe(true)
    expect(speaks('chatterbox', 'bn')).toBe(false)
    expect(speaks('chatterbox', 'en-US')).toBe(true)
    expect(speaks('chatterbox', 'hi')).toBe(true)
  })
})

describe('samples and consent', () => {
  it('checks sample length per engine', () => {
    expect(checkSamples('elevenLabs', [4, 4])).toMatchObject({ ok: false, problem: 'tooShort' })
    expect(checkSamples('elevenLabs', [20])).toMatchObject({ ok: true, short: true })
    expect(checkSamples('elevenLabs', [40, 40])).toMatchObject({ ok: true, short: false, total: 80 })
    expect(checkSamples('elevenLabs', Array(26).fill(10))).toMatchObject({ ok: false, problem: 'tooMany' })
    expect(checkSamples('elevenLabs', [31 * 60])).toMatchObject({ ok: false, problem: 'tooLong' })
    // Local engines use the first clip only, cut to 10 s, so a long recording is fine and counts as 10 s.
    expect(checkSamples('omnivoice', [2])).toMatchObject({ ok: false, problem: 'tooShort' })
    expect(checkSamples('omnivoice', [5])).toMatchObject({ ok: true, short: true })
    expect(checkSamples('omnivoice', [45])).toMatchObject({ ok: true, short: false })
    expect(checkSamples('chatterbox', [4])).toMatchObject({ ok: false })
  })

  it('never clones without consent and a name', () => {
    const good = checkSamples('elevenLabs', [60])
    expect(canClone('Me', false, good)).toBe(false)
    expect(canClone('  ', true, good)).toBe(false)
    expect(canClone('Me', true, checkSamples('elevenLabs', [3]))).toBe(false)
    expect(canClone('Me', true, good)).toBe(true)
    const c = newConsent('permission', new Date('2026-12-07T10:00:00Z'))
    expect(c).toEqual({ version: 1, at: '2026-12-07T10:00:00.000Z', speaker: 'permission' })
  })
})

describe('ElevenLabs requests', () => {
  it('builds the add-voice form with the consent noted and at most 25 files', () => {
    const r = elevenLabsAddForm({ name: ' My voice ', language: 'bn', consent: newConsent('me', new Date('2026-12-07T00:00:00Z')) }, Array.from({ length: 30 }, (_, i) => `/s/${i}.wav`))
    expect(r.path).toBe('/v1/voices/add')
    expect(r.form.fields.find(([k]) => k === 'name')?.[1]).toBe('My voice')
    expect(r.form.fields.find(([k]) => k === 'description')?.[1]).toContain('own voice, 2026-12-07')
    expect(JSON.parse(r.form.fields.find(([k]) => k === 'labels')![1])).toEqual({ language: 'bn', app: 'chalchitra' })
    expect(r.form.files).toHaveLength(25)
    expect(r.form.files[0]).toEqual({ field: 'files', path: '/s/0.wav' })
    expect(elevenLabsDeletePath('abc/../x')).toBe('/v1/voices/abc%2F..%2Fx')
  })
})

describe('clarity score', () => {
  it('ignores punctuation, case and spacing', () => {
    expect(normalizeForCompare('Hello, World!')).toEqual([...'helloworld'])
    expect(normalizeForCompare('আজ আমরা।')).toEqual([...'আজআমরা'])
    expect(clarity('Hello, world.', 'hello world')).toBe(1)
  })

  it('scores Bangla by letters, 1 for a perfect match', () => {
    const s = TEST_SENTENCES.bn
    expect(clarity(s, s)).toBe(1)
    expect(clarity(s, s.replace('ভিডিও', 'ভিডিয়ো'))).toBeGreaterThan(0.9)
    expect(clarity(s, '')).toBe(0)
    expect(clarity(s, 'something else entirely in english')).toBeLessThan(0.2)
  })

  it('edit distance and verdicts', () => {
    expect(editDistance([...'kitten'], [...'sitting'])).toBe(3)
    expect(verdict(0.95)).toBe('good')
    expect(verdict(0.7)).toBe('ok')
    expect(verdict(0.3)).toBe('poor')
  })
})
