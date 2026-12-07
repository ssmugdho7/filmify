// My Voices: cloned voices, what each cloning engine allows, the consent record, sample checks and a Whisper-based
// clarity score. Pure logic (no window or network), so it is unit-tested; the screens and the main process use it.

/** Where a cloned voice lives: ElevenLabs (cloud, your key) or a free engine running on this computer. */
export type CloneEngine = 'elevenLabs' | 'omnivoice' | 'chatterbox'
export type LicenseBadge = 'commercial' | 'personal' | 'plan'

export interface EngineInfo {
  id: CloneEngine
  name: string
  local: boolean
  /** commercial: free for any use; personal: personal use only; plan: what your ElevenLabs plan allows. */
  license: LicenseBadge
  licenseName: string
  bangla: boolean
  /** Shortest total sample length accepted, the length that gives good results, and the most files used. */
  minSeconds: number
  goodSeconds: number
  maxFiles: number
  /** Reference clip length a local engine uses (longer samples are cut to this). */
  refSeconds?: number
  /** Language codes the engine speaks ("*" = many, including Bangla). */
  languages: string[]
  url: string
}

export const ENGINES: EngineInfo[] = [
  { id: 'elevenLabs', name: 'ElevenLabs', local: false, license: 'plan', licenseName: 'ElevenLabs terms', bangla: true, minSeconds: 10, goodSeconds: 60, maxFiles: 25, languages: ['*'], url: 'https://elevenlabs.io/terms-of-use' },
  { id: 'omnivoice', name: 'OmniVoice', local: true, license: 'personal', licenseName: 'Model CC BY-NC (code Apache-2.0)', bangla: true, minSeconds: 3, goodSeconds: 8, maxFiles: 1, refSeconds: 10, languages: ['*'], url: 'https://github.com/k2-fsa/OmniVoice' },
  { id: 'chatterbox', name: 'Chatterbox', local: true, license: 'commercial', licenseName: 'MIT', bangla: false, minSeconds: 5, goodSeconds: 10, maxFiles: 1, refSeconds: 10,
    languages: ['ar', 'da', 'de', 'el', 'en', 'es', 'fi', 'fr', 'he', 'hi', 'it', 'ja', 'ko', 'ms', 'nl', 'no', 'pl', 'pt', 'ru', 'sv', 'sw', 'tr', 'zh'], url: 'https://github.com/resemble-ai/chatterbox' }
]
export const engineInfo = (id: CloneEngine): EngineInfo => ENGINES.find((e) => e.id === id)!

/** Can this engine speak this language (ISO code like "bn" or "en")? */
export const speaks = (e: CloneEngine, lang: string) => { const l = engineInfo(e).languages; return l.includes('*') || l.includes(lang.slice(0, 2).toLowerCase()) }

/** The consent statement people tick before a voice is cloned; its version is stored with the voice. */
export const CONSENT_VERSION = 1
export interface Consent { version: number; at: string; speaker: 'me' | 'permission' }

export interface MyVoice {
  id: string
  name: string
  engine: CloneEngine
  /** ElevenLabs' voice_id once uploaded. */
  remoteId?: string
  /** Copies of the samples, kept in the app's data folder (local engines read the first as their reference). */
  samples: string[]
  /** What the reference clip says (helps OmniVoice; optional). */
  refText?: string
  language: string
  createdAt: string
  consent: Consent
  /** Last clarity check: 0–1 and the language it was checked in. */
  clarity?: { score: number; language: string; at: string }
}

export type SampleProblem = 'none' | 'tooShort' | 'tooMany' | 'tooLong'
export interface SampleCheck { ok: boolean; total: number; problem: SampleProblem; /** Below the length that gives good results. */ short: boolean }

/** Checks the samples' lengths (seconds) against what the engine needs. */
export function checkSamples(e: CloneEngine, seconds: number[]): SampleCheck {
  const info = engineInfo(e)
  const total = seconds.reduce((a, b) => a + b, 0)
  if (seconds.length > info.maxFiles && info.maxFiles > 1) return { ok: false, total, problem: 'tooMany', short: false }
  // Local engines use one reference clip: the first sample, cut to refSeconds.
  const used = info.maxFiles === 1 ? Math.min(seconds[0] ?? 0, info.refSeconds ?? Infinity) : total
  if (used < info.minSeconds) return { ok: false, total, problem: 'tooShort', short: true }
  if (info.id === 'elevenLabs' && total > 30 * 60) return { ok: false, total, problem: 'tooLong', short: false }
  return { ok: true, total, problem: 'none', short: used < info.goodSeconds }
}

/** True only when the consent box is ticked and a name is given; nothing is uploaded or cloned without it. */
export const canClone = (name: string, consented: boolean, check: SampleCheck) => consented && !!name.trim() && check.ok

export function newConsent(speaker: Consent['speaker'], now = new Date()): Consent {
  return { version: CONSENT_VERSION, at: now.toISOString(), speaker }
}

// MARK: - ElevenLabs requests (shapes only; the main process adds the key)

export function elevenLabsAddForm(v: Pick<MyVoice, 'name' | 'language' | 'consent'>, samples: string[]) {
  return {
    path: '/v1/voices/add',
    form: {
      fields: [
        ['name', v.name.trim()],
        ['description', `Cloned in Chalchitra Studio with the speaker's consent (${v.consent.speaker === 'me' ? 'own voice' : 'written permission'}, ${v.consent.at.slice(0, 10)}).`],
        ['remove_background_noise', 'true'],
        ['labels', JSON.stringify({ language: v.language, app: 'chalchitra' })]
      ] as [string, string][],
      files: samples.slice(0, engineInfo('elevenLabs').maxFiles).map((path) => ({ field: 'files', path }))
    }
  }
}
export const elevenLabsDeletePath = (remoteId: string) => `/v1/voices/${encodeURIComponent(remoteId)}`

// MARK: - Clarity check: speak a known sentence, transcribe it with Whisper, compare

export const TEST_SENTENCES: Record<string, string> = {
  bn: 'আজ আমরা খুব সহজে একটি সুন্দর ভিডিও বানানো শিখব।',
  en: 'Today we will learn how to make a beautiful video in a few easy steps.'
}

/** Letters only, lowercased and composed, so punctuation and spacing differences do not count as mistakes. */
export function normalizeForCompare(s: string): string[] {
  return [...s.normalize('NFC').toLowerCase().replace(/[\s\p{P}\p{S}।]+/gu, '')]
}

/** Edit distance between two letter lists. */
export function editDistance(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/** 1 = Whisper heard exactly the sentence; 0 = nothing alike (1 − character error rate, floored at 0). */
export function clarity(expected: string, heard: string): number {
  const a = normalizeForCompare(expected), b = normalizeForCompare(heard)
  if (!a.length) return 0
  return Math.max(0, 1 - editDistance(a, b) / a.length)
}

export type ClarityVerdict = 'good' | 'ok' | 'poor'
export const verdict = (score: number): ClarityVerdict => (score >= 0.85 ? 'good' : score >= 0.65 ? 'ok' : 'poor')
