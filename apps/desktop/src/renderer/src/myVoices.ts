// My Voices actions in the window: make a voice (ElevenLabs upload or a local reference clip), delete it, speak with
// it, and check how clearly it speaks Bangla or English with the on-device Whisper.
import { encodeWAV, synthesize, type AIState } from '@engine/ai'
import { checkSamples, clarity, elevenLabsAddForm, elevenLabsDeletePath, engineInfo, TEST_SENTENCES, type CloneEngine, type Consent, type MyVoice } from '@engine/clones'
import { mediaURL, probeMedia } from '@engine/media'
import { uuid } from '@engine/model'
import { transcribe } from '@engine/transcribe'

export const listMyVoices = async (): Promise<MyVoice[]> => (await window.api.voices()) as unknown as MyVoice[]

export async function sampleSeconds(paths: string[]): Promise<number[]> {
  return Promise.all(paths.map(async (p) => (await probeMedia(p))?.duration ?? 0))
}

async function decode(path: string, rate: number): Promise<AudioBuffer> {
  const data = await (await fetch(mediaURL(path))).arrayBuffer()
  const decoded = await new OfflineAudioContext(1, 1, rate).decodeAudioData(data)
  // Mix down to mono at `rate`.
  const ctx = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate)
  const src = ctx.createBufferSource()
  src.buffer = decoded
  src.connect(ctx.destination)
  src.start()
  return ctx.startRendering()
}

/** A mono 24 kHz WAV of at most `seconds`, starting where the speech starts: the reference clip local engines read. */
export async function referenceClip(path: string, seconds: number): Promise<string> {
  const buf = await decode(path, 24000)
  const x = buf.getChannelData(0)
  let peak = 0
  for (const v of x) peak = Math.max(peak, Math.abs(v))
  let start = 0
  while (start < x.length && Math.abs(x[start]) < peak * 0.05) start++
  start = Math.max(0, start - 2400) // keep 0.1 s before the first word
  const n = Math.min(x.length - start, Math.round(seconds * 24000))
  const out = new AudioBuffer({ length: Math.max(n, 1), numberOfChannels: 1, sampleRate: 24000 })
  out.getChannelData(0).set(x.subarray(start, start + n))
  const dest = await window.api.generatedPath('wav')
  await window.api.writeBytes(dest, encodeWAV(out))
  return dest
}

export interface NewVoice { name: string; engine: CloneEngine; language: string; consent: Consent; samples: string[]; refText?: string }

/** Clones a voice. Nothing is uploaded or saved unless the samples pass the engine's checks. */
export async function createVoice(n: NewVoice): Promise<MyVoice> {
  const check = checkSamples(n.engine, await sampleSeconds(n.samples))
  if (!check.ok) throw new Error(check.problem === 'tooShort' ? 'The samples are too short.' : check.problem === 'tooMany' ? 'Too many sample files.' : 'The samples are too long.')
  const info = engineInfo(n.engine)
  const base: MyVoice = { id: uuid(), name: n.name.trim(), engine: n.engine, samples: [], language: n.language, createdAt: new Date().toISOString(), consent: n.consent, refText: n.refText?.trim() || undefined }
  if (n.engine === 'elevenLabs') {
    const req = elevenLabsAddForm(base, n.samples)
    const o = await window.api.aiRequest<{ voice_id?: string }>({ provider: 'elevenLabs', path: req.path, form: req.form, timeoutMs: 300_000 })
    if (!o.voice_id) throw new Error('ElevenLabs did not return a voice.')
    base.remoteId = o.voice_id
    return (await window.api.addVoice(base as never, n.samples)) as unknown as MyVoice
  }
  const ref = await referenceClip(n.samples[0], info.refSeconds ?? 10)
  return (await window.api.addVoice(base as never, [ref])) as unknown as MyVoice
}

/** Deletes the voice here, and from ElevenLabs when it was uploaded there. */
export async function deleteVoice(v: MyVoice): Promise<void> {
  if (v.engine === 'elevenLabs' && v.remoteId) {
    try { await window.api.aiRequest({ provider: 'elevenLabs', path: elevenLabsDeletePath(v.remoteId), method: 'DELETE' }) } catch (e) {
      // Already gone there is fine; anything else stops so the voice is not left behind in the account.
      if (!/404|not.?found/i.test(String((e as Error).message))) throw e
    }
  }
  await window.api.removeVoice(v.id)
}

export const speakWith = (ai: AIState, v: MyVoice, text: string) => synthesize(ai, 'myVoices', text, { id: v.id, name: v.name, languageCode: v.language })

/**
 * Speaks the test sentence in `language` with the voice, has Whisper write down what it hears, and scores how close
 * that is (1 = word for word). The score is saved with the voice.
 */
export async function checkClarity(ai: AIState, v: MyVoice, language: 'bn' | 'en', onStatus?: (s: string) => void): Promise<{ score: number; heard: string; path: string }> {
  onStatus?.('speak')
  const path = await speakWith(ai, v, TEST_SENTENCES[language])
  onStatus?.('listen')
  const audio = (await decode(path, 16000)).getChannelData(0)
  // Whisper small mishears Bangla badly (and can loop on one syllable), so Bangla is checked with large-v3-turbo,
  // the same model Auto Captions uses for its best quality.
  const words = await transcribe(audio, language === 'bn' ? 'bengali' : 'english', language === 'bn' ? 'best' : 'fast', () => undefined)
  const heard = words.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim()
  const score = clarity(TEST_SENTENCES[language], heard)
  await window.api.updateVoice({ ...v, clarity: { score, language, at: new Date().toISOString() } } as never)
  return { score, heard, path }
}
