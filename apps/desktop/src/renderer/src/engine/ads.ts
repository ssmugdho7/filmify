// "Make an ad": a brief (product, details, price, script, images) → a storyboard (written by an AI text model or by
// the rule-based writer) → a finished, editable timeline in one of 22 template looks, with voice-over, music that
// ducks under it, sound effects on scene changes, the brand logo and captions.
// Port of Storyboard.swift, TemplateEngine.swift and AdTemplates.swift (templates from shared/templates/ad-templates.json).
import templatesJson from '@shared/templates/ad-templates.json'
import { captionStyle, chunkCues } from './captions'
import type { AspectPreset, CaptionStyleID, CaptionWord, Clip, MediaItem, Project, RGBA, Size, TextAnimation, TransitionKind } from './model'
import { canvasSize, gradientContent, identityTransform, mediaContent, newClip, newProject, newTextLayer, newTrack, pathToFileURL, rgba, shapeContent, textContent, uuid, WHITE, BLACK } from './model'
import { estimateWordTimings, scenes as splitScenes } from './scriptToVideo'
import { logoTrackIndex } from './layers'
import type { TextModel, Tone } from './ai'

// MARK: - Brand kit

export interface BrandKit {
  name: string
  logoFile?: string | null
  /** primary, secondary, accent, dark, light */
  colors: RGBA[]
  headingFont: string
  bodyFont: string
  cta: string
  handle: string
  website: string
  phone: string
  /** Absolute path of the logo (filled in by the main process). */
  logoPath?: string | null
}
export const BRAND_ROLES = ['primary', 'secondary', 'accent', 'dark', 'light'] as const
export type BrandRole = (typeof BRAND_ROLES)[number]

export const defaultBrandKit = (): BrandKit => ({
  name: '', logoFile: null,
  colors: [rgba(0.96, 0.33, 0.2), rgba(0.98, 0.75, 0.18), rgba(0.16, 0.55, 0.98), rgba(0.07, 0.07, 0.1), rgba(1, 1, 1)],
  headingFont: 'Hind Siliguri Bold', bodyFont: 'Hind Siliguri', cta: 'Order now · এখনই অর্ডার করুন', handle: '', website: '', phone: ''
})

export function brandColor(b: BrandKit, role: BrandRole): RGBA {
  const i = BRAND_ROLES.indexOf(role)
  return b.colors[i] ?? defaultBrandKit().colors[i]
}

/** One line for end cards: "@handle · site.com · 01700…". */
export const contactLine = (b: BrandKit): string => [b.handle, b.website, b.phone].filter(Boolean).join('  ·  ')

const isBanglaText = (s: string) => /[ঀ-৿]/.test(s)

/** Brand CTAs can hold both languages separated by "·"; picks the matching half. */
export function ctaButton(cta: string, bangla: boolean): string {
  const parts = cta.split('·').map((s) => s.trim()).filter(Boolean)
  if (parts.length < 2) return cta
  return parts.find((p) => isBanglaText(p) === bangla) ?? parts[0]
}

// MARK: - Storyboard

export const SCENE_KINDS = ['hook', 'product', 'feature', 'price', 'testimonial', 'before', 'after', 'step', 'cta', 'quote', 'countdown', 'greeting', 'title', 'endCard'] as const
export type SceneKind = (typeof SCENE_KINDS)[number]
export type MusicMood = 'upbeat' | 'calm' | 'corporate' | 'cinematic'

export interface AdScene {
  kind: SceneKind
  headline: string
  subhead?: string | null
  price?: string | null
  oldPrice?: string | null
  bullets?: string[] | null
  /** Index into the user's images (cycled); null = no image in this scene. */
  imageIndex?: number | null
  /** Spoken over this scene; empty = no voice, the scene uses `seconds`. */
  voice?: string | null
  seconds?: number | null
}

export interface AdStoryboard { title: string; language: 'en' | 'bn'; musicMood: MusicMood; scenes: AdScene[] }

export interface AdBrief {
  product: string
  context: string
  script: string
  price: string
  oldPrice: string
  cta: string
  bangla: boolean
  tone: Tone
  seconds: number
  imageCount: number
}

const PRICE_RE = /(৳|Tk\.?|BDT|টাকা|\$|₹|€|£)\s?[0-9০-৯][0-9০-৯,.]*|[0-9০-৯][0-9০-৯,.]*\s?(৳|tk|taka|টাকা|BDT|\/-)/i
const PERCENT_RE = /[0-9০-৯]+\s?%\s?(off|ছাড়|discount)?/i
const CTA_WORDS = ['order', 'buy', 'shop', 'call', 'visit', 'subscribe', 'follow', 'book', 'register', 'sign up', 'download',
  'join', 'dm', 'inbox', 'অর্ডার', 'কিনুন', 'কল', 'ভিজিট', 'সাবস্ক্রাইব', 'ফলো', 'বুক', 'রেজিস্টার', 'ডাউনলোড', 'যোগ দিন', 'ইনবক্স', 'মেসেজ']

const firstMatch = (re: RegExp, s: string) => s.match(re)?.[0].replace(/^[\s.,]+|[\s.,]+$/g, '')
export const isCTA = (s: string) => { const l = s.toLowerCase(); return CTA_WORDS.some((w) => l.includes(w)) }

/** Short on-screen version of a spoken sentence (the voice keeps the full sentence). */
export function headlineFrom(sentence: string, maxWords = 7): string {
  const s = sentence.trim().replace(/[.।!,;:]+$/, '')
  const words = s.split(/\s+/).filter(Boolean)
  return words.length <= maxWords ? s : words.slice(0, maxWords).join(' ') + '…'
}

export function sentences(text: string): string[] {
  return splitScenes(text).flatMap((para) => {
    const out: string[] = []
    let cur = ''
    for (const ch of para) { cur += ch; if ('.!?।'.includes(ch)) { out.push(cur); cur = '' } }
    out.push(cur)
    return out.map((s) => s.trim()).filter(Boolean)
  })
}

/** Writes a storyboard without any AI (always available). */
export function ruleBasedStoryboard(b: AdBrief): AdStoryboard {
  const bn = b.bangla
  const T = (en: string, bnText: string) => (bn ? bnText : en)
  const product = b.product.trim() || T('Our product', 'আমাদের পণ্য')
  const cta = b.cta.trim() || T('Order now', 'এখনই অর্ডার করুন')
  const stop = bn ? '।' : '.'
  const scenes: AdScene[] = []
  let img = 0
  const nextImage = () => (b.imageCount > 0 ? img++ % b.imageCount : null)

  if (b.script.trim()) {
    const lines = sentences(b.script)
    lines.forEach((line, i) => {
      const price = firstMatch(PRICE_RE, line) ?? firstMatch(PERCENT_RE, line)
      const s: AdScene = { kind: 'feature', headline: headlineFrom(line), voice: line }
      if (i === 0) { s.kind = 'hook'; s.imageIndex = nextImage() }
      else if (i === lines.length - 1 && (isCTA(line) || lines.length > 2)) { s.kind = 'cta'; s.headline = isCTA(line) ? headlineFrom(line, 5) : cta }
      else if (price) { s.kind = 'price'; s.price = price; s.headline = product; s.imageIndex = nextImage() }
      else { s.kind = i === 1 ? 'product' : 'feature'; s.imageIndex = nextImage() }
      scenes.push(s)
    })
    if (!scenes.some((s) => s.kind === 'cta')) scenes.push({ kind: 'cta', headline: cta, seconds: 2.5 })
  } else {
    const points = b.context.split(/[\n,;।.•]/).map((s) => s.trim()).filter((s) => [...s].length > 2)
    const maxFeatures = Math.max(1, Math.min(3, Math.floor((b.seconds - 10) / 5)))
    scenes.push({
      kind: 'hook', headline: T(`Meet ${product}`, `নতুন এসেছে ${product}`),
      subhead: points[0] ? headlineFrom(points[0], 8) : null, imageIndex: nextImage(),
      voice: T(`Meet ${product}.`, `চলে এসেছে ${product}।`) + (points[0] ? ` ${points[0]}${stop}` : '')
    })
    for (const p of points.slice(1, 1 + maxFeatures)) scenes.push({ kind: 'feature', headline: headlineFrom(p, 6), imageIndex: nextImage(), voice: p + stop })
    if (b.price.trim()) {
      const line = b.oldPrice.trim() ? T(`Was ${b.oldPrice}, now only ${b.price}.`, `আগে ছিল ${b.oldPrice}, এখন মাত্র ${b.price}।`) : T(`Now only ${b.price}.`, `এখন মাত্র ${b.price}।`)
      scenes.push({ kind: 'price', headline: product, price: b.price, oldPrice: b.oldPrice.trim() || null, imageIndex: nextImage(), voice: line })
    }
    scenes.push({ kind: 'cta', headline: cta, voice: cta + (bn ? '।' : '!') })
  }
  const musicMood: MusicMood = b.tone === 'storytelling' ? 'cinematic' : b.tone === 'educational' ? 'corporate' : 'upbeat'
  return { title: product, language: bn ? 'bn' : 'en', musicMood, scenes }
}

export const STORYBOARD_SCHEMA = `{"title": string, "language": "en"|"bn", "musicMood": "upbeat"|"calm"|"corporate"|"cinematic",
 "scenes": [{"kind": one of ${JSON.stringify(SCENE_KINDS)},
             "headline": string (max 7 words, shown big on screen),
             "subhead": string|null (max 10 words), "price": string|null, "oldPrice": string|null,
             "bullets": [string]|null (max 3, max 5 words each),
             "imageIndex": integer|null (0-based index of the user's images to show),
             "voice": string (one or two spoken sentences for this scene),
             "seconds": number|null}]}`

export function storyboardPrompt(b: AdBrief): string {
  const lang = b.bangla ? 'Bangla (বাংলা), natural Bangladeshi spoken style' : 'English'
  return [
    `Write a ${b.seconds}-second ${b.tone} video ad storyboard in ${lang}.`,
    `Product or brand: ${b.product}`,
    `Details: ${b.context}`,
    b.price ? `Price: ${b.price}${b.oldPrice ? ` (was ${b.oldPrice})` : ''}` : '',
    `Call to action: ${b.cta || 'choose a fitting one'}`,
    `The user has ${b.imageCount} product image(s)${b.imageCount > 0 ? `; use imageIndex 0...${b.imageCount - 1}` : '; set imageIndex to null'}.`,
    b.script ? `Use exactly this script for the voice lines, split into scenes:\n${b.script}` : '',
    'Start with a hook, end with a "cta" scene. 4 to 8 scenes. Only claims supported by the details above.',
    'Reply with JSON only, matching:',
    STORYBOARD_SCHEMA
  ].filter(Boolean).join('\n')
}

export class StoryboardError extends Error {}

/** Pulls the JSON object out of a reply (models sometimes wrap it in ``` fences) and checks it. */
export function parseStoryboard(raw: string, imageCount: number): AdStoryboard {
  const a = raw.indexOf('{'), z = raw.lastIndexOf('}')
  if (a < 0 || z < a) throw new StoryboardError('no JSON')
  let s: AdStoryboard
  try { s = JSON.parse(raw.slice(a, z + 1)) } catch { throw new StoryboardError('JSON did not parse') }
  if (!s || !Array.isArray(s.scenes)) throw new StoryboardError('JSON did not match the schema')
  if (!s.scenes.length) throw new StoryboardError('no scenes')
  if (s.scenes.length > 12) throw new StoryboardError('too many scenes')
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  const scenes: AdScene[] = []
  for (const sc of s.scenes) {
    if (!sc || typeof sc !== 'object') continue
    const headline = headlineFrom(String(sc.headline ?? ''), 9)
    if (!headline) continue
    const kind = (SCENE_KINDS as readonly string[]).includes(sc.kind) ? sc.kind : 'feature'
    const i = typeof sc.imageIndex === 'number' && Number.isFinite(sc.imageIndex) ? Math.abs(Math.trunc(sc.imageIndex)) : null
    const sec = typeof sc.seconds === 'number' && Number.isFinite(sc.seconds) ? Math.min(Math.max(sc.seconds, 1), 15) : null
    scenes.push({
      kind, headline, subhead: str(sc.subhead), price: str(sc.price), oldPrice: str(sc.oldPrice),
      bullets: Array.isArray(sc.bullets) ? sc.bullets.filter((x) => typeof x === 'string' && x.trim()).slice(0, 3) : null,
      imageIndex: i !== null && imageCount > 0 ? i % imageCount : null, voice: str(sc.voice), seconds: sec
    })
  }
  if (!scenes.length) throw new StoryboardError('empty headlines')
  const moods: MusicMood[] = ['upbeat', 'calm', 'corporate', 'cinematic']
  return {
    title: String(s.title ?? '').trim() || 'Ad', language: s.language === 'bn' ? 'bn' : 'en',
    musicMood: moods.includes(s.musicMood) ? s.musicMood : 'upbeat', scenes
  }
}

export async function aiStoryboard(m: TextModel, b: AdBrief): Promise<AdStoryboard> {
  const compact = [
    `${b.bangla ? 'Bangla' : 'English'} · ${b.seconds}s · ${b.tone} · ${b.product}`,
    b.context, b.price && `Price: ${b.price}`, b.oldPrice && `Was: ${b.oldPrice}`, b.cta && `Action: ${b.cta}`,
    b.script && `Preserve spoken script: ${b.script}`, `Media count: ${b.imageCount}`
  ].filter(Boolean).join('\n')
  const raw = m.tokenSaver
    ? await m.complete(
      'Write 4–6 short scenes using supplied claims. JSON only: {title,language,musicMood,scenes:[{kind,headline,voice,imageIndex,price,oldPrice}]}. Start with hook, end with cta. Use null or zero-based imageIndex. Music: upbeat, calm, corporate or cinematic.',
      compact,
      Math.min(3000, Math.max(b.bangla ? 1200 : 780, Math.ceil(b.script.trim().split(/\s+/).length * (b.bangla ? 6.5 : 2)) + 250))
    )
    : await m.complete('You are a direct-response video ad writer. Reply with one JSON object and nothing else.', storyboardPrompt(b), 3000)
  return parseStoryboard(raw, b.imageCount)
}

// MARK: - Templates

export type AdCategory = 'sell' | 'social' | 'youtube' | 'business' | 'festival'
export type AdBackground = { type: 'brandGradient' | 'dark' | 'light' | 'warm' | 'image' } | { type: 'colors'; colors: RGBA[] }

export interface AdTemplate {
  id: string
  titleKey: string
  category: AdCategory
  background: AdBackground
  headlineAnimation: TextAnimation
  subAnimation: TextAnimation
  transition: TransitionKind
  sceneSfx: string | null
  musicMood: MusicMood
  uppercase: boolean
  captions: boolean
  captionStyle: CaptionStyleID
  accentBlob: boolean
  visualizer: boolean
  sample: { en: AdScene[]; bn: AdScene[] }
}

export const AD_TEMPLATES = templatesJson as unknown as AdTemplate[]
export const AD_CATEGORIES: AdCategory[] = ['sell', 'social', 'business', 'youtube', 'festival']
export const adTemplate = (id: string): AdTemplate => AD_TEMPLATES.find((t) => t.id === id) ?? AD_TEMPLATES[0]

export const sampleStoryboard = (t: AdTemplate, bangla: boolean): AdStoryboard =>
  ({ title: t.id, language: bangla ? 'bn' : 'en', musicMood: t.musicMood, scenes: structuredClone(bangla ? t.sample.bn : t.sample.en) })

// MARK: - Building the timeline

/** A bundled sound file and its length. */
export interface SoundFile { path: string; seconds: number }

export interface AdRequest {
  storyboard: AdStoryboard
  template: AdTemplate
  brand: BrandKit
  aspect: AspectPreset
  /** The user's pictures, already in a MediaItem form (kind 'image' or 'video'). */
  images: MediaItem[]
  /** Pixel size of each picture, for fitting it into its box. */
  sizes: Map<string, Size>
  /** Speaks one line and returns the audio file path; null = no generated voice. */
  speak: ((text: string) => Promise<string>) | null
  /** The user's own voice-over for the whole ad (overrides `speak`). */
  recordedVoice?: MediaItem | null
  /** Bundled sounds: music bed for a mood and a sound effect by id (path + length), or null when missing. */
  musicBed: (mood: MusicMood) => SoundFile | null | Promise<SoundFile | null>
  sfx: (id: string) => SoundFile | null | Promise<SoundFile | null>
  /** The user's music; undefined uses the template's music bed; `useMusic = false` for none. */
  music?: MediaItem | null
  useMusic: boolean
  captions?: boolean
  /** Length of an audio file in seconds. */
  durationOf: (path: string) => Promise<number | undefined>
  /** Exact timeline duration for content presets. Narration stays intact or the build reports that it cannot fit. */
  targetSeconds?: number
  /** Keep a content cut within its format while limiting holds after each spoken or readable beat. */
  contentPacing?: { minimum: number; holdSeconds: number }
  /** Two independent system voice jobs at most. Cloud calls still run one at a time. */
  parallelVoices?: boolean
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

interface Layout { W: number; H: number; portrait: boolean; landscape: boolean; k: number; safeBottom: number }
const layout = (s: Size): Layout => ({
  W: s.width, H: s.height, portrait: s.height > s.width * 1.15, landscape: s.width > s.height * 1.15,
  k: Math.min(s.width, s.height) / 1080, safeBottom: s.height > s.width * 1.15 ? 0.7 : 0.9
})

export function defaultSeconds(s: AdScene): number {
  switch (s.kind) {
    case 'countdown': return 1
    case 'endCard': case 'greeting': case 'quote': return 4
    case 'feature': return s.bullets?.length ? 3.5 : 3
    default: return 3
  }
}

export function backgroundColors(t: AdTemplate, b: BrandKit): RGBA[] {
  switch (t.background.type) {
    case 'brandGradient': return [brandColor(b, 'dark'), brandColor(b, 'primary')]
    case 'dark': return [rgba(0.05, 0.05, 0.08), rgba(0.14, 0.12, 0.2)]
    case 'light': return [rgba(0.97, 0.96, 0.94), rgba(0.88, 0.9, 0.95)]
    case 'warm': return [rgba(0.35, 0.12, 0.08), rgba(0.85, 0.45, 0.2)]
    case 'colors': return t.background.colors
    case 'image': return [rgba(0.05, 0.05, 0.07), rgba(0.1, 0.1, 0.12)]
  }
}

const tf = (x = 0.5, y = 0.5, scale = 1, rotation = 0) => ({ x, y, scale, rotation, opacity: 1 })
const kf = (time: number, transform: ReturnType<typeof tf>, easing: 'linear' | 'easeInOut' = 'easeInOut') => ({ id: uuid(), time, transform, easing })

interface TextOpts { x?: number; y: number; wrap?: number; box?: RGBA; stroke?: RGBA; start: number; end: number }
function textClip(text: string, L: Layout, size: number, color: RGBA, anim: TextAnimation, font: string, o: TextOpts): Clip {
  const layer = newTextLayer(text, {
    fontName: font, fontSize: size * L.k, color, animation: anim, background: o.box, wrap: o.wrap ?? (L.landscape ? 0.8 : 0.86),
    ...(o.stroke ? { stroke: o.stroke, strokeWidth: 5 * L.k } : {})
  })
  const c = newClip(textContent(layer), o.start, Math.max(o.end - o.start, 0.2), { baseTransform: tf(o.x ?? 0.5, o.y) })
  c.fadeOut = Math.min(0.25, c.duration / 3)
  return c
}

/** Half the height of a wrapped headline as a fraction of the canvas height (estimated from its length). */
export function textHalfHeight(text: string, size: number, wrap: number, L: Layout): number {
  const px = size * L.k
  const lines = Math.max(1, Math.ceil(([...text].length * px * 0.55) / (wrap * L.W)))
  return (lines * px * 1.45) / 2 / L.H
}

/** Scale for a media clip so the picture (which the renderer first fits to the canvas) fills `box` at most. */
export function fitScale(img: Size | undefined, canvas: Size, box: { w: number; h: number }): number {
  if (!img || img.width <= 0 || img.height <= 0) return 0.5
  const fit = Math.min(canvas.width / img.width, canvas.height / img.height)
  const want = Math.min((box.w * canvas.width) / img.width, (box.h * canvas.height) / img.height)
  return want / fit
}

function addScene(p: Project, L: Layout, ti: { img: number; text: number }, tpl: AdTemplate, brand: BrandKit, scene: AdScene,
  image: MediaItem | null, sizes: Map<string, Size>, bangla: boolean, title: string, start: number, length: number, limitFootage = false): void {
  const end = start + length
  const light = tpl.background.type === 'light'
  const photoBg = tpl.background.type === 'image'
  const ink = light ? brandColor(brand, 'dark') : { ...WHITE }
  const accent = brandColor(brand, 'secondary')
  const head = brand.headingFont, body = brand.bodyFont
  const up = (s: string) => (tpl.uppercase && !bangla ? s.toUpperCase() : s)

  // Image placement: beside the text in landscape, above it otherwise.
  const showImage = !!image && !photoBg
  const box = L.landscape ? { x: 0.27, y: 0.52, w: 0.44, h: 0.7 } : L.portrait ? { x: 0.5, y: 0.42, w: 0.7, h: 0.3 } : { x: 0.5, y: 0.45, w: 0.6, h: 0.5 }
  const imgScale = image ? fitScale(sizes.get(image.id), { width: L.W, height: L.H }, box) : 0.5
  const textX = L.landscape && showImage ? 0.69 : 0.5
  const wrap = L.landscape && showImage ? (limitFootage ? 0.47 : 0.52) : L.portrait && limitFootage ? 0.78 : undefined
  const ys = showImage
    ? (L.landscape ? { head: 0.3, sub: 0.47, extra: 0.66 } : L.portrait ? { head: 0.17, sub: 0.63, extra: 0.67 } : { head: 0.1, sub: 0.78, extra: 0.86 })
    : (L.portrait ? { head: 0.36, sub: 0.48, extra: 0.58 } : { head: 0.36, sub: 0.52, extra: 0.66 })

  if (photoBg) {
    const shade = newClip(gradientContent({ colors: [rgba(0, 0, 0, 0.75), rgba(0, 0, 0, 0)], angle: 90, drift: 0 }), start, length)
    shade.transitionIn = 'crossfade'; shade.transitionDuration = 0.3
    p.tracks[ti.img].clips.push(shade)
  }
  if (showImage && image) {
    if (tpl.accentBlob) {
      const d = Math.min(box.w * L.W, box.h * L.H) * 1.15
      const blob = newClip(shapeContent({ kind: 'circle', size: { width: d, height: d }, fill: { ...accent, a: 0.35 }, strokeWidth: 0 }), start, length,
        { baseTransform: tf(box.x, box.y), transitionIn: 'zoomIn', transitionDuration: 0.5 })
      p.tracks[ti.img].clips.push(blob)
    }
    const footage = limitFootage && image.kind === 'video'
    const delay = limitFootage ? 0 : 0.1
    const span = footage ? Math.min(length - delay, image.duration) : length - delay
    const c = newClip(mediaContent(image.id), start + delay, span, {
      ...(footage ? { volume: 0 } : {}),
      keyframes: [kf(0, tf(box.x, box.y, imgScale)), kf(length, tf(box.x, box.y - 0.01, imgScale * 1.08), 'linear')],
      transitionIn: limitFootage ? 'none' : scene.kind === 'after' ? 'wipeRight' : 'bounceIn',
      transitionDuration: 0.55, fadeOut: limitFootage ? Math.min(0.2, span / 3) : 0.2
    })
    c.baseTransform = tf(box.x, box.y, imgScale)
    p.tracks[ti.img].clips.push(c)
  }
  if (limitFootage && !showImage && scene.kind !== 'hook') {
    const frame = newClip(shapeContent({
      kind: 'roundedRect',
      size: { width: L.W * (L.portrait ? 0.87 : 0.86), height: L.H * (L.portrait ? 0.4 : 0.52) },
      fill: rgba(0, 0, 0, 0.18), stroke: rgba(1, 1, 1, 0.14), strokeWidth: 2 * L.k
    }), start, length, { baseTransform: tf(0.5, L.portrait ? 0.4 : 0.45) })
    p.tracks[ti.img].clips.push(frame)
  }

  const clips: Clip[] = []
  const withPicture = limitFootage && showImage && scene.kind === 'endCard'
  switch (withPicture || (scene.kind === 'countdown' && [...scene.headline].length > 3) ? 'feature' : scene.kind) {
    case 'countdown':
      clips.push(textClip(scene.headline, L, 420, accent, 'slam', head, { y: 0.45, start, end }))
      break
    case 'price': {
      const hasOld = !!scene.oldPrice
      const oldY = showImage && L.portrait ? 0.615 : ys.sub - 0.06
      const priceY = showImage && L.portrait ? (hasOld ? 0.675 : 0.65) : ys.sub + 0.04
      clips.push(textClip(up(scene.headline), L, 84, ink, tpl.subAnimation, head, { x: textX, y: ys.head, wrap, start, end }))
      if (scene.oldPrice) {
        clips.push(textClip(scene.oldPrice, L, 64, { ...ink, a: 0.55 }, 'fadeUp', body, { x: textX, y: oldY, wrap, start: start + 0.3, end }))
        const slash = newClip(shapeContent({ kind: 'line', size: { width: 260 * L.k, height: 20 }, fill: rgba(0.95, 0.2, 0.2), strokeWidth: 0 }), start + 0.6, length - 0.6,
          { baseTransform: tf(textX, oldY, 1, -0.12), transitionIn: 'wipeRight', transitionDuration: 0.3 })
        clips.push(slash)
      }
      if (scene.price) clips.push(textClip(scene.price, L, 150, accent, 'slam', head, { x: textX, y: priceY, wrap, stroke: light ? undefined : { ...BLACK }, start: start + 0.5, end }))
      break
    }
    case 'cta': case 'endCard': {
      const y = 0.45
      const label = scene.kind === 'cta' ? (brand.cta.trim() ? ctaButton(brand.cta, bangla) : scene.headline) : null
      // When the button already says the headline, the headline shows the brand or product name instead.
      const headline = label && label === scene.headline ? (brand.name.trim() || title) : scene.headline
      const size = limitFootage ? 88 : 110
      clips.push(textClip(up(headline), L, size, ink, tpl.headlineAnimation, head, { y: y - 0.1, wrap, start, end }))
      if (scene.subhead) {
        const detailY = limitFootage ? y - 0.06 + textHalfHeight(up(headline), size, wrap ?? 0.8, L) : y + 0.02
        clips.push(textClip(scene.subhead, L, 52, ink, tpl.subAnimation, body, { y: detailY, wrap, start: start + 0.35, end }))
      }
      if (label) {
        clips.push(textClip(label, L, 64, brandColor(brand, 'light'), 'bounce', head, { y: y + 0.12, box: brandColor(brand, 'accent'), start: start + 0.6, end }))
      }
      break
    }
    case 'testimonial': case 'quote':
      clips.push(textClip(scene.headline, L, 92, ink, tpl.headlineAnimation, tpl.headlineAnimation === 'typewriter' ? body : head, { y: 0.42, wrap: 0.8, start, end }))
      if (scene.subhead) clips.push(textClip(scene.subhead, L, 50, accent, 'fadeUp', body, { y: 0.56, start: start + 0.8, end }))
      if (scene.kind === 'testimonial') clips.push(textClip('★★★★★', L, 70, rgba(1, 0.8, 0.1), 'popIn', 'Hind Siliguri Bold', { y: 0.3, start: start + 0.2, end }))
      break
    default: {
      const headY = photoBg ? (L.portrait ? 0.6 : scene.bullets?.length ? 0.6 : 0.72) : ys.head
      if (tpl.id === 'lower-thirds') {
        const x = L.landscape ? 0.3 : 0.5
        clips.push(textClip(scene.headline, L, 64, { ...WHITE }, 'slideIn', head, { x, y: L.portrait ? 0.62 : 0.8, wrap: 0.5, box: brandColor(brand, 'primary'), start: start + 0.3, end }))
        if (scene.subhead) clips.push(textClip(scene.subhead, L, 44, brandColor(brand, 'dark'), 'slideIn', body, { x, y: L.portrait ? 0.67 : 0.87, wrap: 0.5, box: brandColor(brand, 'light'), start: start + 0.5, end }))
        break
      }
      const size = limitFootage
        ? scene.kind === 'hook' ? 108 : 88
        : scene.kind === 'hook' || scene.kind === 'title' || scene.kind === 'greeting' ? 120 : 96
      const tag = scene.kind === 'before' ? rgba(0.85, 0.2, 0.2) : scene.kind === 'after' ? rgba(0.1, 0.65, 0.3) : undefined
      const animation = limitFootage && scene.kind === 'hook' ? 'none' : tpl.headlineAnimation
      clips.push(textClip(up(scene.headline), L, size, ink, animation, head, { x: textX, y: headY, wrap, box: tag, stroke: photoBg ? { ...BLACK } : undefined, start, end }))
      // Below the headline, however many lines it wraps to.
      const below = headY + textHalfHeight(up(scene.headline), size, wrap ?? (L.landscape ? 0.8 : 0.86), L)
      if (!showImage && !photoBg && !tag) {
        // Accent bar under the headline so text-only scenes still feel designed.
        const bar = newClip(shapeContent({ kind: 'roundedRect', size: { width: 180 * L.k, height: 16 * L.k }, fill: accent, strokeWidth: 0 }), start + 0.25, length - 0.25,
          { baseTransform: tf(textX, below + 0.02), transitionIn: 'wipeRight', transitionDuration: 0.4 })
        clips.push(bar)
      }
      if (scene.subhead) {
        const y = photoBg ? Math.max(headY + 0.08, below + 0.04) : showImage ? ys.sub : Math.max(ys.sub + 0.03, below + 0.07)
        const reveal = limitFootage && scene.kind !== 'hook' ? Math.min(length * 0.45, 2.4) : 0.4
        clips.push(textClip(scene.subhead, L, limitFootage ? 46 : 56, photoBg ? { ...WHITE } : ink, tpl.subAnimation, body, { x: textX, y, wrap, start: start + reveal, end }))
      }
    }
  }
  // Bullet points appear one by one.
  ;(scene.bullets ?? []).slice(0, 3).forEach((b, k) => {
    const first = photoBg ? (L.portrait ? 0.71 : 0.74) : showImage ? ys.extra : ys.sub + 0.06
    const y = first + k * (L.portrait ? 0.045 : 0.075)
    clips.push(textClip('✓  ' + b, L, 52, ink, 'slideIn', body, { x: textX, y: Math.min(y, L.safeBottom), wrap, start: start + 0.5 + k * 0.35, end }))
  })
  p.tracks[ti.text].clips.push(...clips)
}

const audioItem = (path: string, duration: number): MediaItem => ({ id: uuid(), url: pathToFileURL(path), kind: 'audio', duration })

export class SceneDurationError extends Error {
  constructor(readonly minimumSeconds: number) { super(`The narration needs at least ${minimumSeconds} seconds.`) }
}

export class SparseContentError extends Error {
  constructor(readonly fittedSeconds: number, readonly requiredSeconds: number) {
    super(`This material fits about ${fittedSeconds}s. The selected format starts at ${requiredSeconds}s.`)
  }
}

export function fitSceneLengths(weights: number[], minimums: number[], target: number): number[] {
  const minimum = minimums.reduce((sum, value) => sum + value, 0)
  if (minimum - target > 1e-6) throw new SceneDurationError(Math.ceil(minimum))
  const extra = Math.max(0, target - minimum)
  const totalWeight = weights.reduce((sum, value) => sum + value, 0)
  const fitted = minimums.map((value, index) => value + extra * weights[index] / totalWeight)
  // Put the rounding remainder in the last scene.
  const last = fitted.length - 1
  fitted[last] = target - fitted.slice(0, last).reduce((sum, value) => sum + value, 0)
  return fitted
}

export async function buildAd(req: AdRequest): Promise<Project> {
  const sb = req.storyboard, tpl = req.template, brand = req.brand
  const bangla = sb.language === 'bn'
  const p = newProject()
  p.name = sb.title
  p.aspect = req.aspect
  // Tracks: background, pictures, music (from newProject), then Text, Voice, SFX.
  p.tracks.splice(p.tracks.findIndex((t) => t.kind === 'caption'), 0, newTrack('visual', 'Text'), newTrack('audio', 'Voice'), newTrack('audio', 'SFX'))
  const idx = (name: string) => p.tracks.findIndex((t) => t.name === name)
  const ti = { bg: 0, img: 1, music: idx('Music'), text: idx('Text'), voice: idx('Voice'), sfx: idx('SFX') }
  const L = layout(canvasSize(p))
  p.media.push(...req.images)

  // 1. Voice: one line per scene, or the user's recording spread over the scenes.
  const sceneVoice: (MediaItem | null)[] = sb.scenes.map(() => null)
  const recorded = req.recordedVoice ?? null
  const target = req.targetSeconds
  let minimumLength = sb.scenes.length * 1.2
  const checkDuration = () => {
    if (target !== undefined && minimumLength - target > 1e-6) throw new SceneDurationError(Math.ceil(minimumLength))
  }
  checkDuration()
  const speak = req.speak
  if (!recorded && speak) {
    const batchSize = req.parallelVoices ? 2 : 1
    for (let start = 0; start < sb.scenes.length; start += batchSize) {
      req.signal?.throwIfAborted()
      const batch = await Promise.allSettled(sb.scenes.slice(start, start + batchSize).map(async (scene) => {
        const line = scene.voice?.trim()
        if (!line) return null
        const path = await speak(line)
        const d = await req.durationOf(path)
        if (!d) throw new Error('The voice-over file could not be read.')
        return audioItem(path, d)
      }))
      req.signal?.throwIfAborted()
      for (const [index, result] of batch.entries()) {
        if (result.status === 'rejected') throw result.reason
        const item = result.value
        sceneVoice[start + index] = item
        if (item) minimumLength += Math.max(0, item.duration + 0.28 - 1.2)
      }
      checkDuration()
      req.onProgress?.((0.8 * (start + batch.length)) / sb.scenes.length)
    }
  }

  // 2. Scene lengths: as long as the voice line (or the scene's own seconds).
  let lengths = sb.scenes.map((s, i) => {
    const base = s.seconds ?? defaultSeconds(s)
    const v = sceneVoice[i]
    return v ? Math.max(v.duration + 0.5, Math.min(base, v.duration + 1.5), 1.2) : base
  })
  if (recorded) {
    // Share the recording among scenes by how much each scene says.
    const weights = sb.scenes.map((s) => Math.max([...(s.voice || s.headline)].length, 8))
    const total = weights.reduce((a, b) => a + b, 0), span = recorded.duration + 0.6
    lengths = weights.map((w) => Math.max((span * w) / total, 1.2))
  }

  const timed = target !== undefined
  if (timed) {
    const pace = req.contentPacing
    const minimums = sceneVoice.map((item, i) => item
      ? Math.max(1.2, item.duration + 0.28)
      : pace ? lengths[i] : 1.2)
    if (pace) {
      const holds = sb.scenes.map((scene, i) => {
        const media = scene.imageIndex == null ? null : req.images[scene.imageIndex]
        // Give a real shot time to be seen. A still title card only earns the normal pacing allowance.
        const footage = media?.kind === 'video' ? Math.max(0, media.duration - minimums[i]) : 0
        const extra = Math.min(footage, pace.holdSeconds)
        return i === 0 && sb.scenes.length > 1 ? Math.min(0.65, pace.holdSeconds) : pace.holdSeconds + extra
      })
      const supported = minimums.reduce((sum, value, i) => sum + value + holds[i], 0)
      const fitted = Math.min(target, supported)
      if (fitted < pace.minimum) throw new SparseContentError(Math.floor(fitted), pace.minimum)
      lengths = fitSceneLengths(holds, minimums, fitted)
    } else {
      lengths = fitSceneLengths(lengths, minimums, target)
    }
  }

  // 3. Scenes.
  let t = 0
  const words: CaptionWord[][] = []
  const sfx = tpl.sceneSfx ? await req.sfx(tpl.sceneSfx) : null
  for (const [i, scene] of sb.scenes.entries()) {
    const len = lengths[i]
    const image = scene.imageIndex != null && req.images.length ? req.images[scene.imageIndex % req.images.length] : null
    // Background.
    let bg: Clip
    if (tpl.background.type === 'image' && image) {
      // Full-bleed photo with a slow push-in, darkened so text reads.
      bg = newClip(mediaContent(image.id), t, len, { keyframes: [kf(0, tf(0.5, 0.5, 1.35)), kf(len, tf(0.5, 0.5, 1.5), 'linear')] })
      bg.baseTransform = tf(0.5, 0.5, 1.35)
      bg.color.brightness = -0.12
    } else {
      const colors = backgroundColors(tpl, brand).slice()
      if (scene.kind === 'after' || scene.kind === 'cta' || (timed && scene.kind === 'endCard')) colors.reverse()
      bg = newClip(gradientContent({ colors, angle: 100 + (Math.trunc(t * 37) % 60), drift: 5 }), t, len)
    }
    bg.transitionIn = i === 0 ? 'crossfade' : tpl.transition
    bg.transitionDuration = 0.45
    p.tracks[ti.bg].clips.push(bg)
    addScene(p, L, ti, tpl, brand, scene, image, req.sizes, bangla, sb.title, t, len, timed)

    const v = sceneVoice[i]
    if (v) {
      p.media.push(v)
      p.tracks[ti.voice].clips.push(newClip(mediaContent(v.id), t + 0.15, v.duration))
      words.push(estimateWordTimings(scene.voice ?? '', t + 0.15, v.duration))
    } else if ((recorded || timed) && scene.voice?.trim()) {
      words.push(estimateWordTimings(scene.voice, t, len))
    }
    if (i > 0 && sfx) {
      const item = audioItem(sfx.path, sfx.seconds)
      p.media.push(item)
      p.tracks[ti.sfx].clips.push(newClip(mediaContent(item.id), Math.max(t - 0.1, 0), sfx.seconds, { volume: 0.5 }))
    }
    t += len
  }
  const total = t
  if (recorded) {
    p.media.push(recorded)
    p.tracks[ti.voice].clips.push(newClip(mediaContent(recorded.id), 0.3, recorded.duration))
  }

  // 4. Logo for the whole ad, and the contact line on the last scene.
  if (brand.logoPath) {
    const item: MediaItem = { id: uuid(), url: pathToFileURL(brand.logoPath), kind: 'image', duration: 5 }
    p.media.push(item)
    p.tracks[logoTrackIndex(p)].clips.push(newClip({ logo: { _0: { mediaID: item.id, corner: L.portrait ? 'topLeft' : 'topRight', size: 0.13, margin: 0.04, opacity: 1, intro: 'pop', outro: 'fade' } } }, 0, total))
  }
  const contact = contactLine(brand)
  const last = sb.scenes[sb.scenes.length - 1]
  if (contact && last && (last.kind === 'cta' || last.kind === 'endCard')) {
    const c = textClip(contact, L, 40, brandColor(brand, 'light'), 'fadeUp', brand.bodyFont, { y: L.portrait ? 0.66 : 0.88, start: total - lengths[lengths.length - 1] + 0.8, end: total })
    c.baseTransform.opacity = 0.9
    p.tracks[idx('Text')].clips.push(c)
  }

  // 5. Music bed under everything, ducked while the voice speaks.
  if (req.useMusic) {
    let music = req.music ?? null
    if (!music) {
      const bed = await req.musicBed(sb.musicMood)
      if (bed) music = audioItem(bed.path, bed.seconds)
    }
    if (music) {
      p.media.push(music)
      const hasVoice = sceneVoice.some(Boolean) || !!recorded
      // Loop the bed when the ad is longer than the file.
      for (let s = 0; s < total - 0.05; s += music.duration) {
        const d = Math.min(music.duration, total - s)
        p.tracks[idx('Music')].clips.push(newClip(mediaContent(music.id), s, d, {
          volume: hasVoice ? 0.8 : 0.9, fadeIn: s === 0 ? 0.4 : 0, fadeOut: s + d >= total - 0.05 ? Math.min(1.5, d / 2) : 0
        }))
      }
      p.duckLevel = 0.22
      if (tpl.visualizer) {
        const source = recorded ?? sceneVoice.find(Boolean) ?? music
        const viz = newClip({ visualizer: { _0: { audioID: source.id, style: 'wave', color: brandColor(brand, 'secondary') } } }, 0, total)
        viz.baseTransform = { ...identityTransform(), y: L.portrait ? 0.55 : 0.62 }
        p.tracks[ti.img].clips.push(viz)
      }
    }
  }

  // 6. Captions from the voice lines (timings estimated; Auto Caption can refine them).
  // Chunked scene by scene so a caption line never runs into the next scene.
  if ((req.captions ?? tpl.captions) && words.some((w) => w.length)) {
    p.captionStyle = tpl.captionStyle
    p.captions = words.flatMap((w) => chunkCues(w, captionStyle(tpl.captionStyle).maxWordsPerLine))
  }
  req.onProgress?.(1)
  return p
}
