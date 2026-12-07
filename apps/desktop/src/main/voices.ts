// My Voices in the main process: the list of cloned voices and their samples (kept in the app's data folder), and the
// free local cloning engines, run as a Python sidecar through uv (https://docs.astral.sh/uv/). uv downloads Python and
// the engine's packages into its own cache the first time; the app never installs anything without being asked.
import { app, BrowserWindow, ipcMain } from 'electron'
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { newGeneratedPath } from './ai'

const run = promisify(execFile)

export type LocalEngine = 'omnivoice' | 'chatterbox'
const ENGINES: LocalEngine[] = ['omnivoice', 'chatterbox']

/** Packages each engine needs (uv picks versions that work together). */
const PACKAGES: Record<LocalEngine, string[]> = {
  omnivoice: ['omnivoice', 'torch==2.8.0', 'torchaudio==2.8.0', 'soundfile'],
  chatterbox: ['chatterbox-tts', 'torchaudio']
}
const PYTHON: Record<LocalEngine, string> = { omnivoice: '3.11', chatterbox: '3.11' }

/** In tests the local engines are replaced by one that "speaks" by copying the reference clip. */
const fakeEngines = () => process.env.CHALCHITRA_FAKE_VOICES === '1'

// MARK: - Storage

export interface StoredVoice { id: string; name: string; engine: string; samples: string[]; [k: string]: unknown }

const voicesDir = () => join(app.getPath('userData'), 'voices')
const listPath = () => join(voicesDir(), 'voices.json')
const setupPath = () => join(voicesDir(), 'local-engines.json')
const safeId = (id: string) => { if (!/^[\w-]{1,64}$/.test(id)) throw new Error('Bad voice id'); return id }

async function readJSON<T>(path: string, fallback: T): Promise<T> {
  try { return JSON.parse(await fs.readFile(path, 'utf8')) as T } catch { return fallback }
}
const loadVoices = () => readJSON<StoredVoice[]>(listPath(), [])
async function saveVoices(list: StoredVoice[]) {
  await fs.mkdir(voicesDir(), { recursive: true })
  await fs.writeFile(listPath(), JSON.stringify(list, null, 2))
}

/** Saves a new voice, copying its samples into the voice's own folder. */
async function addVoice(v: StoredVoice, samplePaths: string[]): Promise<StoredVoice> {
  const dir = join(voicesDir(), safeId(v.id))
  await fs.mkdir(dir, { recursive: true })
  const samples: string[] = []
  for (const [i, src] of samplePaths.entries()) {
    const dest = join(dir, `sample-${i + 1}${extname(src).toLowerCase() || '.wav'}`)
    await fs.copyFile(src, dest)
    samples.push(dest)
  }
  const saved = { ...v, samples }
  await saveVoices([...(await loadVoices()).filter((x) => x.id !== v.id), saved])
  return saved
}

async function updateVoice(v: StoredVoice): Promise<void> {
  const list = await loadVoices()
  const old = list.find((x) => x.id === v.id)
  if (!old) throw new Error('That voice no longer exists.')
  await saveVoices(list.map((x) => (x.id === v.id ? { ...v, samples: old.samples } : x))) // sample paths stay ours
}

/** Deletes the voice and its samples from this computer. */
async function removeVoice(id: string): Promise<void> {
  await saveVoices((await loadVoices()).filter((x) => x.id !== safeId(id)))
  await fs.rm(join(voicesDir(), id), { recursive: true, force: true })
}

// MARK: - uv and the sidecar

/** uv on PATH or in its usual install folders. */
export async function findUv(): Promise<string | null> {
  const exe = process.platform === 'win32' ? 'uv.exe' : 'uv'
  const candidates = [process.env.CHALCHITRA_UV, exe, join(homedir(), '.local', 'bin', exe), join(homedir(), '.cargo', 'bin', exe),
    '/opt/homebrew/bin/uv', '/usr/local/bin/uv', process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'uv', exe)].filter(Boolean) as string[]
  for (const c of candidates) {
    if (c !== exe && !existsSync(c)) continue
    try { await run(c, ['--version'], { timeout: 10_000, windowsHide: true }); return c } catch { /* next */ }
  }
  return null
}

const script = () => app.isPackaged ? join(process.resourcesPath, 'sidecar', 'voice_server.py') : join(app.getAppPath(), 'sidecar', 'voice_server.py')
const uvArgs = (engine: LocalEngine, extra: string[] = []) =>
  ['run', '--no-project', '--python', PYTHON[engine], ...PACKAGES[engine].flatMap((p) => ['--with', p]), script(), '--engine', engine, ...extra]

const send = (channel: string, ...args: unknown[]) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, ...args) }

/** Reads a stream line by line. */
function lines(stream: NodeJS.ReadableStream, fn: (line: string) => void) {
  let buf = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk: string) => {
    buf += chunk
    let i: number
    while ((i = buf.search(/\r|\n/)) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) fn(l) }
  })
}

interface Sidecar { proc: ChildProcessWithoutNullStreams; ready: Promise<void>; pending: Map<string, { resolve: (p: string) => void; reject: (e: Error) => void }> }
const running = new Map<LocalEngine, Sidecar>()
let nextId = 1
let generating = 0

/** Starts (once) the engine's sidecar and waits for its model to load. */
async function sidecar(engine: LocalEngine): Promise<Sidecar> {
  const have = running.get(engine)
  if (have && have.proc.exitCode === null) return have
  const uv = await findUv()
  if (!uv) throw new Error('uv is not installed. Install it from https://docs.astral.sh/uv/ and try again.')
  const proc = spawn(uv, uvArgs(engine), { windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } })
  const pending = new Map<string, { resolve: (p: string) => void; reject: (e: Error) => void }>()
  let lastErr = ''
  const ready = new Promise<void>((resolve, reject) => {
    lines(proc.stdout, (l) => {
      let m: { ready?: boolean; id?: string; ok?: boolean; path?: string; error?: string }
      try { m = JSON.parse(l) } catch { return }
      if (m.ready) { resolve(); return }
      const p = m.id ? pending.get(m.id) : undefined
      if (!p) return
      pending.delete(m.id!)
      if (m.ok && m.path) p.resolve(m.path); else p.reject(new Error(m.error || 'The local voice engine failed.'))
    })
    lines(proc.stderr, (l) => { lastErr = l; send('voices:progress', engine, l) })
    proc.on('error', (e) => reject(e))
    proc.on('exit', (code) => {
      const e = new Error(`The ${engine} engine stopped (code ${code}). ${lastErr}`.trim())
      reject(e)
      for (const p of pending.values()) p.reject(e)
      pending.clear()
      if (running.get(engine)?.proc === proc) running.delete(engine)
    })
  })
  const s = { proc, ready, pending }
  running.set(engine, s)
  await ready
  return s
}

/** Downloads the engine's packages and model and checks it loads; remembers success. */
async function setupEngine(engine: LocalEngine): Promise<void> {
  if (!ENGINES.includes(engine)) throw new Error('Unknown engine')
  if (!fakeEngines()) {
    const uv = await findUv()
    if (!uv) throw new Error('uv is not installed. Install it from https://docs.astral.sh/uv/ and try again.')
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(uv, uvArgs(engine, ['--check']), { windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } })
      let last = ''
      lines(proc.stderr, (l) => { last = l; send('voices:progress', engine, l) })
      lines(proc.stdout, () => undefined)
      proc.on('error', reject)
      proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Setting up ${engine} failed. ${last}`.trim()))))
    })
  }
  const done = await readJSON<Record<string, boolean>>(setupPath(), {})
  await fs.mkdir(voicesDir(), { recursive: true })
  await fs.writeFile(setupPath(), JSON.stringify({ ...done, [engine]: true }))
}

async function localStatus() {
  const done = await readJSON<Record<string, boolean>>(setupPath(), {})
  return { uv: fakeEngines() || !!(await findUv()), ready: Object.fromEntries(ENGINES.map((e) => [e, !!done[e]])) as Record<LocalEngine, boolean> }
}

/** Speaks `text` in a local cloned voice; returns the new WAV in the Generated folder. */
async function localSpeak(voiceId: string, text: string, language: string): Promise<{ path: string }> {
  const v = (await loadVoices()).find((x) => x.id === safeId(voiceId))
  if (!v) throw new Error('That voice no longer exists.')
  const engine = v.engine as LocalEngine
  if (!ENGINES.includes(engine)) throw new Error(`${v.engine} is not a local engine.`)
  const ref = v.samples[0]
  const out = await newGeneratedPath('wav')
  if (fakeEngines()) { await fs.copyFile(ref, out); return { path: out } }
  const s = await sidecar(engine)
  const id = String(nextId++)
  const path = await new Promise<string>((resolve, reject) => {
    s.pending.set(id, { resolve, reject })
    s.proc.stdin.write(JSON.stringify({ id, text, ref_audio: ref, ref_text: typeof v.refText === 'string' ? v.refText : '', language, out }) + '\n')
  })
  return { path }
}

export function stopVoiceEngines(): void {
  for (const s of running.values()) s.proc.kill()
  running.clear()
}

export function registerVoices(): void {
  ipcMain.handle('voices:list', () => loadVoices())
  ipcMain.handle('voices:add', (_e, v: StoredVoice, samples: string[]) => addVoice(v, samples))
  ipcMain.handle('voices:update', (_e, v: StoredVoice) => updateVoice(v))
  ipcMain.handle('voices:remove', (_e, id: string) => removeVoice(id))
  ipcMain.handle('voices:localStatus', () => localStatus())
  ipcMain.handle('voices:localSetup', (_e, engine: LocalEngine) => setupEngine(engine))
  ipcMain.handle('voices:localSpeak', async (_e, id: string, text: string, language: string) => {
    generating++
    try { return await localSpeak(id, text, language) }
    finally { generating-- }
  })
  ipcMain.handle('voices:unload', () => {
    if (generating) throw new Error('Wait for the current voice generation to finish and try again.')
    stopVoiceEngines()
  })
  app.on('will-quit', stopVoiceEngines)
}
