import { app, BrowserWindow, ipcMain, net, session } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { MotionAsset, MotionAspect, MotionSettings, OpenFilmAudio } from '../assetTypes'
import { newGeneratedPath } from './ai'

const AUDIO_ORIGIN = 'https://openfilm.dev/library/community/v1/blobs/'
const ASPECT: Record<MotionAspect, [number, number]> = {
  landscape16x9: [1920, 1080], portrait9x16: [1080, 1920], square1x1: [1080, 1080]
}
const bounded = (value: unknown, count: number) => typeof value === 'string' ? Array.from(value).slice(0, count).join('') : ''
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function downloadAudio(item: OpenFilmAudio) {
  const response = await net.fetch(AUDIO_ORIGIN + item.sha, { signal: AbortSignal.timeout(45_000) })
  if (!response.ok || !response.body) throw new Error('OpenFilm audio could not be downloaded.')
  const bytes = Buffer.alloc(item.bytes)
  const reader = response.body.getReader()
  let offset = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.length > bytes.length) throw new Error('Audio size did not match the catalog.')
      bytes.set(value, offset)
      offset += value.length
    }
  } finally { await reader.cancel().catch(() => undefined) }
  if (offset !== bytes.length) throw new Error('Audio size did not match the catalog.')
  return bytes
}

async function installAudio(item: OpenFilmAudio, sharedDir: string) {
  const title = item.id.split('/').at(-1)!
  const dir = join(app.getPath('videos'), 'Filmify', 'Assets', 'OpenFilm')
  const path = join(dir, `${title}-${item.sha.slice(0, 8)}.${item.ext}`)
  const valid = (bytes: Buffer | null): bytes is Buffer => bytes !== null && bytes.length === item.bytes && hash(bytes) === item.sha
  const exists = await fs.readFile(path).catch(() => null)
  if (valid(exists)) return path
  const bundled = await fs.readFile(join(sharedDir, 'assets/openfilm-audio', `${item.sha}.${item.ext}`)).catch(() => null)
  const bytes = valid(bundled) ? bundled : await downloadAudio(item)
  if (!valid(bytes)) throw new Error('Audio did not match its catalog checksum.')
  await fs.mkdir(dir, { recursive: true })
  const staged = path + '.' + randomUUID() + '.tmp'
  try { await fs.writeFile(staged, bytes, { flag: 'wx' }); await fs.rename(staged, path) }
  finally { await fs.rm(staged, { force: true }) }
  return path
}

interface MotionWindow { owner: number; window: BrowserWindow; timeout?: ReturnType<typeof setTimeout>; busy: boolean; seconds: number }

export function registerAssetLibrary(sharedDir: string) {
  let audioCatalog: Promise<Map<string, OpenFilmAudio>> | undefined
  let motionCatalog: Promise<Set<string>> | undefined
  const copying = new Map<string, Promise<string>>()
  const renderers = new Map<string, MotionWindow>()
  const isolated = session.fromPartition('filmify-motion-kit')
  isolated.setPermissionRequestHandler((_web, _permission, callback) => callback(false))
  isolated.setPermissionCheckHandler(() => false)
  isolated.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, callback) => callback({ cancel: true }))

  ipcMain.handle('library:audio', async (_event, id: string) => {
    audioCatalog ??= fs.readFile(join(sharedDir, 'catalogs/openfilm-audio.json'), 'utf8')
      .then((text) => new Map((JSON.parse(text).entries as OpenFilmAudio[]).map((item) => [item.id, item])))
    const item = (await audioCatalog).get(id)
    if (!item) throw new Error('Unknown audio asset.')
    const existing = copying.get(id)
    if (existing) return existing
    const download = installAudio(item, sharedDir).finally(() => copying.delete(id))
    copying.set(id, download)
    return download
  })

  const dispose = (token: string) => {
    const renderer = renderers.get(token)
    if (!renderer) return
    clearTimeout(renderer.timeout)
    renderers.delete(token)
    if (!renderer.window.isDestroyed()) renderer.window.destroy()
  }
  const touch = (token: string, renderer: MotionWindow) => {
    clearTimeout(renderer.timeout)
    renderer.timeout = setTimeout(() => dispose(token), 30_000)
  }
  ipcMain.handle('library:motion-open', async (event, request: MotionSettings, preview = false) => {
    motionCatalog ??= fs.readFile(join(sharedDir, 'catalogs/motion-kit.json'), 'utf8').then((text) => {
      const { presets } = JSON.parse(text) as { presets: Record<string, MotionAsset[]> }
      return new Set(Object.values(presets).flat().map(({ id }) => id))
    })
    if (!request || !(await motionCatalog).has(request.id) || !Object.hasOwn(ASPECT, request.aspect)) throw new Error('Unknown motion asset.')
    if ([...renderers.values()].filter((entry) => entry.owner === event.sender.id).length >= 2) throw new Error('Close the active motion preview and retry.')
    const settings: MotionSettings = {
      id: request.id, aspect: request.aspect,
      title: bounded(request.title, 100), detail: bounded(request.detail, 160), lang: request.lang === 'bn' ? 'bn' : 'en',
      accent: /^#[a-f0-9]{6}$/i.test(request.accent) ? request.accent : '#ed9a55',
      rows: Array.isArray(request.rows) ? request.rows.slice(0, 10).flatMap((row) => row && Number.isFinite(row.value)
        ? [{ label: bounded(row.label, 28), value: Math.max(0, Math.min(10000000, row.value)) }] : []) : [],
      transparent: request.transparent === true,
      seconds: Number.isFinite(request.seconds) ? Math.min(8, Math.max(2, request.seconds)) : 5
    }
    const [width, height] = ASPECT[settings.aspect].map((n) => preview === true ? Math.round(n / 3) : n)
    const window = new BrowserWindow({ width, height, show: false, frame: false, transparent: true, useContentSize: true,
      webPreferences: { sandbox: true, offscreen: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, session: isolated } })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-navigate', (navigation) => navigation.preventDefault())
    const token = randomUUID()
    const renderer = { owner: event.sender.id, window, busy: false, seconds: settings.seconds }
    renderers.set(token, renderer)
    const close = () => dispose(token)
    event.sender.once('destroyed', close)
    window.once('closed', () => { event.sender.removeListener('destroyed', close); dispose(token) })
    touch(token, renderer)
    try {
      await window.loadFile(join(sharedDir, 'assets/motion-kit/studio.html'))
      await window.webContents.executeJavaScript(`window.filmifyMotion.setup(${JSON.stringify(settings)}).then(() => document.fonts.ready).then(() => true)`)
      return { token, width, height }
    } catch (error) { dispose(token); throw error }
  })

  ipcMain.handle('library:motion-frame', async (event, token: string, time: number) => {
    const renderer = renderers.get(token)
    if (!renderer || renderer.owner !== event.sender.id || renderer.busy || renderer.window.isDestroyed()) throw new Error('The motion preview has closed.')
    renderer.busy = true
    touch(token, renderer)
    try {
      const seconds = Number.isFinite(time) ? Math.max(0, Math.min(time, renderer.seconds)) : 0
      await renderer.window.webContents.executeJavaScript(`window.filmifyMotion.draw(${seconds})`)
      return (await renderer.window.webContents.capturePage()).toPNG()
    } finally { renderer.busy = false }
  })
  ipcMain.handle('library:motion-close', (event, token: string) => {
    if (renderers.get(token)?.owner === event.sender.id) dispose(token)
  })
  ipcMain.handle('library:motion-path', (_event, transparent: boolean) =>
    newGeneratedPath(transparent === true ? 'webm' : 'mp4', 'Motion'))
}
