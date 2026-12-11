// Draws one frame of a project with Canvas 2D. Shared by the preview, MP4 export and PNG/JPG frame export, so what
// you see is what you export. Mirrors the macOS app's FrameRenderer: same positions, sizes and text animations.
import { drawInk } from './ink'
import { applyChromaKey } from './chroma'
import { applyCursorFX } from './cursorfx'
import { drawWithTransition } from './transitions'
import { bandsAt, drawCarousel, drawLogo, drawVisualizer, type AudioLevels } from './effects'
import type { Clip, ColorAdjust, GradientLayer, MediaItem, Project, ShapeLayer, TextAnimation, TextLayer, Transform } from './model'
import { canvasSize, contentKind, contentValue, transitionLength } from './model'
import { ease, sourceTime, stackedClips, transformAt } from './timing'
import { cssFont } from './fonts'
import { activeCue, captionStyle, drawCaption } from './captions'

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Drawable = (HTMLCanvasElement | OffscreenCanvas | HTMLImageElement | HTMLVideoElement | ImageBitmap | VideoFrame) & object

export function drawableSize(d: Drawable): { width: number; height: number } {
  if (typeof HTMLVideoElement !== 'undefined' && d instanceof HTMLVideoElement) return { width: d.videoWidth, height: d.videoHeight }
  if (typeof HTMLImageElement !== 'undefined' && d instanceof HTMLImageElement) return { width: d.naturalWidth, height: d.naturalHeight }
  if (typeof VideoFrame !== 'undefined' && d instanceof VideoFrame) return { width: d.displayWidth, height: d.displayHeight }
  const c = d as { width: number; height: number }
  return { width: c.width, height: c.height }
}

/** Pictures the renderer needs that must be loaded or decoded first. */
export interface FrameSources {
  /** The video frame a media clip shows now (already decoded at the right source time). */
  videoFrame(clip: Clip): Drawable | undefined
  /** A picture by media id; animated GIF/WebP/APNG show the frame at `time` seconds into the clip. */
  image(item: MediaItem, time?: number): Drawable | undefined
  /** The spectrum of an audio file, for visualizers. */
  levels?(audioID: string): AudioLevels | undefined
}

export const noSources: FrameSources = { videoFrame: () => undefined, image: () => undefined }

const makeCanvas = (w: number, h: number): OffscreenCanvas => new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))
const css = (c: { r: number; g: number; b: number; a: number }) =>
  `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})`

/** Approximations of the macOS app's Core Image looks, as CSS filters. */
const LOOK_FILTERS: Record<string, string> = {
  CIPhotoEffectChrome: 'saturate(1.35) contrast(1.1)',
  CIPhotoEffectFade: 'saturate(0.65) contrast(0.9) brightness(1.06)',
  CIPhotoEffectInstant: 'sepia(0.25) saturate(1.15) contrast(0.95)',
  CIPhotoEffectMono: 'grayscale(1)',
  CIPhotoEffectNoir: 'grayscale(1) contrast(1.45)',
  CIPhotoEffectProcess: 'hue-rotate(-12deg) saturate(1.2) contrast(1.05)',
  CIPhotoEffectTransfer: 'sepia(0.35) saturate(1.3)',
  CISepiaTone: 'sepia(1)'
}

export function colorFilter(c: ColorAdjust): string {
  const parts: string[] = []
  if (c.filter && LOOK_FILTERS[c.filter]) parts.push(LOOK_FILTERS[c.filter])
  if (c.brightness !== 0) parts.push(`brightness(${Math.max(0, 1 + c.brightness)})`)
  if (c.contrast !== 1) parts.push(`contrast(${Math.max(0, c.contrast)})`)
  if (c.saturation !== 1) parts.push(`saturate(${Math.max(0, c.saturation)})`)
  return parts.join(' ') || 'none'
}

/** Selection geometry in layer coordinates, mapped to the preview by its draw transform. */
export interface PreviewRegion {
  id: string
  kind: 'clip' | 'caption'
  width: number
  height: number
  matrix: DOMMatrix
}

export class FrameRenderer {
  readonly width: number
  readonly height: number
  private media: Map<string, MediaItem>
  private textCache = new Map<string, OffscreenCanvas>()
  private shapeCache = new Map<string, OffscreenCanvas>()

  constructor(readonly project: Project) {
    const s = canvasSize(project)
    this.width = s.width; this.height = s.height
    this.media = new Map(project.media.map((m) => [m.id, m]))
  }

  /** Draws the frame at `time` (timeline seconds) into `ctx`, which must be width × height. */
  render(ctx: Ctx, time: number, sources: FrameSources = noSources, regions?: PreviewRegion[]): void {
    const { width: W, height: H } = this
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = css(this.project.background)
    ctx.fillRect(0, 0, W, H)
    for (const clip of stackedClips(this.project, time)) {
      try { this.drawClip(ctx, clip, time - clip.start, sources, regions) } catch (e) { console.warn('layer failed', clip.id, e) }
    }
    const captionTrack = this.project.tracks.find((t) => t.kind === 'caption')
    const cue = captionTrack && !captionTrack.isHidden ? activeCue(this.project.captions, time) : undefined
    if (cue) drawCaption(ctx, cue, time, captionStyle(this.project.captionStyle), W, H,
      regions && ((width, height) => regions.push({ id: cue.id, kind: 'caption', width, height, matrix: ctx.getTransform() })))
    ctx.restore()
  }

  private drawClip(ctx: Ctx, clip: Clip, t: number, sources: FrameSources, regions?: PreviewRegion[]): void {
    const { width: W, height: H } = this
    const capture = (width: number, height: number) => {
      if (ctx.globalAlpha > 0.005) regions?.push({ id: clip.id, kind: 'clip', width, height, matrix: ctx.getTransform() })
    }
    if (clip.annotation) {
      const tr = transformAt(clip, t)
      ctx.save()
      ctx.globalAlpha *= tr.opacity
      ctx.translate(tr.x * W, tr.y * H)
      ctx.rotate(tr.rotation * Math.PI / 180)
      ctx.scale(tr.scale, tr.scale)
      if (regions && clip.annotation.points.length) {
        const xs = clip.annotation.points.map((p) => p.x * W)
        const ys = clip.annotation.points.map((p) => p.y * H)
        const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
        const padding = Math.max(20, Math.min(W, H) * clip.annotation.width * 4)
        ctx.save()
        ctx.translate((minX + maxX - W) / 2, (minY + maxY - H) / 2)
        capture(maxX - minX + padding, maxY - minY + padding)
        ctx.restore()
      }
      ctx.translate(-W / 2, -H / 2)
      drawInk(ctx, clip.annotation, W, H)
      ctx.restore()
      return
    }
    const kind = contentKind(clip.content)
    let img: Drawable | undefined
    let size = { width: 0, height: 0 }
    let fit = false
    let anim: TextAnimation = 'none'
    switch (kind) {
      case 'media': {
        const item = this.media.get(contentValue(clip.content, 'media')!)
        if (!item) return
        img = item.kind === 'video' ? sources.videoFrame(clip) : item.kind === 'image' ? sources.image(item, sourceTime(clip, t)) : undefined
        // Screen recordings: highlight, click ripples and auto-zoom from the recorded cursor.
        if (img && clip.cursorFX && item.cursor) img = applyCursorFX(img, clip.cursorFX, item.cursor, sourceTime(clip, t))
        fit = true
        break
      }
      case 'text': {
        const layer = contentValue(clip.content, 'text')!
        img = this.textImage(layer, t)
        anim = layer.animation
        break
      }
      case 'shape': img = this.shapeImage(contentValue(clip.content, 'shape')!); break
      case 'solid': {
        const c = makeCanvas(W, H), g = c.getContext('2d')!
        g.fillStyle = css(contentValue(clip.content, 'solid')!); g.fillRect(0, 0, W, H)
        img = c
        break
      }
      case 'gradient': img = gradientImage(contentValue(clip.content, 'gradient')!, clip.start + t, W, H); break
      case 'carousel': {
        const c = contentValue(clip.content, 'carousel')!
        const images = c.imageIDs.flatMap((id) => { const m = this.media.get(id); const d = m && sources.image(m); return d ? [d] : [] })
        const cv = makeCanvas(W, H)
        drawCarousel(cv.getContext('2d')!, c, t, images, W, H)
        img = cv
        break
      }
      case 'visualizer': {
        const v = contentValue(clip.content, 'visualizer')!
        const cv = makeCanvas(W, H)
        drawVisualizer(cv.getContext('2d')!, v, bandsAt(sources.levels?.(v.audioID), clip.sourceIn + t), W, H)
        img = cv
        break
      }
      case 'logo': {
        // Logos place themselves in a corner; the clip's transform and transitions don't apply.
        const l = contentValue(clip.content, 'logo')!
        const m = this.media.get(l.mediaID)
        const d = m && sources.image(m)
        if (d) drawLogo(ctx, l, d, t, clip.duration, W, H, regions && capture)
        return
      }
      default: return
    }
    if (!img) return
    size = drawableSize(img)
    if (size.width <= 0 || size.height <= 0) return
    // Media is fitted inside the canvas first, like the macOS app's aspectFit.
    let w = size.width, h = size.height
    if (fit) { const s = Math.min(W / w, H / h); w *= s; h *= s }
    // Green screen, keyed at the size it is drawn (capped so a zoomed-in clip stays fast).
    if (kind === 'media' && clip.chromaKey) {
      const k = Math.min(1, Math.max(W, H) / Math.max(w, h))
      img = applyChromaKey(img, w * k, h * k, clip.chromaKey)
    }
    const tr = transformAt(clip, t)
    ctx.save()
    placeLayer(ctx, tr, W, H)
    ctx.filter = colorFilter(clip.color)
    let sawLayer = false
    drawWithTransition(ctx, clip.transitionIn, t / Math.max(transitionLength(clip), 0.05), w, h, W, H,
      (c) => applyTextAnimation(c, anim, t, w, h, () => {
        if (regions && c === ctx && !sawLayer) { capture(w, h); sawLayer = true }
        c.drawImage(img!, -w / 2, -h / 2, w, h)
      }))
    // Pixel-based transitions composite an offscreen image in this layer's space.
    if (regions && !sawLayer) capture(w, h)
    ctx.restore()
  }

  // MARK: Text

  /** Text as the macOS app draws it: centered lines wrapped at `wrap` × canvas width, outline under the fill. */
  textImage(layer: TextLayer, t: number): OffscreenCanvas {
    const visible = visibleText(layer, t)
    const maxWidth = this.width * (layer.wrap ?? 0.9)
    const key = JSON.stringify([layer.text === visible ? '' : visible, layer, maxWidth])
    const hit = this.textCache.get(key)
    if (hit) return hit
    const img = rasterizeText(visible, layer, maxWidth)
    if (this.textCache.size > 300) this.textCache.clear()
    this.textCache.set(key, img)
    return img
  }

  private shapeImage(s: ShapeLayer): OffscreenCanvas {
    const key = JSON.stringify(s)
    let c = this.shapeCache.get(key)
    if (!c) { c = rasterizeShape(s); this.shapeCache.set(key, c) }
    return c
  }
}

/** Moves the origin to the layer's center on the canvas, then rotates and scales around it. */
export function placeLayer(ctx: Ctx, tr: Transform, W: number, H: number): void {
  ctx.translate(tr.x * W, tr.y * H)
  // Rotation is stored for a y-up space (Core Image); the canvas is y-down, so the sign flips.
  ctx.rotate(-tr.rotation)
  ctx.scale(tr.scale * (tr.stretchX ?? 1), tr.scale * (tr.stretchY ?? 1))
  ctx.globalAlpha *= Math.min(Math.max(tr.opacity, 0), 1)
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
/** User-perceived characters, so a Bangla letter and its vowel sign appear together (same as Swift's String). */
export const graphemes = (s: string): string[] => [...segmenter.segment(s)].map((x) => x.segment)

export function visibleText(layer: TextLayer, t: number): string {
  switch (layer.animation) {
    case 'typewriter': return graphemes(layer.text).slice(0, Math.max(Math.floor(t * 18), 0)).join('')
    case 'wordByWord': return layer.text.split(' ').filter(Boolean).slice(0, Math.max(Math.floor(t * 3) + 1, 1)).join(' ')
    default: return layer.text
  }
}

/** Entry animations over the first 0.6 s, around the layer's center. Moves are in canvas pixels (y down). */
export function applyTextAnimation(ctx: Ctx, a: TextAnimation, t: number, w: number, h: number, draw: () => void): void {
  const p = Math.min(Math.max(t / 0.6, 0), 1)
  const alpha = (x: number) => { ctx.globalAlpha *= Math.min(Math.max(x, 0), 1) }
  const scale = (s: number) => { const v = Math.max(s, 0.01); ctx.scale(v, v) }
  switch (a) {
    case 'fadeUp': { const e = ease('easeOut', p); ctx.translate(0, 60 * (1 - e)); alpha(e); break }
    case 'popIn': scale(p < 0.7 ? ease('easeOut', p / 0.7) * 1.15 : 1.15 - 0.15 * ((p - 0.7) / 0.3)); alpha(p * 3); break
    case 'slideIn': { const e = ease('easeOut', p); ctx.translate(-400 * (1 - e), 0); alpha(e); break }
    case 'bounce': ctx.translate(0, -Math.abs(Math.sin(p * Math.PI * 2.5)) * 80 * (1 - p)); break
    case 'glow': {
      // A blurred copy underneath, pulsing.
      const pulse = 6 + 6 * Math.sin(t * 4)
      ctx.save(); ctx.filter = `${ctx.filter === 'none' ? '' : ctx.filter} blur(${pulse}px)`.trim(); draw(); ctx.restore()
      break
    }
    case 'slam': scale(1 + 2.5 * Math.pow(1 - ease('easeIn', p), 2)); alpha(p * 2.5); break
    case 'blurIn': {
      const b = 24 * (1 - p)
      if (b > 0.1) ctx.filter = `${ctx.filter === 'none' ? '' : ctx.filter} blur(${b}px)`.trim()
      alpha(ease('easeOut', p)); break
    }
    case 'slideUp': { const e = ease('easeOut', p); ctx.translate(0, 240 * (1 - e)); alpha(e); break }
    case 'spinIn': { const e = ease('easeOut', p); ctx.rotate(Math.PI * (1 - e)); scale(e); alpha(e); break }
    case 'wipe': {
      const e = ease('easeInOut', p)
      ctx.beginPath(); ctx.rect(-w / 2, -h / 2, w * e, h); ctx.clip(); break
    }
    case 'flicker': { const on = [0, 1, 0, 0, 1, 0.3, 1, 1]; alpha(p >= 1 ? 1 : on[Math.min(Math.floor(p * on.length), on.length - 1)]); break }
    default: break
  }
  draw()
}

export function rasterizeText(text: string, layer: TextLayer, maxWidth: number): OffscreenCanvas {
  const font = cssFont(layer.fontName, layer.fontSize)
  const probe = makeCanvas(1, 1).getContext('2d')!
  probe.font = font
  const lines = wrapLines(text, maxWidth, (s) => probe.measureText(s).width)
  const m = probe.measureText('Hgবাংলা')
  const ascent = m.fontBoundingBoxAscent || layer.fontSize * 0.9
  const descent = m.fontBoundingBoxDescent || layer.fontSize * 0.3
  const lineH = ascent + descent
  const textW = Math.max(1, ...lines.map((l) => probe.measureText(l).width))
  const stroke = layer.stroke && layer.strokeWidth > 0 ? layer.strokeWidth : 0
  const pad = (layer.background ? 28 : 12) + stroke
  const c = makeCanvas(textW + pad * 2, lineH * lines.length + pad * 2)
  const g = c.getContext('2d')!
  if (layer.background) {
    g.fillStyle = css(layer.background)
    g.beginPath(); g.roundRect(0, 0, c.width, c.height, 16); g.fill()
  }
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
  lines.forEach((line, i) => {
    const x = c.width / 2, y = pad + i * lineH + ascent
    if (stroke) {
      // Outline first and twice as wide, so the half outside the letters has the requested thickness.
      g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = stroke * 2; g.strokeStyle = css(layer.stroke!)
      g.strokeText(line, x, y)
    }
    g.fillStyle = css(layer.color)
    g.fillText(line, x, y)
  })
  return c
}

/** Word wrap; words longer than a line are broken by character. Honors explicit newlines. */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (measure(next) <= maxWidth || !line) {
        if (!line && measure(word) > maxWidth) {
          // break a very long word
          let chunk = ''
          for (const ch of word) { if (chunk && measure(chunk + ch) > maxWidth) { out.push(chunk); chunk = '' } chunk += ch }
          line = chunk
        } else line = next
      } else { out.push(line); line = word }
    }
    out.push(line)
  }
  return out
}

export function rasterizeShape(s: ShapeLayer): OffscreenCanvas {
  const W = Math.max(1, s.size.width), H = Math.max(1, s.size.height)
  const c = makeCanvas(W, H), g = c.getContext('2d')!
  const i = s.strokeWidth / 2
  const x0 = i, y0 = i, w = W - 2 * i, h = H - 2 * i
  g.beginPath()
  switch (s.kind) {
    case 'rectangle': g.rect(x0, y0, w, h); break
    case 'roundedRect': g.roundRect(x0, y0, w, h, Math.min(W, H) * 0.15); break
    case 'circle': g.ellipse(x0 + w / 2, y0 + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); break
    case 'line': g.moveTo(x0, y0 + h / 2); g.lineTo(x0 + w, y0 + h / 2); break
    case 'arrow': {
      const shaft = h * 0.3, head = w * 0.3, my = y0 + h / 2, right = x0 + w
      g.moveTo(x0, my - shaft / 2); g.lineTo(right - head, my - shaft / 2); g.lineTo(right - head, y0); g.lineTo(right, my)
      g.lineTo(right - head, y0 + h); g.lineTo(right - head, my + shaft / 2); g.lineTo(x0, my + shaft / 2); g.closePath(); break
    }
    case 'star': {
      const cx = x0 + w / 2, cy = y0 + h / 2, R = Math.min(w, h) / 2, r = R * 0.45
      for (let k = 0; k < 10; k++) {
        const a = (k * Math.PI) / 5 - Math.PI / 2, rad = k % 2 === 0 ? R : r
        const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad
        if (k === 0) g.moveTo(px, py); else g.lineTo(px, py)
      }
      g.closePath(); break
    }
  }
  if (s.fill && s.kind !== 'line') { g.fillStyle = css(s.fill); g.fill() }
  const stroke = s.stroke ?? (s.kind === 'line' ? s.fill : undefined)
  const lw = Math.max(s.strokeWidth, s.kind === 'line' ? 8 : 0)
  if (stroke && lw > 0) { g.strokeStyle = css(stroke); g.lineWidth = lw; g.stroke() }
  return c
}

/** A slowly drifting linear gradient across the whole canvas. Angles are y-up degrees, like the macOS app. */
export function gradientImage(gl: GradientLayer, time: number, W: number, H: number): OffscreenCanvas {
  const colors = gl.colors.length === 0 ? [{ r: 0, g: 0, b: 0, a: 1 }, { r: 0, g: 0, b: 0, a: 1 }] : gl.colors.length === 1 ? [gl.colors[0], gl.colors[0]] : gl.colors
  const a = ((gl.angle + gl.drift * time) * Math.PI) / 180
  const r = Math.hypot(W, H) / 2, cx = W / 2, cy = H / 2
  // y flips: a y-up direction (cos, sin) is (cos, -sin) on the canvas.
  const g0 = { x: cx - Math.cos(a) * r, y: cy + Math.sin(a) * r }, g1 = { x: cx + Math.cos(a) * r, y: cy - Math.sin(a) * r }
  const c = makeCanvas(W, H), g = c.getContext('2d')!
  const grad = g.createLinearGradient(g0.x, g0.y, g1.x, g1.y)
  colors.forEach((col, i) => grad.addColorStop(i / (colors.length - 1), css(col)))
  g.fillStyle = grad; g.fillRect(0, 0, W, H)
  return c
}
