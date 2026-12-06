// Layers drawn by code rather than from a picture: the music visualizer (port of AudioLevels.swift), the 2.5D photo
// carousel (Carousel.swift) and the brand logo with its intro/outro (LogoRenderer in BrandKit.swift).
// The Swift versions draw y-up; here the canvas is y-down, so "from the bottom" positions and rotations are flipped.
import type { CarouselLayer, LogoLayer, RGBA, VisualizerLayer } from './model'
import { ease } from './timing'
import type { Ctx, Drawable } from './render'
import { drawableSize } from './render'

const css = (c: RGBA) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})`

// MARK: - Audio levels

export const BANDS = 32

/** A spectrum per video frame, each band 0…1. */
export interface AudioLevels { fps: number; frames: Float32Array[] }

export function bandsAt(l: AudioLevels | undefined, time: number): Float32Array {
  if (!l || !l.frames.length) return new Float32Array(BANDS)
  return l.frames[Math.min(Math.max(Math.floor(time * l.fps), 0), l.frames.length - 1)]
}

/** In-place radix-2 FFT. */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
      }
    }
  }
}

/** Log-spaced bands from ~40 Hz to ~16 kHz for each video frame, normalised to the loudest moment. */
export function analyzeLevels(samples: Float32Array, sampleRate: number, fps = 30): AudioLevels {
  const n = 2048, hop = Math.round(sampleRate / fps), half = n / 2
  const window = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
  const edges = Array.from({ length: BANDS + 1 }, (_, b) => 40 * Math.pow(400, b / BANDS))
  const frames: Float32Array[] = []
  let peak = 1e-6
  const re = new Float64Array(n), im = new Float64Array(n)
  for (let start = 0; start + n <= samples.length; start += hop) {
    for (let i = 0; i < n; i++) { re[i] = samples[start + i] * window[i]; im[i] = 0 }
    fft(re, im)
    const out = new Float32Array(BANDS)
    for (let b = 0; b < BANDS; b++) {
      const kLo = Math.max(Math.floor((edges[b] / sampleRate) * n), 1)
      const kHi = Math.min(Math.max(Math.floor((edges[b + 1] / sampleRate) * n), kLo + 1), half)
      let sum = 0
      for (let k = kLo; k < kHi; k++) sum += Math.hypot(re[k], im[k])
      out[b] = Math.log10(1 + sum / (kHi - kLo))
      peak = Math.max(peak, out[b])
    }
    frames.push(out)
  }
  for (const f of frames) for (let b = 0; b < BANDS; b++) f[b] = Math.min(f[b] / peak, 1)
  return { fps, frames }
}

// MARK: - Visualizer

/** Draws the visualizer onto a W × H canvas-sized layer. */
export function drawVisualizer(g: Ctx, v: VisualizerLayer, values: Float32Array, W: number, H: number): void {
  const n = values.length
  if (!n) return
  g.fillStyle = css(v.color); g.strokeStyle = css(v.color)
  switch (v.style) {
    case 'bars': {
      const totalW = W * 0.8, gap = 6, w = (totalW - gap * (n - 1)) / n
      g.beginPath()
      values.forEach((val, i) => {
        const h = Math.max(val * H * 0.35, 6), x = (W - totalW) / 2 + i * (w + gap)
        g.roundRect(x, H - H * 0.12 - h, w, h, w / 3)
      })
      g.fill()
      break
    }
    case 'wave': {
      g.lineWidth = 6; g.lineJoin = 'round'
      const midY = H * 0.8
      g.beginPath(); g.moveTo(W * 0.05, midY)
      values.forEach((val, i) => g.lineTo(W * (0.05 + (0.9 * i) / (n - 1)), midY - val * H * 0.15 * (i % 2 === 0 ? 1 : -1)))
      g.stroke()
      break
    }
    case 'circle': {
      const cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.22
      g.lineWidth = 8; g.lineCap = 'round'
      g.beginPath()
      const all = [...values, ...[...values].reverse()]
      all.forEach((val, i) => {
        const a = -(i / (n * 2)) * 2 * Math.PI, len = 10 + val * r * 0.8
        g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
        g.lineTo(cx + Math.cos(a) * (r + len), cy + Math.sin(a) * (r + len))
      })
      g.stroke()
      break
    }
  }
}

// MARK: - Carousel

/** Photo cards on a turning ring (or a cover-flow row), drawn onto a W × H layer. */
export function drawCarousel(g: Ctx, c: CarouselLayer, time: number, images: Drawable[], W: number, H: number): void {
  if (!images.length) return
  const n = images.length
  const spin = (time / Math.max(c.secondsPerTurn, 0.1)) * 2 * Math.PI
  const cardH = H * 0.55
  const cards: { depth: number; draw: () => void }[] = []
  images.forEach((img, i) => {
    const s0 = drawableSize(img)
    if (s0.height <= 0) return
    const w = (s0.width * cardH) / s0.height
    let angle: number, x: number, depth: number, scale: number
    if (c.layout === 'ring') {
      angle = (i / n) * 2 * Math.PI + spin
      x = Math.sin(angle) * W * 0.32
      depth = Math.cos(angle)
      scale = 0.6 + (0.4 * (depth + 1)) / 2
    } else {
      const pos = i - (((spin / (2 * Math.PI)) * n) % n)
      angle = (Math.max(Math.min(pos, 1), -1) * Math.PI) / 3
      x = pos * w * 0.45 + (pos === 0 ? 0 : Math.sign(pos) * w * 0.3)
      depth = -Math.abs(pos)
      scale = pos === 0 ? 1 : 0.8
    }
    // Perspective: the card narrows with the turn and its far edge shrinks; drawn as thin vertical strips.
    const squeeze = Math.max(Math.abs(Math.cos(angle)), 0.15)
    const inset = cardH * 0.08 * Math.sin(angle)
    const shade = 0.5 + (0.5 * (depth + 1)) / 2
    cards.push({
      depth, draw: () => {
        g.save()
        g.translate(W / 2 + x, H / 2)
        g.scale(scale, scale)
        g.filter = `brightness(${1 + (shade - 1) * 0.5})`
        const strips = 24, cw = w * squeeze
        for (let k = 0; k < strips; k++) {
          const u = k / strips
          // Left edge loses `max(inset, 0)` at top and bottom, the right edge loses `-min(inset, 0)`.
          const cut = Math.max(inset, 0) * (1 - u) + -Math.min(inset, 0) * u
          const h = cardH - cut * 2
          g.drawImage(img, (u * s0.width), 0, s0.width / strips + 0.5, s0.height, -cw / 2 + u * cw, -h / 2, cw / strips + 0.5, h)
        }
        g.restore()
      }
    })
  })
  cards.sort((a, b) => a.depth - b.depth).forEach((c) => c.draw())
}

// MARK: - Logo

export const LOGO_MOTION_LENGTH = 0.6

/** Draws the logo in its corner with its intro/outro motion; ignores the clip's own transform and transitions. */
export function drawLogo(g: Ctx, logo: LogoLayer, img: Drawable, t: number, clipDuration: number, W: number, H: number): void {
  const s0 = drawableSize(img)
  if (s0.width <= 0 || s0.height <= 0) return
  const short = Math.min(W, H)
  const w = short * logo.size, s = w / s0.width, h = s0.height * s
  const m = short * logo.margin
  const centers = {
    topLeft: [m + w / 2, m + h / 2], topRight: [W - m - w / 2, m + h / 2],
    bottomLeft: [m + w / 2, H - m - h / 2], bottomRight: [W - m - w / 2, H - m - h / 2], center: [W / 2, H / 2]
  } as const
  const [cx, cy] = centers[logo.corner]
  const inP = logo.intro === 'none' ? 1 : Math.min(Math.max(t / LOGO_MOTION_LENGTH, 0), 1)
  const outP = logo.outro === 'none' ? 1 : Math.min(Math.max((clipDuration - t) / LOGO_MOTION_LENGTH, 0), 1)
  const [motion, p] = inP < outP ? [logo.intro, inP] : [logo.outro, outP]
  const e = ease('easeOut', p)
  let scale = 1, rotation = 0, alpha = logo.opacity, dx = 0, dy = 0
  switch (motion) {
    case 'fade': alpha *= e; break
    case 'pop': { const c1 = 1.70158, c3 = c1 + 1, x = p - 1; scale = Math.max(1 + c3 * x * x * x + c1 * x * x, 0.001); alpha *= Math.min(p * 3, 1); break }
    case 'slide': {
      const dist = w + m * 2
      if (logo.corner === 'topLeft' || logo.corner === 'bottomLeft') dx = -dist * (1 - e)
      else if (logo.corner === 'center') dy = short * 0.3 * (1 - e)
      else dx = dist * (1 - e)
      alpha *= e
      break
    }
    case 'spin': rotation = 2 * Math.PI * (1 - e); scale = Math.max(e, 0.001); alpha *= e; break
  }
  g.save()
  g.globalAlpha *= Math.min(Math.max(alpha, 0), 1)
  g.translate(cx + dx, cy + dy)
  g.rotate(rotation)
  g.scale(s * scale, s * scale)
  g.drawImage(img, -s0.width / 2, -s0.height / 2)
  g.restore()
}
