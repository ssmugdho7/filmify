// Bundled OFL fonts (shared/assets/fonts) and how the font names stored in projects map to CSS.
// Projects store PostScript names ("HindSiliguri-Bold") or the macOS app's aliases ("Hind Siliguri Bold").

export interface FontFile { family: string; file: string; weight: string }

export const FONT_FILES: FontFile[] = [
  { family: 'Hind Siliguri', file: 'HindSiliguri-Regular.ttf', weight: '400' },
  { family: 'Hind Siliguri', file: 'HindSiliguri-Medium.ttf', weight: '500' },
  { family: 'Hind Siliguri', file: 'HindSiliguri-SemiBold.ttf', weight: '600' },
  { family: 'Hind Siliguri', file: 'HindSiliguri-Bold.ttf', weight: '700' },
  { family: 'Anek Bangla', file: 'AnekBangla.ttf', weight: '100 800' },
  { family: 'Baloo Da 2', file: 'BalooDa2.ttf', weight: '400 800' },
  { family: 'Montserrat', file: 'Montserrat.ttf', weight: '100 900' },
  { family: 'Noto Sans Bengali', file: 'NotoSansBengali.ttf', weight: '100 900' },
  { family: 'Noto Serif Bengali', file: 'NotoSerifBengali.ttf', weight: '100 900' },
  { family: 'Poppins', file: 'Poppins-Regular.ttf', weight: '400' },
  { family: 'Poppins', file: 'Poppins-SemiBold.ttf', weight: '600' },
  { family: 'Poppins', file: 'Poppins-Bold.ttf', weight: '700' },
  { family: 'Poppins', file: 'Poppins-ExtraBold.ttf', weight: '800' },
  { family: 'Anton', file: 'Anton-Regular.ttf', weight: '400' },
  { family: 'Bebas Neue', file: 'BebasNeue-Regular.ttf', weight: '400' },
  { family: 'Galada', file: 'Galada-Regular.ttf', weight: '400' },
  { family: 'Tiro Bangla', file: 'TiroBangla-Regular.ttf', weight: '400' }
]

export const FAMILIES = [...new Set(FONT_FILES.map((f) => f.family))]

const WEIGHTS: Record<string, number> = {
  thin: 100, extralight: 200, light: 300, regular: 400, normal: 400, medium: 500, semibold: 600, bold: 700,
  extrabold: 800, black: 900, medium_bold: 700, medium_regular: 400
}

export interface ResolvedFont { family: string; weight: number; known: boolean }

const compact = (s: string) => s.toLowerCase().replace(/[\s_-]/g, '')

/** "HindSiliguri-Bold", "Hind Siliguri Bold", "Poppins", "AnekBangla-Medium_Bold" → CSS family + weight. */
export function resolveFont(name: string): ResolvedFont {
  let base = name.trim(), weight = 400
  const dash = base.indexOf('-')
  if (dash > 0) {
    weight = WEIGHTS[base.slice(dash + 1).toLowerCase()] ?? 400
    base = base.slice(0, dash)
  } else {
    const parts = base.split(/\s+/)
    const last = parts[parts.length - 1].toLowerCase()
    if (parts.length > 1 && WEIGHTS[last] !== undefined) { weight = WEIGHTS[last]; base = parts.slice(0, -1).join(' ') }
  }
  const family = FAMILIES.find((f) => compact(f) === compact(base))
  return family ? { family, weight, known: true } : { family: base, weight, known: false }
}

/** A CSS font string with Bangla-capable fallbacks. */
export function cssFont(name: string, sizePx: number): string {
  const f = resolveFont(name)
  // Menlo is macOS-only; Windows gets Consolas, then any monospace font.
  const mono = /menlo|consolas|courier|mono/i.test(f.family) ? ' "Menlo", "Consolas", monospace,' : ''
  return `${f.weight} ${sizePx}px "${f.family}",${mono} "Hind Siliguri", "Noto Sans Bengali", sans-serif`
}

let loaded: Promise<void> | undefined

/** Loads every bundled font once. `baseURL` points at shared/assets/fonts (served by the media:// protocol). */
export function loadBundledFonts(baseURL: string, fonts: FontFaceSet = document.fonts): Promise<void> {
  loaded ??= Promise.all(FONT_FILES.map(async (f) => {
    try {
      const face = new FontFace(f.family, `url("${baseURL}/${f.file}")`, { weight: f.weight })
      fonts.add(await face.load())
    } catch (e) { console.warn('font failed', f.file, e) }
  })).then(() => undefined)
  return loaded
}
