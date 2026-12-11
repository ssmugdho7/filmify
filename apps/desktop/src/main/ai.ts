// AI providers and voices, run in the main process so API keys never reach the window.
// - Keys are encrypted with the OS (Keychain on macOS, DPAPI on Windows) through Electron's safeStorage.
// - The window asks for a request to a provider; a key is added only when the URL starts with that provider's base URL.
// - Free voices: macOS `say`, Windows SAPI (System.Speech) through PowerShell.
import { app, ipcMain, net, safeStorage } from 'electron'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { httpError, parseSayVoices, tidyVoices, type SystemVoice } from './aiText'

const run = promisify(execFile)

export type ProviderID = 'elevenLabs' | 'openAI' | 'anthropic' | 'gemini' | 'googleTTS' | 'groq' | 'openAICompatible'
const PROVIDERS: ProviderID[] = ['elevenLabs', 'openAI', 'anthropic', 'gemini', 'googleTTS', 'groq', 'openAICompatible']

export const DEFAULT_BASE: Record<ProviderID, string> = {
  elevenLabs: 'https://api.elevenlabs.io',
  openAI: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  googleTTS: 'https://texttospeech.googleapis.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openAICompatible: 'http://localhost:11434/v1'
}

const NAMES: Record<ProviderID, string> = {
  elevenLabs: 'ElevenLabs', openAI: 'OpenAI', anthropic: 'Claude', gemini: 'Gemini', googleTTS: 'Google Cloud TTS', groq: 'Groq',
  openAICompatible: 'Custom server'
}

/** Where voice-overs and other generated audio go (kept so projects reopen): Movies/Videos › Filmify › Generated. */
export const generatedDir = () => join(app.getPath('videos'), 'Filmify', 'Generated')
export async function newGeneratedPath(ext: string, prefix = 'Voice'): Promise<string> {
  await fs.mkdir(generatedDir(), { recursive: true })
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
  return join(generatedDir(), `${prefix} ${stamp} ${randomUUID().slice(0, 4)}.${ext}`)
}

// MARK: - Settings (base URLs, model names, which provider does what) and keys

export interface AISettings {
  configs: Partial<Record<ProviderID, { baseURL: string; models: Record<string, string> }>>
  routing: Record<string, ProviderID | null>
  tokenSaver?: boolean
}
const settingsPath = () => join(app.getPath('userData'), 'ai-settings.json')
const keysPath = () => join(app.getPath('userData'), 'ai-keys.json')

async function readJSON<T>(path: string, fallback: T): Promise<T> {
  try { return JSON.parse(await fs.readFile(path, 'utf8')) as T } catch { return fallback }
}
const loadSettings = () => readJSON<AISettings>(settingsPath(), { configs: {}, routing: {} })
const loadKeys = () => readJSON<Partial<Record<ProviderID, string>>>(keysPath(), {})
let settingsWrites: Promise<void> = Promise.resolve()

function saveSettings(update: Partial<AISettings>): Promise<void> {
  const write = settingsWrites.catch(() => undefined).then(async () => {
    const previous = await loadSettings()
    const next: AISettings = {
      configs: update.configs ?? previous.configs,
      routing: update.routing ?? previous.routing,
      tokenSaver: update.tokenSaver ?? previous.tokenSaver ?? false
    }
    const path = settingsPath(), temp = path + '.tmp'
    await fs.writeFile(temp, JSON.stringify(next, null, 2), { mode: 0o600 })
    await fs.rename(temp, path)
  })
  settingsWrites = write
  return write
}

async function getKey(p: ProviderID): Promise<string | null> {
  const enc = (await loadKeys())[p]
  if (!enc) return null
  try { return safeStorage.decryptString(Buffer.from(enc, 'base64')) } catch { return null }
}

async function baseURL(p: ProviderID): Promise<string> {
  return ((await loadSettings()).configs[p]?.baseURL || DEFAULT_BASE[p]).replace(/\/+$/, '')
}

function authHeaders(p: ProviderID, key: string): Record<string, string> {
  switch (p) {
    case 'elevenLabs': return { 'xi-api-key': key }
    case 'anthropic': return { 'x-api-key': key }
    case 'gemini': case 'googleTTS': return { 'x-goog-api-key': key }
    default: return { Authorization: `Bearer ${key}` }
  }
}

const retryable = (code: number) => [408, 409, 425, 429].includes(code) || code >= 500
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// MARK: - Requests

export interface AIRequest {
  provider: ProviderID
  /** Path after the provider's base URL, e.g. "/v1/messages". */
  path: string
  method?: 'GET' | 'POST' | 'DELETE'
  headers?: Record<string, string>
  json?: unknown
  /** multipart/form-data: text fields and files read from disk by path. */
  form?: { fields: [string, string][]; files: { field: string; path: string; name?: string }[] }
  /** 'json' (default) parses the reply; 'file' saves it to the Generated folder with this extension. */
  response?: { kind: 'json' } | { kind: 'file'; ext: string }
  timeoutMs?: number
  /** A compact writing request may opt out of retries to avoid resending work after a timeout. */
  retry?: false
}

export async function aiRequest(req: AIRequest): Promise<unknown> {
  if (!PROVIDERS.includes(req.provider)) throw new Error('Unknown provider')
  const base = await baseURL(req.provider)
  const url = base + (req.path.startsWith('/') ? req.path : `/${req.path}`)
  if (!url.startsWith(base + '/') && url !== base) throw new Error('Bad path')
  const key = await getKey(req.provider)
  if (!key && req.provider !== 'openAICompatible') throw new Error(`Set up ${NAMES[req.provider]} in Settings › AI Providers first.`)
  const headers: Record<string, string> = { ...(req.headers ?? {}), ...(key ? authHeaders(req.provider, key) : {}) }
  let body: BodyInit | undefined
  if (req.form) {
    const form = new FormData()
    for (const [k, v] of req.form.fields) form.append(k, v)
    for (const f of req.form.files) form.append(f.field, new Blob([await fs.readFile(f.path)]), f.name ?? f.path.split(/[\\/]/).pop())
    body = form
  } else if (req.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(req.json)
  }
  const name = NAMES[req.provider]
  const attempts = req.retry === false ? 1 : 4
  let delay = 1000
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), req.timeoutMs ?? 300_000)
    let res: Response
    try {
      res = await net.fetch(url, { method: req.method ?? (body ? 'POST' : 'GET'), headers, body, signal: ctrl.signal })
    } catch (e) {
      clearTimeout(timer)
      if (attempt < attempts) { await sleep(delay); delay *= 2; continue }
      throw new Error(`Could not reach ${name}: ${(e as Error).message}`)
    }
    clearTimeout(timer)
    if (res.ok) {
      if (req.response?.kind === 'file') {
        const data = Buffer.from(await res.arrayBuffer())
        if (!data.length) throw new Error(`${name} returned an empty file.`)
        const path = await newGeneratedPath(req.response.ext)
        await fs.writeFile(path, data)
        return { path }
      }
      const text = await res.text()
      try { return text ? JSON.parse(text) : {} } catch { throw new Error(`${name} returned a response Filmify could not read.`) }
    }
    const text = await res.text().catch(() => '')
    if (attempt < attempts && retryable(res.status)) {
      const after = Number(res.headers.get('retry-after'))
      await sleep(Math.min(Number.isFinite(after) && after > 0 ? after * 1000 : delay, 30_000)); delay *= 2
      continue
    }
    throw new Error(httpError(name, res.status, text))
  }
}

// MARK: - Free system voices

export type { SystemVoice }

const PS_LIST = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;
[Console]::OutputEncoding = [Text.Encoding]::UTF8;
$s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture.Name }`

async function powershell(script: string, env: Record<string, string> = {}): Promise<string> {
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { env: { ...process.env, ...env }, windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 300_000 })
  return stdout
}

export async function systemVoices(): Promise<SystemVoice[]> { return tidyVoices(await rawSystemVoices()) }
async function rawSystemVoices(): Promise<SystemVoice[]> {
  if (process.platform === 'darwin') return parseSayVoices((await run('say', ['-v', '?'])).stdout)
  if (process.platform === 'win32') {
    return (await powershell(PS_LIST)).split(/\r?\n/).flatMap((l) => {
      const [name, culture] = l.trim().split('|')
      return name ? [{ id: name, name, languageCode: culture || 'en-US' }] : []
    })
  }
  return []
}

/**
 * Speaks `text` into a WAV file with a built-in voice. `rate` 1 = normal speed. The text goes through a file (and, on
 * Windows, environment variables for the paths) so nothing in it can be read as a command.
 */
export async function systemSpeak(text: string, voice: string, rate: number): Promise<{ path: string }> {
  const out = await newGeneratedPath('wav')
  const textFile = join(app.getPath('temp'), `chalchitra-say-${randomUUID()}.txt`)
  await fs.writeFile(textFile, text, 'utf8')
  try {
    if (process.platform === 'darwin') {
      await run('say', ['-v', voice, '-r', String(Math.round(185 * rate)), '-o', out, '--data-format=LEI16@22050', '-f', textFile], { timeout: 300_000 })
    } else if (process.platform === 'win32') {
      const sapiRate = Math.max(-10, Math.min(10, Math.round((rate - 1) * 10)))
      await powershell(`Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer;
$s.SelectVoice($env:CH_VOICE); $s.Rate = [int]$env:CH_RATE; $s.SetOutputToWaveFile($env:CH_OUT);
$s.Speak([IO.File]::ReadAllText($env:CH_TEXT, [Text.Encoding]::UTF8)); $s.Dispose()`,
      { CH_VOICE: voice, CH_RATE: String(sapiRate), CH_OUT: out, CH_TEXT: textFile })
    } else throw new Error('Built-in voices are available on macOS and Windows.')
    const size = (await fs.stat(out).catch(() => null))?.size ?? 0
    if (size <= 44) throw new Error(`The voice "${voice}" produced no audio. It may not be installed, or it cannot read this language.`)
    return { path: out }
  } finally { await fs.rm(textFile, { force: true }) }
}

// MARK: - IPC

export function registerAI(): void {
  ipcMain.handle('ai:settings', async () => {
    const s = await loadSettings(), keys = await loadKeys()
    return { ...s, hasKey: Object.fromEntries(PROVIDERS.map((p) => [p, !!keys[p]])), encryption: safeStorage.isEncryptionAvailable() }
  })
  ipcMain.handle('ai:saveSettings', (_e, update: Partial<AISettings>) => saveSettings(update))
  ipcMain.handle('ai:setKey', async (_e, p: ProviderID, key: string) => {
    if (!PROVIDERS.includes(p)) throw new Error('Unknown provider')
    const keys = await loadKeys()
    const clean = key.trim()
    if (!clean) delete keys[p]
    else {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('This computer cannot store keys securely, so the key was not saved.')
      keys[p] = safeStorage.encryptString(clean).toString('base64')
    }
    await fs.writeFile(keysPath(), JSON.stringify(keys), { mode: 0o600 })
  })
  ipcMain.handle('ai:request', (_e, req: AIRequest) => aiRequest(req))
  ipcMain.handle('voice:systemList', () => systemVoices())
  ipcMain.handle('voice:systemSpeak', (_e, text: string, voice: string, rate: number) => systemSpeak(text, voice, rate))
  ipcMain.handle('media:generatedPath', (_e, ext: string, kind?: string) =>
    newGeneratedPath(ext.replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'bin', kind === 'cartoon' ? 'Cartoon' : 'Voice'))
}
