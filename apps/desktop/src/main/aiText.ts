// Pure helpers for ai.ts (no Electron), so unit tests can import them.

export interface SystemVoice { id: string; name: string; languageCode: string }

// MARK: - Errors in plain words (same wording as the macOS app)

export function errorMessage(body: string): string {
  try {
    const o = JSON.parse(body)
    return o?.error?.message ?? (typeof o?.error === 'string' ? o.error : undefined) ?? o?.detail?.message ?? (typeof o?.detail === 'string' ? o.detail : undefined) ?? o?.message ?? body.slice(0, 300)
  } catch { return body.slice(0, 300) }
}

export function httpError(provider: string, code: number, body: string): string {
  const d = errorMessage(body)
  if (code === 401) return `${provider}: the API key was rejected. Check it in Settings › AI Providers. ${d}`
  if (code === 402) return `${provider}: payment required. Your plan or credit balance does not cover this request. ${d}`
  if (code === 403) return `${provider}: this key is not allowed to use that model or feature. ${d}`
  if (code === 404) return `${provider}: not found. The model name or base URL may be wrong. ${d}`
  if (code === 413) return `${provider}: the file or text is too large for this service. ${d}`
  if (code === 429) return `${provider}: rate limit or quota reached. Wait a moment or check your plan. ${d}`
  if (code >= 500) return `${provider} is having problems right now (HTTP ${code}). Try again shortly. ${d}`
  return `${provider} returned HTTP ${code}. ${d}`
}

/** `say -v '?'` lines look like: "Samantha            en_US    # Hello! My name is Samantha." */
export function parseSayVoices(out: string): SystemVoice[] {
  return out.split('\n').flatMap((line) => {
    const m = /^(.+?)\s+([a-z]{2,3}[_-][A-Za-z0-9]+)\s+#/.exec(line)
    return m ? [{ id: m[1].trim(), name: m[1].trim(), languageCode: m[2].replace('_', '-') }] : []
  })
}


/** macOS novelty voices (sound effects, not speech for videos). */
const NOVELTY = new Set(['Albert', 'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Wobble', 'Fred', 'Good News', 'Jester', 'Junior',
  'Kathy', 'Organ', 'Ralph', 'Superstar', 'Trinoids', 'Whisper', 'Zarvox'])
/** Natural-sounding voices that make a good default, best first. */
const PREFERRED = ['Samantha', 'Daniel', 'Karen', 'Moira', 'Rishi', 'Microsoft Zira Desktop', 'Microsoft David Desktop']

/** Drops novelty voices and puts the best defaults first. */
export function tidyVoices(voices: SystemVoice[]): SystemVoice[] {
  const rank = (v: SystemVoice) => { const i = PREFERRED.findIndex((p) => v.name === p || v.name.startsWith(p + ' ')); return i < 0 ? PREFERRED.length : i }
  return voices.filter((v) => !NOVELTY.has(v.name)).sort((a, b) => rank(a) - rank(b))
}
