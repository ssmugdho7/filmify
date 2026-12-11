import { parseInk, type InkMark } from './ink'

// Project model. The JSON is the same as the macOS app's (Chalchitra/Model/Project.swift), so a project saved in one
// app opens in the other. Swift's decoder fails on a missing key that has no `?`, so `serializeProject` always writes
// every such key, and `parseProject` fills defaults for anything an older file leaves out.

export type UUID = string

export interface RGBA { r: number; g: number; b: number; a: number }
export const rgba = (r: number, g: number, b: number, a = 1): RGBA => ({ r, g, b, a })
export const BLACK = rgba(0, 0, 0)
export const WHITE = rgba(1, 1, 1)

export type AspectPreset = 'landscape16x9' | 'portrait9x16' | 'square1x1' | 'portrait4x5' | 'cinema21x9'
export const ASPECTS: Record<AspectPreset, { width: number; height: number; label: string }> = {
  landscape16x9: { width: 1920, height: 1080, label: '16:9' },
  portrait9x16: { width: 1080, height: 1920, label: '9:16' },
  square1x1: { width: 1080, height: 1080, label: '1:1' },
  portrait4x5: { width: 1080, height: 1350, label: '4:5' },
  cinema21x9: { width: 2560, height: 1080, label: '21:9' }
}

export type MediaKind = 'video' | 'image' | 'audio'
export interface CursorSample { t: number; x: number; y: number }
export interface ClickEvent { id: UUID; t: number; x: number; y: number; zoomEnabled: boolean }
export interface CursorTrack { samples: CursorSample[]; clicks: ClickEvent[] }

export interface MediaItem {
  id: UUID
  /** file:// URL, as Swift's URL encodes it. */
  url: string
  label?: string
  kind: MediaKind
  duration: number
  cursor?: CursorTrack
  /** For a cleaned-up or effected voice: the original file's media id, so "Original" can swap it back. */
  derivedFrom?: UUID
  hiddenFromBin?: boolean
}

export interface Transform { x: number; y: number; scale: number; rotation: number; opacity: number; stretchX?: number; stretchY?: number }
export const identityTransform = (): Transform => ({ x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 })

export type Easing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut'
export interface Keyframe { id: UUID; time: number; transform: Transform; easing: Easing }

export const TRANSITIONS = [
  'none', 'crossfade', 'zoomBlur', 'whipPan', 'slideLeft', 'slideUp', 'glitch', 'lightLeak',
  'slideRight', 'slideDown', 'wipeLeft', 'wipeRight', 'wipeUp', 'wipeDown', 'iris', 'doors', 'blinds',
  'zoomIn', 'zoomOut', 'spin', 'swirl', 'blurIn', 'pixelate', 'flash', 'dipBlack', 'cube', 'flip',
  'filmBurn', 'lightLeakPink', 'lightLeakBlue', 'rgbSplit', 'bounceIn', 'rollIn'
] as const
export type TransitionKind = (typeof TRANSITIONS)[number]

export const TEXT_ANIMATIONS = [
  'none', 'fadeUp', 'typewriter', 'popIn', 'slideIn', 'bounce', 'glow', 'wordByWord',
  'slam', 'blurIn', 'slideUp', 'spinIn', 'wipe', 'flicker'
] as const
export type TextAnimation = (typeof TEXT_ANIMATIONS)[number]

export interface TextLayer {
  text: string
  fontName: string
  fontSize: number
  color: RGBA
  stroke?: RGBA
  strokeWidth: number
  background?: RGBA
  animation: TextAnimation
  /** Wrap width as a fraction of the canvas width (undefined = 0.9). */
  wrap?: number
}

export const SHAPES = ['rectangle', 'roundedRect', 'circle', 'arrow', 'line', 'star'] as const
export type ShapeKind = (typeof SHAPES)[number]
export interface Size { width: number; height: number }
export interface ShapeLayer { kind: ShapeKind; size: Size; fill?: RGBA; stroke?: RGBA; strokeWidth: number }

export interface GradientLayer { colors: RGBA[]; angle: number; drift: number }
export interface CarouselLayer { imageIDs: UUID[]; layout: 'ring' | 'coverFlow'; secondsPerTurn: number }
export interface VisualizerLayer { audioID: UUID; style: 'bars' | 'wave' | 'circle'; color: RGBA }
export type LogoCorner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'center'
export type LogoMotion = 'none' | 'fade' | 'pop' | 'slide' | 'spin'
export interface LogoLayer { mediaID: UUID; corner: LogoCorner; size: number; margin: number; opacity: number; intro: LogoMotion; outro: LogoMotion }

/** Swift encodes enum cases with associated values as `{ "case": { "_0": value } }`. */
export type Content =
  | { media: { _0: UUID } }
  | { text: { _0: TextLayer } }
  | { shape: { _0: ShapeLayer } }
  | { solid: { _0: RGBA } }
  | { carousel: { _0: CarouselLayer } }
  | { visualizer: { _0: VisualizerLayer } }
  | { logo: { _0: LogoLayer } }
  | { gradient: { _0: GradientLayer } }

export type ContentKind = 'media' | 'text' | 'shape' | 'solid' | 'carousel' | 'visualizer' | 'logo' | 'gradient'
export const contentKind = (c: Content): ContentKind => Object.keys(c)[0] as ContentKind
interface ContentValues { media: UUID; text: TextLayer; shape: ShapeLayer; solid: RGBA; carousel: CarouselLayer; visualizer: VisualizerLayer; logo: LogoLayer; gradient: GradientLayer }
export function contentValue<K extends ContentKind>(c: Content, kind: K): ContentValues[K] | undefined {
  return (c as Record<string, { _0: unknown }>)[kind]?._0 as never
}
export const mediaContent = (id: UUID): Content => ({ media: { _0: id } })
export const textContent = (t: TextLayer): Content => ({ text: { _0: t } })
export const shapeContent = (s: ShapeLayer): Content => ({ shape: { _0: s } })
export const solidContent = (c: RGBA): Content => ({ solid: { _0: c } })
export const gradientContent = (g: GradientLayer): Content => ({ gradient: { _0: g } })

export interface ChromaKey { keyColor: RGBA; tolerance: number; softness: number }
export interface ColorAdjust { brightness: number; contrast: number; saturation: number; filter?: string }
export interface CursorFX { highlight: 'none' | 'glow' | 'ring'; highlightColor: RGBA; click: 'none' | 'ripple' | 'pulse' | 'spotlight'; autoZoom: boolean; zoomAmount: number }

export interface Clip {
  id: UUID
  content: Content
  start: number
  duration: number
  sourceIn: number
  speed: number
  volume: number
  volumeBeforeMute?: number
  fadeIn: number
  fadeOut: number
  keyframes: Keyframe[]
  baseTransform: Transform
  chromaKey?: ChromaKey
  cursorFX?: CursorFX
  color: ColorAdjust
  transitionIn: TransitionKind
  transitionDuration?: number
  speedRamp?: number[]
  z?: number
  /** The hook title over the first seconds (replaced when a new hook is chosen). */
  isHook?: boolean
  disabled?: boolean
  annotation?: InkMark
  /** Label for a replaceable shot in a template. */
  templateSlot?: string
  groupId?: UUID
}

export type TrackKind = 'visual' | 'audio' | 'caption'
export interface Track { id: UUID; kind: TrackKind; name: string; clips: Clip[]; isMuted: boolean; isHidden: boolean; isLocked?: boolean }

export interface CaptionWord { text: string; start: number; end: number }
export interface CaptionCue { id: UUID; words: CaptionWord[] }

export const CAPTION_STYLES = ['clean', 'boldPop', 'karaoke', 'boxed', 'neon', 'outline', 'typewriter', 'bounce', 'gradientBar', 'minimalLower'] as const
export type CaptionStyleID = (typeof CAPTION_STYLES)[number]

export interface Project {
  name: string
  aspect: AspectPreset
  customSize?: Size
  fps: number
  background: RGBA
  media: MediaItem[]
  tracks: Track[]
  captions: CaptionCue[]
  duckLevel?: number
  captionStyle: CaptionStyleID
}

// MARK: - Constructors

/** Upper-case like Foundation's UUID, so ids look the same in files from either app. */
export const uuid = (): UUID => crypto.randomUUID().toUpperCase()

export const newTrack = (kind: TrackKind, name: string): Track => ({ id: uuid(), kind, name, clips: [], isMuted: false, isHidden: false })

export function newProject(): Project {
  return {
    name: 'Untitled', aspect: 'landscape16x9', fps: 30, background: { ...BLACK }, media: [],
    tracks: [newTrack('visual', 'Video 1'), newTrack('visual', 'Overlay'), newTrack('audio', 'Music'), newTrack('caption', 'Captions')],
    captions: [], captionStyle: 'boldPop'
  }
}

export function newClip(content: Content, start: number, duration: number, extra: Partial<Clip> = {}): Clip {
  return {
    id: uuid(), content, start, duration, sourceIn: 0, speed: 1, volume: 1, fadeIn: 0, fadeOut: 0, keyframes: [],
    baseTransform: identityTransform(), color: { brightness: 0, contrast: 1, saturation: 1 }, transitionIn: 'none', ...extra
  }
}

export const newTextLayer = (text: string, extra: Partial<TextLayer> = {}): TextLayer => ({
  text, fontName: 'Hind Siliguri', fontSize: 96, color: { ...WHITE }, strokeWidth: 0, animation: 'fadeUp', ...extra
})

export const newShapeLayer = (kind: ShapeKind): ShapeLayer => ({
  kind, size: kind === 'circle' || kind === 'star' ? { width: 300, height: 300 } : { width: 400, height: 200 },
  fill: rgba(1, 0.8, 0), strokeWidth: 0
})

// MARK: - Derived values

export const clipEnd = (c: Clip): number => c.start + c.duration
export const transitionLength = (c: Clip): number => c.transitionDuration ?? 0.5

/** Canvas size in pixels (always even, which video encoders need). */
export function canvasSize(p: Project): Size {
  if (!p.customSize) return { width: ASPECTS[p.aspect].width, height: ASPECTS[p.aspect].height }
  const even = (n: number) => Math.max(Math.floor(n / 2) * 2, 16)
  return { width: even(p.customSize.width), height: even(p.customSize.height) }
}

export function projectDuration(p: Project): number {
  const ends = p.tracks.flatMap((t) => t.clips.map(clipEnd)).concat(p.captions.map(cueEnd))
  return Math.max(ends.length ? Math.max(...ends) : 0, 1)
}

export const cueStart = (c: CaptionCue): number => c.words[0]?.start ?? 0
export const cueEnd = (c: CaptionCue): number => c.words[c.words.length - 1]?.end ?? 0
export const cueText = (c: CaptionCue): string => c.words.map((w) => w.text).join(' ')

// MARK: - File paths

export function fileURLToPath(url: string): string {
  if (!url.startsWith('file://')) return url
  let path = decodeURIComponent(new URL(url).pathname)
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1) // Windows drive letter
  return path
}

export function pathToFileURL(path: string): string {
  let p = path.replace(/\\/g, '/')
  if (/^[A-Za-z]:\//.test(p)) p = '/' + p
  return 'file://' + p.split('/').map(encodeURIComponent).join('/').replace(/^\/([A-Za-z])%3A/, '/$1:')
}

export const mediaName = (m: MediaItem): string => m.label ?? fileURLToPath(m.url).split(/[\\/]/).pop() ?? ''

// MARK: - Reading and writing project files

type Json = Record<string, unknown>
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v: unknown, d: string): string => (typeof v === 'string' ? v : d)
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const color = (v: unknown, d: RGBA): RGBA => { const o = obj(v); return v ? { r: num(o.r, d.r), g: num(o.g, d.g), b: num(o.b, d.b), a: num(o.a, 1) } : { ...d } }
const optColor = (v: unknown): RGBA | undefined => (v ? color(v, BLACK) : undefined)
/** Per-axis multipliers on top of the uniform scale. */
export const clampStretch = (value: number): number => Math.max(0.05, Math.min(8, value))

const transform = (v: unknown): Transform => {
  const o = obj(v), d = identityTransform()
  return { x: num(o.x, d.x), y: num(o.y, d.y), scale: num(o.scale, d.scale), rotation: num(o.rotation, d.rotation), opacity: num(o.opacity, d.opacity),
    stretchX: typeof o.stretchX === 'number' ? clampStretch(num(o.stretchX, 1)) : undefined,
    stretchY: typeof o.stretchY === 'number' ? clampStretch(num(o.stretchY, 1)) : undefined }
}
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d)

function parseContent(v: unknown): Content {
  const o = obj(v)
  const kind = Object.keys(o)[0] as ContentKind | undefined
  const x = obj(o[kind ?? ''])._0
  const val = obj(x)
  switch (kind) {
    case 'media': return mediaContent(str(x, ''))
    case 'text': return textContent({
      text: str(val.text, ''), fontName: str(val.fontName, 'Hind Siliguri'), fontSize: num(val.fontSize, 96), color: color(val.color, WHITE),
      stroke: optColor(val.stroke), strokeWidth: num(val.strokeWidth, 0), background: optColor(val.background),
      animation: oneOf(val.animation, TEXT_ANIMATIONS, 'fadeUp'), wrap: typeof val.wrap === 'number' ? val.wrap : undefined
    })
    case 'shape': {
      const s = obj(val.size)
      return shapeContent({ kind: oneOf(val.kind, SHAPES, 'rectangle'), size: { width: num(s.width, 400), height: num(s.height, 200) },
        fill: optColor(val.fill), stroke: optColor(val.stroke), strokeWidth: num(val.strokeWidth, 0) })
    }
    case 'solid': return solidContent(color(x, BLACK))
    case 'gradient': return gradientContent({ colors: arr(val.colors).map((c) => color(c, BLACK)), angle: num(val.angle, 120), drift: num(val.drift, 6) })
    case 'carousel': return { carousel: { _0: { imageIDs: arr(val.imageIDs).map(String), layout: val.layout === 'coverFlow' ? 'coverFlow' : 'ring', secondsPerTurn: num(val.secondsPerTurn, 6) } } }
    case 'visualizer': return { visualizer: { _0: { audioID: str(val.audioID, ''), style: oneOf(val.style, ['bars', 'wave', 'circle'] as const, 'bars'), color: color(val.color, WHITE) } } }
    case 'logo': return { logo: { _0: {
      mediaID: str(val.mediaID, ''), corner: oneOf(val.corner, ['topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'center'] as const, 'topRight'),
      size: num(val.size, 0.16), margin: num(val.margin, 0.04), opacity: num(val.opacity, 1),
      intro: oneOf(val.intro, ['none', 'fade', 'pop', 'slide', 'spin'] as const, 'pop'), outro: oneOf(val.outro, ['none', 'fade', 'pop', 'slide', 'spin'] as const, 'fade')
    } } }
    default: return solidContent({ ...BLACK })
  }
}

function parseClip(v: unknown): Clip {
  const o = obj(v), c = obj(o.color), ck = o.chromaKey ? obj(o.chromaKey) : undefined, fx = o.cursorFX ? obj(o.cursorFX) : undefined
  return {
    id: str(o.id, uuid()), content: parseContent(o.content), start: num(o.start, 0), duration: num(o.duration, 1),
    sourceIn: num(o.sourceIn, 0), speed: num(o.speed, 1), volume: num(o.volume, 1), fadeIn: num(o.fadeIn, 0), fadeOut: num(o.fadeOut, 0),
    volumeBeforeMute: typeof o.volumeBeforeMute === 'number' && o.volumeBeforeMute > 0 && Number.isFinite(o.volumeBeforeMute)
      ? Math.min(2, o.volumeBeforeMute) : undefined,
    keyframes: arr(o.keyframes).map((k) => { const kk = obj(k); return { id: str(kk.id, uuid()), time: num(kk.time, 0), transform: transform(kk.transform), easing: oneOf(kk.easing, ['linear', 'easeIn', 'easeOut', 'easeInOut'] as const, 'easeInOut') } }),
    baseTransform: transform(o.baseTransform),
    chromaKey: ck ? { keyColor: color(ck.keyColor, rgba(0, 1, 0)), tolerance: num(ck.tolerance, 0.25), softness: num(ck.softness, 0.1) } : undefined,
    cursorFX: fx ? { highlight: oneOf(fx.highlight, ['none', 'glow', 'ring'] as const, 'ring'), highlightColor: color(fx.highlightColor, rgba(1, 0.85, 0.1, 0.85)),
      click: oneOf(fx.click, ['none', 'ripple', 'pulse', 'spotlight'] as const, 'ripple'), autoZoom: bool(fx.autoZoom, true), zoomAmount: num(fx.zoomAmount, 1.8) } : undefined,
    color: { brightness: num(c.brightness, 0), contrast: num(c.contrast, 1), saturation: num(c.saturation, 1), filter: typeof c.filter === 'string' ? c.filter : undefined },
    transitionIn: oneOf(o.transitionIn, TRANSITIONS, 'none'),
    transitionDuration: typeof o.transitionDuration === 'number' ? o.transitionDuration : undefined,
    speedRamp: Array.isArray(o.speedRamp) ? o.speedRamp.map((x) => num(x, 1)) : undefined,
    z: typeof o.z === 'number' ? o.z : undefined,
    isHook: o.isHook === true ? true : undefined,
    annotation: parseInk(o.annotation),
    disabled: o.disabled === true || undefined,
    templateSlot: typeof o.templateSlot === 'string' ? o.templateSlot.slice(0, 120) : undefined,
    groupId: typeof o.groupId === 'string' && o.groupId ? o.groupId : undefined
  }
}

export function parseProject(text: string): Project {
  const o = obj(JSON.parse(text))
  const d = newProject()
  const cs = o.customSize ? obj(o.customSize) : undefined
  return {
    name: str(o.name, d.name),
    aspect: oneOf(o.aspect, Object.keys(ASPECTS) as AspectPreset[], d.aspect),
    customSize: cs ? { width: num(cs.width, 1920), height: num(cs.height, 1080) } : undefined,
    fps: num(o.fps, 30),
    background: color(o.background, BLACK),
    media: arr(o.media).map((m) => {
      const mm = obj(m), cur = mm.cursor ? obj(mm.cursor) : undefined
      return {
        id: str(mm.id, uuid()), url: str(mm.url, ''), label: typeof mm.label === 'string' ? mm.label.slice(0, 100) : undefined, kind: oneOf(mm.kind, ['video', 'image', 'audio'] as const, 'image'), duration: num(mm.duration, 5),
        cursor: cur ? { samples: arr(cur.samples).map((s) => { const ss = obj(s); return { t: num(ss.t, 0), x: num(ss.x, 0), y: num(ss.y, 0) } }),
          clicks: arr(cur.clicks).map((s) => { const ss = obj(s); return { id: str(ss.id, uuid()), t: num(ss.t, 0), x: num(ss.x, 0), y: num(ss.y, 0), zoomEnabled: bool(ss.zoomEnabled, true) } }) } : undefined,
        derivedFrom: typeof mm.derivedFrom === 'string' ? mm.derivedFrom : undefined,
        hiddenFromBin: mm.hiddenFromBin === true || undefined
      }
    }),
    tracks: Array.isArray(o.tracks) ? o.tracks.map((t) => {
      const tt = obj(t)
      return { id: str(tt.id, uuid()), kind: oneOf(tt.kind, ['visual', 'audio', 'caption'] as const, 'visual'), name: str(tt.name, 'Track'),
        clips: arr(tt.clips).map(parseClip), isMuted: bool(tt.isMuted, false), isHidden: bool(tt.isHidden, false),
        isLocked: tt.isLocked === true || undefined }
    }) : d.tracks,
    captions: arr(o.captions).map((c) => {
      const cc = obj(c)
      return { id: str(cc.id, uuid()), words: arr(cc.words).map((w) => { const ww = obj(w); return { text: str(ww.text, ''), start: num(ww.start, 0), end: num(ww.end, 0) } }) }
    }),
    duckLevel: typeof o.duckLevel === 'number' ? o.duckLevel : undefined,
    captionStyle: oneOf(o.captionStyle, CAPTION_STYLES, 'boldPop')
  }
}

/** Drops keys whose value is undefined (Swift writes nothing for nil) and sorts keys like the Swift app's files. */
function clean(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(clean)
  if (v && typeof v === 'object') {
    const out: Json = {}
    for (const k of Object.keys(v).sort()) { const x = (v as Json)[k]; if (x !== undefined) out[k] = clean(x) }
    return out
  }
  return v
}

export function serializeProject(p: Project): string {
  return JSON.stringify(clean(p), null, 2) + '\n'
}
