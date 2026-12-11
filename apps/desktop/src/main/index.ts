import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from 'electron'
import { createReadStream, createWriteStream, existsSync, promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { extname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { registerAI } from './ai'
import { registerVideoSkills } from './videoSkills'
import { registerAssetLibrary } from './assetLibrary'
import { SPEECH_GRAPH_PATHS } from '../speechModels'
import { registerBrand } from './brand'
import { registerRecorder } from './record'
import { registerReleaseUpdates } from './releaseUpdates'
import { registerVoices } from './voices'

// Tests run with their own data folder so they never touch (or depend on) a real user's voices and settings.
const legacyData = join(app.getPath('appData'), 'Chalchitra Studio')
const legacyDevelopmentData = join(app.getPath('appData'), 'chalchitra-studio')
const previousData = app.isPackaged ? legacyData : legacyDevelopmentData
if (process.env.CHALCHITRA_USER_DATA) app.setPath('userData', process.env.CHALCHITRA_USER_DATA)
else if (!existsSync(app.getPath('userData')) && existsSync(previousData)) app.setPath('userData', previousData)

protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true } }
])

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.json': 'application/json'
}

/** shared/ (templates, fonts, sounds): next to the app when packaged, the repo's folder in development. */
const sharedDir = app.isPackaged ? join(process.resourcesPath, 'shared') : resolve(__dirname, '../../../../shared')

/** AI models (speech recognition) downloaded on first use. */
const modelsDir = () => join(app.getPath('userData'), 'models')
let modelDownloads = 0
let clearingModels = false

/**
 * media://hf/<org>/<model>/resolve/<rev>/<file>: a model file from Hugging Face, downloaded once into the app's data
 * folder and served from disk after that. Only public model repos of known organisations are allowed.
 */
async function serveModelFile(rel: string, request: Request): Promise<Response> {
  if (rel.includes('..') || (!SPEECH_GRAPH_PATHS.has(rel) && !/^(onnx-community|Xenova)\/[\w.-]+\/resolve\/[\w.-]+\/[\w./-]+$/.test(rel))) return new Response('forbidden', { status: 403 })
  const local = join(modelsDir(), 'hf', ...rel.split('/'))
  if (existsSync(local)) return serveFile(local, request)
  if (clearingModels) return new Response('Model storage is being cleared', { status: 503 })
  const range = request.headers.get('range')
  if (range) return net.fetch(`https://huggingface.co/${rel}`, { headers: { Range: range } })
  modelDownloads++
  let caching = false
  try {
    const res = await net.fetch(`https://huggingface.co/${rel}`, { signal: request.signal })
    if (!res.ok || !res.body) return new Response(null, { status: res.status })
    await fs.mkdir(join(local, '..'), { recursive: true })
    const part = `${local}.${process.pid}-${Math.random().toString(36).slice(2)}.part`
    const [toApp, toDisk] = res.body.tee()
    caching = true
    void pipeline(Readable.fromWeb(toDisk as never), createWriteStream(part))
      .then(() => fs.rename(part, local))
      .catch(() => fs.rm(part, { force: true }).catch(() => undefined))
      .finally(() => { modelDownloads-- })
    const headers = new Headers({ 'Content-Type': res.headers.get('content-type') ?? 'application/octet-stream' })
    const len = res.headers.get('content-length')
    if (len) headers.set('Content-Length', len)
    return new Response(toApp, { headers })
  } finally {
    if (!caching) modelDownloads--
  }
}

async function folderSize(dir: string): Promise<number> {
  let total = 0
  for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name)
    total += e.isDirectory() ? await folderSize(p) : (await fs.stat(p)).size
  }
  return total
}

/** Export test mode: the e2e tests pass a jobs file; the window stays hidden and quits when done. */
const testJobs = process.env.CHALCHITRA_EXPORT_JOBS

async function serveFile(path: string, request: Request): Promise<Response> {
  let size: number
  try { size = (await fs.stat(path)).size } catch { return new Response('not found', { status: 404 }) }
  const type = MIME[extname(path).toLowerCase()] ?? 'application/octet-stream'
  const range = request.headers.get('range')?.match(/bytes=(\d*)-(\d*)/)
  if (range) {
    let start = range[1] ? Number(range[1]) : 0
    let end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (!range[1] && range[2]) { start = Math.max(size - Number(range[2]), 0); end = size - 1 }
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream
    return new Response(body, { status: 206, headers: {
      'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes'
    } })
  }
  const body = Readable.toWeb(createReadStream(path)) as ReadableStream
  return new Response(body, { headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } })
}

function registerMediaProtocol(): void {
  // media://local/<encoded absolute path>   any file the user picked
  // media://shared/<path inside shared/>     bundled fonts, sounds, templates
  protocol.handle('media', (request) => {
    const url = new URL(request.url)
    const rest = decodeURIComponent(url.pathname.replace(/^\//, ''))
    if (url.hostname === 'shared') {
      const path = resolve(sharedDir, rest)
      if (!path.startsWith(sharedDir)) return new Response('forbidden', { status: 403 })
      return serveFile(path, request)
    }
    if (url.hostname === 'local') return serveFile(rest, request)
    if (url.hostname === 'hf') return serveModelFile(rest, request)
    return net.fetch('about:blank')
  })
}

// MARK: - Export writes: the renderer streams positioned chunks; main writes them to disk.

const openFiles = new Map<number, { handle: fs.FileHandle; path: string; temporary?: string }>()
let nextHandle = 1

function registerIPC(): void {
  registerAI()
  registerAssetLibrary(sharedDir)
  registerVideoSkills()
  registerBrand()
  registerRecorder()
  registerReleaseUpdates(!app.isPackaged || !!testJobs)
  registerVoices()
  ipcMain.handle('app:info', () => ({
    platform: process.platform, version: app.getVersion(), sharedURL: 'media://shared', sharedPath: sharedDir, testJobs: testJobs ? true : false,
    downloads: app.getPath('downloads'), locale: app.getLocale()
  }))

  ipcMain.handle('dialog:openMedia', async (e, kind?: 'audio') => {
    const audio = kind === 'audio'
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender)!, {
      properties: audio ? ['openFile'] : ['openFile', 'multiSelections'],
      filters: audio ? [{ name: 'Audio', extensions: ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac', 'webm', 'aiff'] }]
        : [{ name: 'Media', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'mp3', 'm4a', 'wav', 'aac', 'ogg', 'flac', 'png', 'apng', 'jpg', 'jpeg', 'webp', 'gif'] }]
    })
    return r.canceled ? [] : r.filePaths
  })

  ipcMain.handle('dialog:projectChanges', async (e, lang: 'en' | 'bn') => {
    const bn = lang === 'bn'
    const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender)!, {
      type: 'warning',
      message: bn ? 'প্রজেক্টের পরিবর্তনগুলো সেভ করবেন?' : 'Save changes to this project?',
      detail: bn ? 'সেভ না করে এগোলে বর্তমান পরিবর্তনগুলো হারিয়ে যাবে।' : 'Continuing without saving discards your current changes.',
      buttons: bn ? ['সেভ করুন', 'বাদ দিন', 'বাতিল'] : ['Save', 'Discard', 'Cancel'],
      defaultId: 0, cancelId: 2, noLink: true
    })
    return response === 0 ? 'save' : response === 1 ? 'discard' : 'cancel'
  })

  ipcMain.handle('dialog:openProject', async (e) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender)!, {
      properties: ['openFile'], filters: [{ name: 'Filmify project', extensions: ['json'] }]
    })
    if (r.canceled || !r.filePaths[0]) return null
    return { path: r.filePaths[0], text: await fs.readFile(r.filePaths[0], 'utf8') }
  })

  ipcMain.handle('dialog:save', async (e, defaultName: string, kind: 'project' | 'video' | 'image' | 'subtitles') => {
    const filters = {
      project: [{ name: 'Filmify project', extensions: ['json'] }], video: [{ name: 'MP4 video', extensions: ['mp4'] }],
      image: [{ name: 'Image', extensions: ['png', 'jpg'] }], subtitles: [{ name: 'Subtitles', extensions: ['srt'] }]
    }[kind]
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender)!, { defaultPath: join(app.getPath(kind === 'project' ? 'documents' : 'downloads'), defaultName), filters })
    return r.canceled ? null : r.filePath
  })

  ipcMain.handle('dialog:chooseFolder', async (e) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender)!, { defaultPath: app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })

  ipcMain.handle('project:write', async (_e, path: string, text: string) => {
    const temporary = path + '.' + randomUUID() + '.tmp'
    try {
      await fs.writeFile(temporary, text, { encoding: 'utf8', flag: 'wx' })
      await fs.rename(temporary, path)
    } finally {
      await fs.rm(temporary, { force: true })
    }
  })
  ipcMain.handle('fs:writeText', (_e, path: string, text: string) => fs.writeFile(path, text, 'utf8'))
  ipcMain.handle('fs:readText', (_e, path: string) => fs.readFile(path, 'utf8'))
  ipcMain.handle('fs:writeBytes', (_e, path: string, data: Uint8Array) => fs.writeFile(path, data))

  ipcMain.handle('file:open', async (_e, path: string, staged = false) => {
    const temporary = staged ? path + '.' + randomUUID() + '.tmp' : undefined
    const handle = await fs.open(temporary ?? path, staged ? 'wx' : 'w')
    const id = nextHandle++
    openFiles.set(id, { handle, path, temporary })
    return id
  })
  ipcMain.handle('file:write', async (_e, id: number, position: number, data: Uint8Array) => {
    const file = openFiles.get(id)
    if (!file) throw new Error('The output file is closed.')
    let offset = 0
    while (offset < data.byteLength) {
      const { bytesWritten } = await file.handle.write(data, offset, data.byteLength - offset, position + offset)
      if (!bytesWritten) throw new Error('Could not write to the output file.')
      offset += bytesWritten
    }
  })
  ipcMain.handle('file:close', async (_e, id: number, commit = true) => {
    const file = openFiles.get(id)
    if (!file) return
    openFiles.delete(id)
    try {
      await file.handle.close()
      if (file.temporary && commit) await fs.rename(file.temporary, file.path)
    } finally {
      if (file.temporary) await fs.rm(file.temporary, { force: true })
    }
  })

  ipcMain.handle('models:info', async () => ({ path: join(modelsDir(), 'hf'), bytes: await folderSize(join(modelsDir(), 'hf')) }))
  ipcMain.handle('models:delete', async () => {
    if (clearingModels || modelDownloads) throw new Error('Wait for the current model download to finish and try again.')
    clearingModels = true
    try { await fs.rm(join(modelsDir(), 'hf'), { recursive: true, force: true }) }
    finally { clearingModels = false }
  })

  ipcMain.handle('shell:show', (_e, path: string) => shell.showItemInFolder(path))
  ipcMain.handle('shell:open', (_e, path: string) => shell.openPath(path))

  // Export test mode
  ipcMain.handle('test:jobs', async () => (testJobs ? JSON.parse(await fs.readFile(testJobs, 'utf8')) : null))
  ipcMain.handle('test:done', async (_e, report: unknown) => {
    if (!testJobs) return
    await fs.writeFile(testJobs.replace(/\.json$/, '.report.json'), JSON.stringify(report, null, 2))
    app.exit(0)
  })
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700, show: false,
    title: 'Filmify', backgroundColor: '#15161a',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false }
  })
  if (!testJobs) win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

if (!testJobs && !app.requestSingleInstanceLock()) app.quit()

app.whenReady().then(() => {
  if (!existsSync(sharedDir)) console.warn('shared folder missing:', sharedDir)
  registerMediaProtocol()
  registerIPC()
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin' || testJobs) app.quit() })
