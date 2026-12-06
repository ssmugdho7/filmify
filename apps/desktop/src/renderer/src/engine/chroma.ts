// Green screen (port of ChromaKeyFilter in Effects.swift): pixels near the key colour's hue become transparent, with a
// soft edge and green spill removed. A 32×32×32 lookup table per key keeps it fast enough for preview and export.
import type { ChromaKey } from './model'
import type { Drawable } from './render'

const N = 32
const cache = new Map<string, Uint8ClampedArray>()

function hueSat(r: number, g: number, b: number): [number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  if (d <= 0) return [0, 0]
  let h = mx === r ? (g - b) / d : mx === g ? 2 + (b - r) / d : 4 + (r - g) / d
  h /= 6; if (h < 0) h += 1
  return [h, mx === 0 ? 0 : d / mx]
}

/** For each quantized colour: alpha and the spill-suppressed green (0…255). */
export function chromaTable(key: ChromaKey): Uint8ClampedArray {
  const id = `${key.keyColor.r},${key.keyColor.g},${key.keyColor.b},${key.tolerance},${key.softness}`
  const hit = cache.get(id)
  if (hit) return hit
  const [keyHue] = hueSat(key.keyColor.r, key.keyColor.g, key.keyColor.b)
  const out = new Uint8ClampedArray(N * N * N * 2)
  const inner = key.tolerance * 0.5, outer = inner + Math.max(key.softness * 0.5, 0.001)
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const rf = r / (N - 1), gf = g / (N - 1), bf = b / (N - 1)
    const [h, s] = hueSat(rf, gf, bf)
    let dist = Math.abs(h - keyHue); dist = Math.min(dist, 1 - dist)
    let alpha = 1
    if (s > 0.25) { if (dist < inner) alpha = 0; else if (dist < outer) alpha = (dist - inner) / (outer - inner) }
    const spill = alpha < 1 || dist < key.tolerance
    const i = ((b * N + g) * N + r) * 2
    out[i] = alpha * 255
    out[i + 1] = spill ? 255 : 0 // 255 = cap green at max(r, b)
  }
  if (cache.size > 16) cache.clear()
  cache.set(id, out)
  return out
}

/** Keys the picture out at w × h (its size on the canvas) and returns the result. */
export function applyChromaKey(img: Drawable, w: number, h: number, key: ChromaKey): OffscreenCanvas {
  const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, c.width, c.height)
  const data = g.getImageData(0, 0, c.width, c.height)
  keyPixels(data.data, key)
  g.putImageData(data, 0, 0)
  return c
}

export function keyPixels(px: Uint8ClampedArray, key: ChromaKey): void {
  const lut = chromaTable(key), q = (N - 1) / 255
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gr = px[i + 1], b = px[i + 2]
    const j = ((Math.round(b * q) * N + Math.round(gr * q)) * N + Math.round(r * q)) * 2
    if (lut[j + 1]) px[i + 1] = Math.min(gr, Math.max(r, b))
    px[i + 3] = (px[i + 3] * lut[j]) / 255
  }
}
