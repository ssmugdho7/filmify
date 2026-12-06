import { describe, expect, it } from 'vitest'
import { splitForVoice, encodeWAV, modelFor, isReady, readyProviders, textModel, type AIState } from '../../src/renderer/src/engine/ai'
import { scenes, estimateWordTimings, voiceTrack } from '../../src/renderer/src/engine/scriptToVideo'
import { newProject } from '../../src/renderer/src/engine/model'
import { httpError, parseSayVoices, tidyVoices } from '../../src/main/aiText'

const state = (over: Partial<AIState> = {}): AIState => ({
  configs: {}, routing: {}, encryption: true,
  hasKey: { elevenLabs: false, openAI: false, anthropic: false, gemini: false, googleTTS: false, groq: false, openAICompatible: false }, ...over
})

describe('voice text splitting', () => {
  it('keeps short text whole', () => expect(splitForVoice('Hello there.', (s) => s.length < 100)).toEqual(['Hello there.']))
  it('splits at sentence ends, Bangla too', () => {
    const text = 'আমি ভাত খাই। তুমি কী খাও? We eat rice. They eat bread!'
    const parts = splitForVoice(text, (s) => [...s].length <= 20)
    expect(parts.every((p) => [...p].length <= 20)).toBe(true)
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(text)
  })
  it('respects byte limits (Bangla is 3 bytes a letter)', () => {
    const text = 'বাংলা '.repeat(400)
    const fits = (s: string) => new TextEncoder().encode(s).length <= 450
    const parts = splitForVoice(text, fits)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every(fits)).toBe(true)
  })
  it('hard-cuts a word longer than the limit', () => {
    expect(splitForVoice('x'.repeat(25), (s) => s.length <= 10)).toEqual(['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)])
  })
})

describe('script to video', () => {
  it('uses paragraphs as scenes, else sentences', () => {
    expect(scenes('One. Two.\n\nThree.')).toEqual(['One. Two.', 'Three.'])
    expect(scenes('প্রথম কথা। দ্বিতীয় কথা! Third?')).toEqual(['প্রথম কথা।', 'দ্বিতীয় কথা!', 'Third?'])
  })
  it('spreads word timings over the audio', () => {
    const w = estimateWordTimings('a bb ccc', 2, 3)
    expect(w[0].start).toBe(2)
    expect(w[2].end).toBeCloseTo(5)
    expect(w[1].end - w[1].start).toBeGreaterThan(w[0].end - w[0].start)
  })
  it('adds one Voice track after the music track', () => {
    const p = newProject()
    const a = voiceTrack(p), b = voiceTrack(p)
    expect(a).toBe(b)
    expect(p.tracks.map((t) => t.name)).toEqual(['Video 1', 'Overlay', 'Music', 'Voice', 'Captions'])
  })
})

describe('providers', () => {
  it('needs a key, except the custom server which needs a base URL', () => {
    const s = state({ hasKey: { ...state().hasKey, anthropic: true } })
    expect(isReady(s, 'anthropic')).toBe(true)
    expect(isReady(s, 'openAI')).toBe(false)
    expect(isReady(s, 'openAICompatible')).toBe(false)
    expect(isReady({ ...s, configs: { openAICompatible: { baseURL: 'http://localhost:1234/v1', models: {} } } }, 'openAICompatible')).toBe(true)
    expect(readyProviders(s, 'text')).toEqual(['anthropic'])
  })
  it('uses the default model unless one is set', () => {
    expect(modelFor(state(), 'anthropic', 'text')).toBe('claude-opus-5-5')
    expect(modelFor(state({ configs: { anthropic: { baseURL: '', models: { text: 'claude-sonnet-5-5' } } } }), 'anthropic', 'text')).toBe('claude-sonnet-5-5')
  })
  it('picks a text model only when one is ready', () => {
    expect(textModel(state())).toBeNull()
    expect(textModel(state({ hasKey: { ...state().hasKey, gemini: true } }))?.name).toContain('Gemini')
  })
  it('explains HTTP errors in plain words with the provider message', () => {
    expect(httpError('Claude', 401, '{"error":{"message":"invalid x-api-key"}}')).toMatch(/key was rejected.*invalid x-api-key/)
    expect(httpError('ElevenLabs', 429, '{"detail":{"message":"quota"}}')).toMatch(/rate limit.*quota/)
    expect(httpError('X', 503, 'down')).toMatch(/having problems/)
  })
})

describe('system voices and audio', () => {
  it('parses `say -v ?`', () => {
    const out = 'Samantha            en_US    # Hello! My name is Samantha.\nEddy (English (US)) en_US    # Hello!\nPiya   bn_IN  # নমস্কার\n'
    expect(parseSayVoices(out)).toEqual([
      { id: 'Samantha', name: 'Samantha', languageCode: 'en-US' },
      { id: 'Eddy (English (US))', name: 'Eddy (English (US))', languageCode: 'en-US' },
      { id: 'Piya', name: 'Piya', languageCode: 'bn-IN' }
    ])
  })
  it('drops novelty voices and puts natural ones first', () => {
    const v = (name: string) => ({ id: name, name, languageCode: 'en-US' })
    expect(tidyVoices([v('Albert'), v('Eddy (English (US))'), v('Samantha'), v('Zarvox')]).map((x) => x.name)).toEqual(['Samantha', 'Eddy (English (US))'])
  })
  it('writes a valid 16-bit WAV', () => {
    const buf = { numberOfChannels: 1, length: 4, sampleRate: 8000, getChannelData: () => new Float32Array([0, 1, -1, 0.5]) } as unknown as AudioBuffer
    const wav = encodeWAV(buf)
    const v = new DataView(wav.buffer)
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF')
    expect(v.getUint32(24, true)).toBe(8000)
    expect(v.getUint32(40, true)).toBe(8)
    expect([v.getInt16(44, true), v.getInt16(46, true), v.getInt16(48, true)]).toEqual([0, 32767, -32768])
  })
})
