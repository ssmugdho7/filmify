// The user's brand kit (logo, colours, fonts, call to action, contact line), saved once per computer user.
// Same folder and brand.json format as the macOS app (userData/Brand), so both apps share one kit on a Mac.
import { BrowserWindow, app, dialog, ipcMain } from 'electron'
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { extname, join } from 'node:path'

interface RGBA { r: number; g: number; b: number; a: number }
export interface BrandKit {
  name: string
  logoFile?: string | null
  colors: RGBA[]
  headingFont: string
  bodyFont: string
  cta: string
  handle: string
  website: string
  phone: string
}

const folder = () => join(app.getPath('userData'), 'Brand')
const file = () => join(folder(), 'brand.json')

export function defaultKit(): BrandKit {
  return {
    name: '', logoFile: null,
    colors: [{ r: 0.96, g: 0.33, b: 0.2, a: 1 }, { r: 0.98, g: 0.75, b: 0.18, a: 1 }, { r: 0.16, g: 0.55, b: 0.98, a: 1 }, { r: 0.07, g: 0.07, b: 0.1, a: 1 }, { r: 1, g: 1, b: 1, a: 1 }],
    headingFont: 'Hind Siliguri Bold', bodyFont: 'Hind Siliguri', cta: 'Order now · এখনই অর্ডার করুন', handle: '', website: '', phone: ''
  }
}

async function load(): Promise<BrandKit> {
  try { return { ...defaultKit(), ...JSON.parse(await fs.readFile(file(), 'utf8')) } } catch { return defaultKit() }
}

async function save(kit: BrandKit): Promise<void> {
  await fs.mkdir(folder(), { recursive: true })
  await fs.writeFile(file(), JSON.stringify(kit, null, 2), 'utf8')
}

/** The kit plus the logo's absolute path when the file still exists. */
async function withLogo(kit: BrandKit): Promise<BrandKit & { logoPath: string | null }> {
  if (!kit.logoFile) return { ...kit, logoPath: null }
  const p = join(folder(), kit.logoFile)
  try { await fs.access(p); return { ...kit, logoPath: p } } catch { return { ...kit, logoPath: null } }
}

export function registerBrand(): void {
  ipcMain.handle('brand:get', async () => withLogo(await load()))
  ipcMain.handle('brand:save', async (_e, kit: BrandKit) => {
    const cur = await load()
    // The logo file is only changed through brand:pickLogo / brand:removeLogo.
    await save({ ...defaultKit(), ...kit, logoFile: cur.logoFile })
    return withLogo(await load())
  })
  ipcMain.handle('brand:pickLogo', async (e) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender)!, {
      properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }]
    })
    const kit = await load()
    if (r.canceled || !r.filePaths[0]) return withLogo(kit)
    // Copied into the brand folder so projects keep working if the original moves.
    const src = r.filePaths[0]
    const name = `logo-${randomUUID().slice(0, 8)}${extname(src).toLowerCase() || '.png'}`
    await fs.mkdir(folder(), { recursive: true })
    await fs.copyFile(src, join(folder(), name))
    if (kit.logoFile) await fs.rm(join(folder(), kit.logoFile), { force: true })
    kit.logoFile = name
    await save(kit)
    return withLogo(kit)
  })
  ipcMain.handle('brand:removeLogo', async () => {
    const kit = await load()
    if (kit.logoFile) await fs.rm(join(folder(), kit.logoFile), { force: true })
    kit.logoFile = null
    await save(kit)
    return withLogo(kit)
  })
}
