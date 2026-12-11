// AI providers on the window side: which provider does what, voices (built-in and cloud), text models for writing
// scripts, translating captions and titles. Ported from the macOS app (AIProviders.swift, RemoteVoice.swift,
// TextModels.swift, ChunkedVoiceProvider.swift). Requests go through the main process, which holds the keys.
import type { AISettings } from '../../../preload/index'
import type { AIRequest, ProviderID } from '../../../main/ai'

import { LOCAL_VOICES, localVoice, speakLocal } from './narrator'
import type { DeliveryStyle } from './narrationPlan'

export type { ProviderID }
export type Capability = 'voice' | 'transcription' | 'text'

export interface ProviderInfo { id: ProviderID; name: string; capabilities: Capability[]; baseURL: string; models: Partial<Record<Capability, string>>; keyURL?: string; keyRequired: boolean }

export const PROVIDERS: ProviderInfo[] = [
  { id: 'elevenLabs', name: 'ElevenLabs', capabilities: ['voice', 'transcription'], baseURL: 'https://api.elevenlabs.io', models: { voice: 'eleven_v4', transcription: 'scribe_v3' }, keyURL: 'https://elevenlabs.io/app/settings/api-keys', keyRequired: true },
  { id: 'openAI', name: 'OpenAI (ChatGPT)', capabilities: ['voice', 'transcription', 'text'], baseURL: 'https://api.openai.com/v1', models: { voice: 'gpt-4o-mini-tts', transcription: 'whisper-1', text: 'gpt-6.2-sol' }, keyURL: 'https://platform.openai.com/api-keys', keyRequired: true },
  { id: 'anthropic', name: 'Anthropic (Claude)', capabilities: ['text'], baseURL: 'https://api.anthropic.com', models: { text: 'claude-opus-5-5' }, keyURL: 'https://platform.claude.com/settings/keys', keyRequired: true },
  { id: 'gemini', name: 'Google Gemini', capabilities: ['text'], baseURL: 'https://generativelanguage.googleapis.com/v1beta', models: { text: 'gemini-flash-latest' }, keyURL: 'https://aistudio.google.com/apikey', keyRequired: true },
  { id: 'googleTTS', name: 'Google Cloud Text-to-Speech', capabilities: ['voice'], baseURL: 'https://texttospeech.googleapis.com/v1', models: { voice: 'bn-IN-Wavenet-A' }, keyURL: 'https://console.cloud.google.com/apis/credentials', keyRequired: true },
  { id: 'groq', name: 'Groq', capabilities: ['transcription', 'text'], baseURL: 'https://api.groq.com/openai/v1', models: { transcription: 'whisper-large-v3', text: '' }, keyURL: 'https://console.groq.com/keys', keyRequired: true },
  { id: 'openAICompatible', name: 'Custom (OpenAI-compatible)', capabilities: ['voice', 'transcription', 'text'], baseURL: 'http://localhost:11434/v1', models: { voice: '', transcription: '', text: '' }, keyRequired: false }
]
export const provider = (id: ProviderID): ProviderInfo => PROVIDERS.find((p) => p.id === id)!

export interface AIState extends AISettings { hasKey: Record<ProviderID, boolean>; encryption: boolean }

export function modelFor(s: AIState, p: ProviderID, c: Capability): string {
  return s.configs[p]?.models?.[c] || provider(p).models[c] || ''
}

/** A provider is ready when it has a key (or, for the custom server, a saved base URL). */
export const isReady = (s: AIState, p: ProviderID): boolean =>
  provider(p).keyRequired ? !!s.hasKey[p] : !!s.configs[p]?.baseURL

export const readyProviders = (s: AIState, c: Capability): ProviderID[] =>
  PROVIDERS.filter((p) => p.capabilities.includes(c) && isReady(s, p.id)).map((p) => p.id)

const request = <T>(req: AIRequest) => window.api.aiRequest<T>(req)

// MARK: - Voices

export interface VoiceOption { id: string; name: string; languageCode: string }
/** `null` = the computer's built-in voices; 'myVoices' = voices cloned on the My Voices page. */
export type VoiceEngine = ProviderID | 'myVoices' | null

/** Splits long text at sentence ends (. ! ? । and line breaks), then spaces, so each piece fits a service's limit. */
export function splitForVoice(text: string, fits: (s: string) => boolean): string[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  if (fits(trimmed)) return [trimmed]
  const sentences: string[] = []
  let cur = ''
  for (const ch of trimmed) { cur += ch; if ('.!?।\n'.includes(ch)) { sentences.push(cur); cur = '' } }
  if (cur) sentences.push(cur)
  const out: string[] = []
  let chunk = ''
  const flush = () => { const c = chunk.trim(); if (c) out.push(c); chunk = '' }
  for (const s of sentences) {
    if (fits(chunk + s)) { chunk += s; continue }
    flush()
    if (fits(s)) { chunk = s; continue }
    for (const word of s.split(' ')) {
      const cand = chunk ? `${chunk} ${word}` : word
      if (fits(cand)) { chunk = cand; continue }
      flush()
      let w = [...word]
      while (w.length && !fits(w.join(''))) {
        let n = 1
        while (n < w.length && fits(w.slice(0, n + 1).join(''))) n++
        out.push(w.slice(0, n).join('')); w = w.slice(n)
      }
      chunk = w.join('')
    }
  }
  flush()
  return out
}

const LIMITS: Partial<Record<Exclude<VoiceEngine, null>, (s: string) => boolean>> = {
  myVoices: (s) => [...s].length <= 600, // local engines read best in short pieces
  elevenLabs: (s) => [...s].length <= 2500,
  googleTTS: (s) => new TextEncoder().encode(s).length <= 4500, // the API allows 5000 bytes; Bangla is 3 bytes a letter
  openAI: (s) => [...s].length <= 4000,
  openAICompatible: (s) => [...s].length <= 4000
}

export async function listVoices(_s: AIState, engine: VoiceEngine): Promise<VoiceOption[]> {
  if (!engine) return [...LOCAL_VOICES, ...(await window.api.systemVoices().catch(() => [])).filter((v) => /^(en|bn)/i.test(v.languageCode))]
  switch (engine) {
    case 'myVoices': {
      const { engineInfo } = await import('./clones')
      return (await window.api.voices()).map((v) => ({ id: v.id, name: `${v.name} · ${engineInfo(v.engine as never).name}`, languageCode: String(v.language ?? 'multi') }))
    }
    case 'elevenLabs': {
      const o = await request<{ voices?: { voice_id: string; name: string; category?: string }[] }>({ provider: engine, path: '/v1/voices', timeoutMs: 60_000 })
      return (o.voices ?? []).map((v) => ({ id: v.voice_id, name: v.category ? `${v.name} · ${v.category}` : v.name, languageCode: 'multi' }))
    }
    case 'googleTTS':
      return [
        { id: 'bn-IN-Wavenet-A', name: 'Bangla Female (Wavenet)', languageCode: 'bn-IN' },
        { id: 'bn-IN-Wavenet-B', name: 'Bangla Male (Wavenet)', languageCode: 'bn-IN' },
        { id: 'en-US-Neural2-F', name: 'English Female (Neural2)', languageCode: 'en-US' },
        { id: 'en-US-Neural2-D', name: 'English Male (Neural2)', languageCode: 'en-US' }
      ]
    case 'openAI': case 'openAICompatible':
      return ['marin', 'cedar', 'alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse']
        .map((v) => ({ id: v, name: v[0].toUpperCase() + v.slice(1), languageCode: 'multi' }))
    default: return []
  }
}

async function speakOnce(s: AIState, engine: VoiceEngine, text: string, voice: VoiceOption, rate: number, delivery: DeliveryStyle = 'natural'): Promise<string> {
  if (!engine) {
    const profile = localVoice(voice.id)
    if (profile) return (await speakLocal(text, profile.language, profile.speaker, delivery, rate)).path
    return (await window.api.systemSpeak(text, voice.id, rate)).path
  }
  switch (engine) {
    case 'myVoices': {
      const v = (await window.api.voices()).find((x) => x.id === voice.id)
      if (!v) throw new Error('That voice no longer exists.')
      if (v.engine === 'elevenLabs') {
        if (typeof v.remoteId !== 'string') throw new Error('This voice was not uploaded to ElevenLabs.')
        return speakOnce(s, 'elevenLabs', text, { id: v.remoteId, name: v.name, languageCode: 'multi' }, rate)
      }
      return (await window.api.localSpeak(v.id, text, /[\u0980-\u09FF]/.test(text) ? 'bn' : String(v.language ?? 'en'))).path
    }
    case 'elevenLabs': {
      const json: Record<string, unknown> = { text, model_id: modelFor(s, engine, 'voice') }
      if (rate !== 1) json.voice_settings = { speed: Math.min(Math.max(rate, 0.7), 1.2) }
      return (await request<{ path: string }>({ provider: engine, path: `/v1/text-to-speech/${encodeURIComponent(voice.id)}?output_format=mp3_44100_128`, headers: { Accept: 'audio/mpeg' }, json, response: { kind: 'file', ext: 'mp3' } })).path
    }
    case 'googleTTS': {
      const o = await request<{ audioContent?: string }>({ provider: engine, path: '/text:synthesize', json: {
        input: { text }, voice: { languageCode: voice.languageCode, name: voice.id }, audioConfig: { audioEncoding: 'LINEAR16', speakingRate: rate, sampleRateHertz: 24000 }
      } })
      if (!o.audioContent) throw new Error('Google Cloud TTS returned no audio.')
      const path = await window.api.generatedPath('wav')
      await window.api.writeBytes(path, Uint8Array.from(atob(o.audioContent), (c) => c.charCodeAt(0)))
      return path
    }
    case 'openAI': case 'openAICompatible': {
      const model = modelFor(s, engine, 'voice')
      if (!model) throw new Error(`Set a voice model for ${provider(engine).name} in Settings › AI Providers first.`)
      return (await request<{ path: string }>({ provider: engine, path: '/audio/speech', json: { model, input: text, voice: voice.id, response_format: 'wav', speed: rate }, response: { kind: 'file', ext: 'wav' } })).path
    }
    default: throw new Error(`${provider(engine as ProviderID).name} has no voices.`)
  }
}

/** A 16-bit PCM WAV file from an AudioBuffer. */
export function encodeWAV(buf: AudioBuffer): Uint8Array {
  const ch = buf.numberOfChannels, n = buf.length, rate = buf.sampleRate
  const out = new DataView(new ArrayBuffer(44 + n * ch * 2))
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)) }
  str(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true); out.setUint32(24, rate, true)
  out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * ch * 2, true)
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c))
  let o = 44
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, data[c][i])); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2 }
  return new Uint8Array(out.buffer)
}

/** Joins audio files back to back into one WAV in the Generated folder. */
async function joinAudio(paths: string[]): Promise<string> {
  const ctx = new OfflineAudioContext(1, 1, 44100)
  const { mediaURL } = await import('./media')
  const bufs = await Promise.all(paths.map(async (p) => ctx.decodeAudioData(await (await fetch(mediaURL(p))).arrayBuffer())))
  const rate = bufs[0].sampleRate, ch = Math.max(...bufs.map((b) => b.numberOfChannels))
  const total = bufs.reduce((a, b) => a + Math.ceil(b.duration * rate), 0)
  const out = new AudioBuffer({ length: total, numberOfChannels: ch, sampleRate: rate })
  let at = 0
  for (const b of bufs) {
    for (let c = 0; c < ch; c++) out.getChannelData(c).set(b.getChannelData(Math.min(c, b.numberOfChannels - 1)).subarray(0, Math.ceil(b.duration * rate)), at)
    at += Math.ceil(b.duration * rate)
  }
  const path = await window.api.generatedPath('wav')
  await window.api.writeBytes(path, encodeWAV(out))
  return path
}

/** Speaks `text` with the chosen engine and voice and returns the audio file's path. Long text is split and joined. */
export async function synthesize(s: AIState, engine: VoiceEngine, text: string, voice: VoiceOption, rate = 1, delivery: DeliveryStyle = 'natural'): Promise<string> {
  const fits = engine ? LIMITS[engine] : undefined
  const pieces = fits ? splitForVoice(text, fits) : [text.trim()]
  if (pieces.length <= 1) return speakOnce(s, engine, pieces[0] ?? text, voice, rate, delivery)
  const parts: string[] = []
  for (const p of pieces) parts.push(await speakOnce(s, engine, p, voice, rate, delivery))
  return joinAudio(parts)
}

// MARK: - Text models

export const ANTHROPIC_VERSION = '2026-10-21'
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'])

export interface ReferenceImage { mime: 'image/jpeg'; data: string }
export interface TextModel {
  name: string
  tokenSaver?: boolean
  complete(system: string, prompt: string, maxTokens: number, image?: ReferenceImage): Promise<string>
}

export class WritingBudgetError extends Error {
  constructor() { super('The draft reached the output limit. Try a shorter draft or turn off Token Saver.') }
}

/** Give Bangla more room than English. Caps are allowances, not estimates of billed usage. */
export function compactWritingBudget(words: number, bangla: boolean): number {
  return Math.ceil((bangla ? 5.8 : 1.65) * words) + (bangla ? 72 : 48)
}

export function textModel(s: AIState, p?: ProviderID | null): TextModel | null {
  const id = p ?? s.routing.text ?? readyProviders(s, 'text')[0]
  if (!id || !isReady(s, id)) return null
  const model = modelFor(s, id, 'text')
  const tokenSaver = s.tokenSaver === true
  const requestOptions = tokenSaver ? { timeoutMs: 180_000, retry: false as const } : { timeoutMs: 600_000 }
  switch (id) {
    case 'anthropic': return {
      name: `Claude (${model})`, tokenSaver,
      async complete(system, prompt, maxTokens, image) {
        const headers: Record<string, string> = { 'anthropic-version': ANTHROPIC_VERSION }
        const content = image ? [
          { type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data } },
          { type: 'text', text: prompt }
        ] : prompt
        const json: Record<string, unknown> = { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content }] }
        if (!tokenSaver && FALLBACK_MODELS.has(model)) { headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; json.fallbacks = 'default' }
        const o = await request<{ stop_reason?: string; stop_details?: { explanation?: string }; content?: { type: string; text?: string }[] }>({ provider: id, path: '/v1/messages', headers, json, ...requestOptions })
        if (tokenSaver && o.stop_reason === 'max_tokens') throw new WritingBudgetError()
        if (o.stop_reason === 'refusal') throw new Error(`Claude declined the request. ${o.stop_details?.explanation ?? ''}`)
        const text = (o.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
        if (!text) throw new Error('Claude returned an empty answer.')
        return text
      }
    }
    case 'gemini': return {
      name: `Gemini (${model})`, tokenSaver,
      async complete(system, prompt, maxTokens, image) {
        const o = await request<{ candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] }>({ provider: id, path: `/models/${encodeURIComponent(model)}:generateContent`, ...requestOptions, json: {
          systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: image ? [{ inlineData: { mimeType: image.mime, data: image.data } }, { text: prompt }] : [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens }
        } })
        const answer = o.candidates?.[0]
        if (tokenSaver && answer?.finishReason === 'MAX_TOKENS') throw new WritingBudgetError()
        const text = (answer?.content?.parts ?? []).filter((x) => !x.thought).map((x) => x.text ?? '').join('')
        if (!text) throw new Error('Gemini returned an empty answer.')
        return text
      }
    }
    case 'openAI': case 'groq': case 'openAICompatible': return {
      name: model, tokenSaver,
      async complete(system, prompt, maxTokens, image) {
        if (!model) throw new Error('Set a text model in Settings › AI Providers first.')
        const budget = id === 'openAICompatible' && tokenSaver ? { max_tokens: maxTokens } : { max_completion_tokens: maxTokens }
        const content = image ? [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } }
        ] : prompt
        const o = await request<{ choices?: { finish_reason?: string; message?: { content?: string } }[] }>({ provider: id, path: '/chat/completions', ...requestOptions, json: {
          model, ...budget, messages: [{ role: 'system', content: system }, { role: 'user', content }]
        } })
        const answer = o.choices?.[0]
        if (tokenSaver && answer?.finish_reason === 'length') throw new WritingBudgetError()
        const text = answer?.message?.content
        if (!text) throw new Error(`${model} returned an empty answer.`)
        return text
      }
    }
    default: return null
  }
}

/** Lists the model ids a key can use, so people pick instead of typing. */
export async function listModels(p: ProviderID): Promise<string[]> {
  switch (p) {
    case 'anthropic': return ((await request<{ data?: { id: string }[] }>({ provider: p, path: '/v1/models?limit=100', headers: { 'anthropic-version': ANTHROPIC_VERSION } })).data ?? []).map((m) => m.id)
    case 'gemini': return ((await request<{ models?: { name: string }[] }>({ provider: p, path: '/models?pageSize=200' })).models ?? []).map((m) => m.name.replace('models/', ''))
    case 'elevenLabs': return [...((await request<{ model_id: string }[]>({ provider: p, path: '/v1/models' })) ?? []).map((m) => m.model_id), 'scribe_v3', 'scribe_v2']
    case 'googleTTS': return ((await request<{ voices?: { name: string }[] }>({ provider: p, path: '/voices' })).voices ?? []).map((v) => v.name).filter((n) => /^(bn|en)/.test(n)).sort()
    default: return ((await request<{ data?: { id: string }[] }>({ provider: p, path: '/models' })).data ?? []).map((m) => m.id).sort()
  }
}

// MARK: - Ready-made prompts (same as the macOS app)

export const TONES = ['educational', 'energetic', 'storytelling', 'promotional', 'funny'] as const
export type Tone = (typeof TONES)[number]

export const aiWriter = {
  async script(m: TextModel, topic: string, bangla: boolean, seconds: number, platform: string, tone: Tone): Promise<string> {
    const lang = bangla ? 'Bangla (বাংলা), natural spoken Bangladeshi style' : 'English'
    const words = Math.max(Math.round((seconds * 140) / 60), 20)
    if (m.tokenSaver) return (await m.complete(
      'Return only original spoken narration. Separate scenes with blank lines. Use supplied facts and a specific opening.',
      `${lang} · ${tone} · ${platform} · about ${words} words\n${topic.trim()}`,
      Math.min(4000, compactWritingBudget(words, bangla))
    )).trim()
    return (await m.complete(
      'You write voice-over scripts for short videos. Output only the script text that will be spoken, with no headings, stage directions, emojis or markdown. Separate scenes with one blank line. Each scene is one or two short sentences that work as on-screen captions.',
      `Write a ${tone} ${platform} video script in ${lang} about: ${topic}\nTarget length: about ${seconds} seconds (~${words} words). Start with a strong hook in the first scene and end with a short call to action.`,
      4000)).trim()
  },

  /** Translates caption lines, one output line per input line; returns the input unchanged if the count differs. */
  async translate(m: TextModel, lines: string[], bangla: boolean): Promise<string[]> {
    const numbered = lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
    const out = await m.complete(
      'You translate video captions. Keep them short and natural for on-screen reading. Reply with exactly one numbered line per input line, in the same order, and nothing else.',
      `Translate into ${bangla ? 'Bangla (বাংলা)' : 'English'}:\n${numbered}`, 8000)
    const parsed = out.split('\n').map((l) => l.trim().replace(/^\d+\.\s*/, '')).filter(Boolean)
    return parsed.length === lines.length ? parsed : lines
  },

  titlesAndHashtags(m: TextModel, transcript: string, platform: string, bangla: boolean): Promise<string> {
    return m.complete('You are a social media editor. Be concise. Plain text only.',
      `For this ${platform} video, suggest 5 title options, a 2-sentence description, and 12 hashtags. Language: ${bangla ? 'Bangla with some English hashtags' : 'English'}.\n\nTranscript:\n${transcript.slice(0, 6000)}`, 2000)
  }
}
