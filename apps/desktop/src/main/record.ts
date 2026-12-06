// Screen recording, main-process side.
// - Lists screens and windows (desktopCapturer) and answers the window's getDisplayMedia with the one the user picked.
// - Records where the pointer is (Electron's own cursor position, 30 times a second) and when the mouse is clicked.
//   Clicks are read without any native module: on macOS a small JavaScript-for-Automation loop polls
//   NSEvent.pressedMouseButtons (no Accessibility permission needed); on Windows a PowerShell loop polls
//   GetAsyncKeyState. Positions are normalized to the recorded screen, top-left origin, like the macOS app.
// - Ctrl/⌘ + Shift + 9 stops a recording from anywhere.
import { BrowserWindow, app, desktopCapturer, globalShortcut, ipcMain, screen, session, systemPreferences } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'

/** Test mode: a synthetic screen (drawn by the window) and one click half a second in, so CI can run the whole flow. */
const fake = process.env.CHALCHITRA_FAKE_CAPTURE === '1'
// …and a fake microphone (a beep), so recording a voice-over works on CI machines with no sound card.
if (fake) { app.commandLine.appendSwitch('use-fake-device-for-media-stream'); app.commandLine.appendSwitch('use-fake-ui-for-media-stream') }

export const STOP_SHORTCUT = 'CommandOrControl+Shift+9'

interface Sample { t: number; x: number; y: number }
interface Click { id: string; t: number; x: number; y: number; zoomEnabled: boolean }

let chosen: string | null = null
let started = 0
let display: Electron.Display | null = null
let samples: Sample[] = []
let clicks: Click[] = []
let timer: NodeJS.Timeout | null = null
let poller: ChildProcess | null = null

const MAC_POLLER = `
ObjC.import('AppKit'); ObjC.import('Foundation')
var down = false
while (true) {
  var b = $.NSEvent.pressedMouseButtons
  var now = (b & 1) !== 0
  if (now && !down) { $.NSFileHandle.fileHandleWithStandardOutput.writeData($('d\\n').dataUsingEncoding($.NSUTF8StringEncoding)) }
  down = now
  delay(0.012)
}`

const WIN_POLLER = `
Add-Type -Namespace W -Name K -MemberDefinition '[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);'
$down = $false
while ($true) {
  $now = ([W.K]::GetAsyncKeyState(1) -band 0x8000) -ne 0
  if ($now -and -not $down) { [Console]::Out.WriteLine('d'); [Console]::Out.Flush() }
  $down = $now
  Start-Sleep -Milliseconds 12
}`

function normalized(): { x: number; y: number } {
  const p = screen.getCursorScreenPoint()
  const b = display!.bounds
  return { x: (p.x - b.x) / b.width, y: (p.y - b.y) / b.height }
}

function startClickPoller(): void {
  try {
    poller = process.platform === 'darwin'
      ? spawn('osascript', ['-l', 'JavaScript', '-e', MAC_POLLER], { stdio: ['ignore', 'pipe', 'ignore'] })
      : process.platform === 'win32'
        ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WIN_POLLER], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
        : null
  } catch { poller = null }
  poller?.stdout?.on('data', (d: Buffer) => {
    for (const _ of d.toString().split('\n').filter((l) => l.trim() === 'd')) {
      const p = normalized()
      if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) clicks.push({ id: crypto.randomUUID().toUpperCase(), t: (Date.now() - started) / 1000, ...p, zoomEnabled: true })
    }
  })
}

function stopTracking(): void {
  if (timer) clearInterval(timer)
  timer = null
  poller?.kill()
  poller = null
  globalShortcut.unregister(STOP_SHORTCUT)
}

export function registerRecorder(): void {
  // getDisplayMedia in the window gets the source picked in our own picker.
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, callback) => {
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] })
    const source = sources.find((s) => s.id === chosen) ?? sources.find((s) => s.id.startsWith('screen:'))
    // System sound can be captured on Windows only; on macOS use the microphone.
    callback(source ? { video: source, ...(process.platform === 'win32' ? { audio: 'loopback' as const } : {}) } : {})
  })

  ipcMain.handle('record:access', () => process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : 'granted')
  ipcMain.handle('record:fake', () => fake)
  ipcMain.handle('record:sources', async () => {
    if (fake) return [{ id: 'screen:fake', name: 'Test screen', displayId: String(screen.getPrimaryDisplay().id), thumbnail: '' }]
    const list = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: false })
    const own = BrowserWindow.getAllWindows().map((w) => w.getMediaSourceId())
    return list.filter((s) => !own.includes(s.id)).map((s) => ({ id: s.id, name: s.name, displayId: s.display_id, thumbnail: s.thumbnail.toDataURL() }))
  })
  ipcMain.handle('record:choose', (_e, id: string) => { chosen = id })

  ipcMain.handle('record:start', (e, displayId: string) => {
    stopTracking()
    samples = []; clicks = []
    started = Date.now()
    // Cursor data only makes sense for a whole screen; window recordings get none.
    display = displayId ? screen.getAllDisplays().find((d) => String(d.id) === displayId) ?? null : null
    if (display) {
      timer = setInterval(() => { const p = normalized(); samples.push({ t: (Date.now() - started) / 1000, ...p }) }, 33)
      if (fake) setTimeout(() => clicks.push({ id: crypto.randomUUID().toUpperCase(), t: 0.5, x: 0.5, y: 0.5, zoomEnabled: true }), 500)
      else startClickPoller()
    }
    const win = BrowserWindow.fromWebContents(e.sender)
    globalShortcut.register(STOP_SHORTCUT, () => { win?.webContents.send('record:stopRequested'); win?.restore(); win?.focus() })
  })

  ipcMain.handle('record:stop', () => {
    stopTracking()
    return display ? { samples, clicks } : null
  })

  ipcMain.handle('record:path', async (_e, ext: string) => {
    const dir = process.env.CHALCHITRA_RECORD_DIR || join(app.getPath('videos'), 'Chalchitra Studio', 'Recordings')
    await fs.mkdir(dir, { recursive: true })
    const d = new Date(), pad = (n: number) => String(n).padStart(2, '0')
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`
    return join(dir, `Recording ${stamp}.${ext.replace(/[^a-z0-9]/gi, '') || 'webm'}`)
  })

  ipcMain.handle('window:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize())
  app.on('will-quit', () => stopTracking())
}
