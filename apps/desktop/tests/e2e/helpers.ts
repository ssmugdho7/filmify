// Shared bits for the end-to-end tests: launch the built app, answer its file dialogs, read the editor state.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright-core'

export const appDir = resolve(__dirname, '../..')
export const shared = resolve(appDir, '../../shared')

export async function launch(env: Record<string, string> = {}, opts: { keepTour?: boolean; lang?: 'en' | 'bn'; fakeMic?: boolean } = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const vars = { ...process.env, CHALCHITRA_FAKE_CAPTURE: '1', CHALCHITRA_USER_DATA: env.CHALCHITRA_USER_DATA ?? mkdtempSync(join(tmpdir(), 'filmify-e2e-')), ...env } as Record<string, string>
  // CHALCHITRA_PACKAGED_APP: run the installed/packaged app instead of the build in out/.
  const exe = process.env.CHALCHITRA_PACKAGED_APP
  const flags = opts.fakeMic ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : []
  const app = await electron.launch(exe ? { executablePath: exe, args: flags, env: vars } : { args: ['.', ...flags], cwd: appDir, env: vars })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForSelector('[data-testid=editor]')
  // A fresh start each run; most tests do not want the editor tour in the way.
  await page.evaluate(([keep, lang]) => {
    localStorage.clear()
    localStorage.setItem('lang', lang)
    if (!keep) { localStorage.setItem('tour.editor', 'skipped'); for (const k of ['speed', 'zoom', 'transitions', 'text', 'stickers', 'effects', 'audio', 'voice', 'captions', 'filters', 'canvas', 'background', 'hooks']) localStorage.setItem(`tip.${k}`, '1') }
  }, [!!opts.keepTour, opts.lang ?? 'en'] as const)
  await page.reload()
  await page.waitForSelector('[data-testid=editor]')
  return { app, page }
}

/** The next "Open" dialogs return these files; the next "Save" dialog returns `save`. */
export async function answerDialogs(app: ElectronApplication, open: string[], save?: string): Promise<void> {
  await app.evaluate(({ dialog }, [files, out]) => {
    const d = dialog as unknown as Record<string, unknown>
    d.showOpenDialog = async () => ({ canceled: false, filePaths: files })
    if (out) d.showSaveDialog = async () => ({ canceled: false, filePath: out })
  }, [open, save ?? ''] as const)
}

/** Reads a value from the editor's state (a function of the state, run in the window). */
export const state = <T>(page: Page, fn: string): Promise<T> =>
  page.evaluate((src) => new Function('s', `return (${src})(s)`)((globalThis as unknown as { __editor: { getState(): unknown } }).__editor.getState()), fn) as Promise<T>

export const mainClips = (page: Page) => state<{ id: string; start: number; duration: number; speed?: number }[]>(page,
  `(s) => s.project.tracks.find((t) => t.kind !== 'audio' && t.kind !== 'caption').clips.map((c) => ({ id: c.id, start: c.start, duration: c.duration, speed: c.speed, transitionIn: c.transitionIn, keyframes: c.keyframes, isHook: c.isHook }))`)

/** A solid-colour PNG, written without any image library. */
export function png(path: string, w: number, h: number, [r, g, b]: number[]): string {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill([r, g, b]).flat())])
  writeFileSync(path, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]))
  return path
}
