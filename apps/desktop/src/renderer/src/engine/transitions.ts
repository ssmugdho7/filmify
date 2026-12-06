// Entry transitions (port of Transitions.swift), drawn on the incoming layer over whatever is below it.
// They work in the layer's own space: the context's origin is the layer's centre and the layer spans
// -w/2…w/2 × -h/2…h/2, so they move, scale and rotate with the layer. Core Image is y-up and the canvas y-down,
// so vertical directions and rotation signs are flipped where the Swift code uses them.
import type { TransitionKind } from './model'
import { ease } from './timing'
import type { Ctx } from './render'

/** Draws the layer centred at the origin of the given context. */
export type DrawLayer = (ctx: Ctx) => void

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)

/** The layer drawn into its own canvas (with `pad` pixels of room around it) for effects that need pixels. */
function offscreen(w: number, h: number, draw: DrawLayer, pad = 0) {
  const c = new OffscreenCanvas(Math.max(1, Math.ceil(w + pad * 2)), Math.max(1, Math.ceil(h + pad * 2)))
  const g = c.getContext('2d')!
  g.translate(c.width / 2, c.height / 2)
  draw(g)
  g.setTransform(1, 0, 0, 1, 0, 0)
  return { c, g }
}

/** Paints `paint` over the layer's own pixels only, with a blend mode. */
function tinted(w: number, h: number, draw: DrawLayer, mode: GlobalCompositeOperation, paint: (g: OffscreenCanvasRenderingContext2D, W: number, H: number) => void) {
  const { c, g } = offscreen(w, h, draw)
  g.globalCompositeOperation = mode
  paint(g, c.width, c.height)
  g.globalCompositeOperation = 'destination-in'
  g.translate(c.width / 2, c.height / 2)
  draw(g)
  return c
}

/** One colour channel of the layer (r, g, b as 0 or 1). */
function channel(w: number, h: number, draw: DrawLayer, r: number, gr: number, b: number) {
  return tinted(w, h, draw, 'multiply', (g, W, H) => { g.fillStyle = `rgb(${r * 255},${gr * 255},${b * 255})`; g.fillRect(0, 0, W, H) })
}

function leak(w: number, h: number, draw: DrawLayer, rgb: [number, number, number], cx: number, cy: number, p: number, extraBright = 0) {
  return tinted(w, h, draw, 'screen', (g, W, H) => {
    const r = Math.max(W, H) * (0.6 + 0.8 * (1 - p))
    const grad = g.createRadialGradient(cx * W, cy * H, 0, cx * W, cy * H, r)
    const [R, G, B] = rgb.map((v) => Math.round(v * 255))
    grad.addColorStop(0, `rgba(${R},${G},${B},${0.85 * (1 - p)})`)
    grad.addColorStop(1, `rgba(${R},${G},${B},0)`)
    g.fillStyle = grad; g.fillRect(0, 0, W, H)
    if (extraBright > 0) { g.fillStyle = `rgba(255,255,255,${extraBright})`; g.fillRect(0, 0, W, H) }
  })
}

/**
 * Draws the layer with its entry transition at `progress` (0…1 over the transition; ≥ 1 draws it unchanged).
 * `w`, `h`: the layer's size; `W`, `H`: the canvas size.
 */
export function drawWithTransition(ctx: Ctx, kind: TransitionKind, progress: number, w: number, h: number, W: number, H: number, draw: DrawLayer): void {
  if (kind === 'none' || progress >= 1) { draw(ctx); return }
  const raw = Math.max(progress, 0)
  const p = ease('easeOut', raw)
  const alpha = (a: number) => { ctx.globalAlpha *= clamp01(a) }
  /** Adds a CSS filter after the clip's own colour filter. */
  const filter = (f: string) => { ctx.filter = ctx.filter && ctx.filter !== 'none' ? `${ctx.filter} ${f}` : f }
  const blit = (c: OffscreenCanvas) => ctx.drawImage(c, -c.width / 2, -c.height / 2)
  const clipRect = (x: number, y: number, cw: number, ch: number) => { ctx.beginPath(); ctx.rect(x, y, cw, ch); ctx.clip() }
  ctx.save()
  switch (kind) {
    case 'crossfade': alpha(p); draw(ctx); break
    case 'slideLeft': ctx.translate(W * (1 - p), 0); draw(ctx); break
    case 'slideRight': ctx.translate(-W * (1 - p), 0); draw(ctx); break
    case 'slideUp': ctx.translate(0, H * (1 - p)); draw(ctx); break
    case 'slideDown': ctx.translate(0, -H * (1 - p)); draw(ctx); break
    case 'zoomBlur': {
      alpha(Math.min(p * 2, 1))
      const s = 1 + 0.25 * (1 - p)
      filter(`blur(${12 * (1 - p)}px)`)
      ctx.scale(s, s); draw(ctx); break
    }
    case 'whipPan': ctx.translate(W * 0.6 * (1 - p), 0); filter(`blur(${20 * (1 - p)}px)`); draw(ctx); break
    case 'glitch': {
      draw(ctx)
      const jitter = (1 - p) * 40 * (Math.floor(raw * 30) % 2 === 0 ? 1 : -1)
      const red = channel(w, h, draw, 1, 0, 0)
      ctx.globalCompositeOperation = 'lighter'; alpha(0.5 * (1 - p))
      ctx.drawImage(red, -red.width / 2 + jitter, -red.height / 2)
      break
    }
    case 'lightLeak':
      blit(tinted(w, h, draw, 'screen', (g, cw, ch) => { g.fillStyle = `rgba(255,140,51,${0.6 * (1 - p)})`; g.fillRect(0, 0, cw, ch) }))
      break
    case 'lightLeakPink': blit(leak(w, h, draw, [1, 0.35, 0.7], 0, 0, p)); break // top-left
    case 'lightLeakBlue': blit(leak(w, h, draw, [0.3, 0.6, 1], 1, 1, p)); break // bottom-right
    case 'filmBurn': {
      const flicker = 0.85 + 0.15 * Math.sin(raw * 47)
      blit(leak(w, h, draw, [1, 0.45 * flicker, 0.1], 0.3, 0.5, p, 0.35 * (1 - p)))
      break
    }
    case 'wipeLeft': clipRect(w / 2 - w * p, -h / 2, w * p, h); draw(ctx); break // reveals from the right edge
    case 'wipeRight': clipRect(-w / 2, -h / 2, w * p, h); draw(ctx); break
    case 'wipeUp': clipRect(-w / 2, h / 2 - h * p, w, h * p); draw(ctx); break // reveals from the bottom up
    case 'wipeDown': clipRect(-w / 2, -h / 2, w, h * p); draw(ctx); break
    case 'doors': clipRect(-(w * p) / 2, -h / 2, w * p, h); draw(ctx); break
    case 'blinds': {
      const n = 8, band = h / n
      ctx.beginPath()
      for (let i = 0; i < n; i++) ctx.rect(-w / 2, -h / 2 + i * band + band * (1 - p), w, band * p)
      ctx.clip(); draw(ctx); break
    }
    case 'iris': ctx.beginPath(); ctx.arc(0, 0, (Math.hypot(w, h) / 2) * p, 0, Math.PI * 2); ctx.clip(); draw(ctx); break
    case 'zoomIn': alpha(p * 1.5); ctx.scale(0.5 + 0.5 * p, 0.5 + 0.5 * p); draw(ctx); break
    case 'zoomOut': alpha(p * 1.5); ctx.scale(1.6 - 0.6 * p, 1.6 - 0.6 * p); draw(ctx); break
    case 'spin': {
      alpha(p * 2)
      const s = Math.max(p, 0.01)
      ctx.rotate(Math.PI * (1 - p)); ctx.scale(s, s); draw(ctx); break
    }
    case 'swirl': {
      // Canvas has no twirl distortion: a turning, growing, blurred entrance in its place.
      alpha(p * 1.5)
      const s = 0.6 + 0.4 * p
      ctx.rotate(-1.2 * (1 - p)); ctx.scale(s, s); filter(`blur(${8 * (1 - p)}px)`); draw(ctx); break
    }
    case 'blurIn': alpha(p * 1.5); filter(`blur(${30 * (1 - p)}px)`); draw(ctx); break
    case 'pixelate': {
      const block = Math.max(1, 80 * (1 - p))
      const full = offscreen(w, h, draw).c
      const small = new OffscreenCanvas(Math.max(1, Math.round(full.width / block)), Math.max(1, Math.round(full.height / block)))
      small.getContext('2d')!.drawImage(full, 0, 0, small.width, small.height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(small, -full.width / 2, -full.height / 2, full.width, full.height)
      break
    }
    case 'flash':
      blit(tinted(w, h, draw, 'source-atop', (g, cw, ch) => { g.fillStyle = `rgba(255,255,255,${clamp01(1 - raw)})`; g.fillRect(0, 0, cw, ch) }))
      break
    case 'dipBlack': filter(`brightness(${p})`); draw(ctx); break
    case 'cube': {
      // The new face turns in from the right (Canvas 2D has no perspective, so it narrows towards the right edge).
      const s = Math.max(p, 0.01)
      ctx.translate(w / 2, 0); ctx.scale(s, 1 - 0.18 * (1 - p)); ctx.translate(-w / 2, 0)
      filter(`brightness(${0.55 + 0.45 * p})`); draw(ctx); break
    }
    case 'flip': ctx.scale(Math.max(p, 0.01), 1); draw(ctx); break
    case 'rgbSplit': {
      const off = 30 * (1 - p)
      const r = channel(w, h, draw, 1, 0, 0), g = channel(w, h, draw, 0, 1, 0), b = channel(w, h, draw, 0, 0, 1)
      const sum = new OffscreenCanvas(r.width + Math.ceil(off * 2), r.height), s = sum.getContext('2d')!
      s.globalCompositeOperation = 'lighter'
      s.drawImage(r, 0, 0); s.drawImage(g, off, 0); s.drawImage(b, off * 2, 0)
      alpha(raw * 3)
      blit(sum)
      break
    }
    case 'bounceIn': {
      // Ease-out-back: overshoots, then settles.
      const c1 = 1.70158, c3 = c1 + 1, t = raw - 1
      const s = Math.max(1 + c3 * t * t * t + c1 * t * t, 0.001)
      alpha(raw * 3); ctx.scale(s, s); draw(ctx); break
    }
    case 'rollIn': alpha(p * 1.5); ctx.translate(-W * 0.5 * (1 - p), 0); ctx.rotate(-(Math.PI / 2) * (1 - p)); draw(ctx); break
    default: draw(ctx)
  }
  ctx.restore()
}
