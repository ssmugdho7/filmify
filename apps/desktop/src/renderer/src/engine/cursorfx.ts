// Cursor effects on screen recordings (port of CursorFXRenderer in CursorTrack.swift): a highlight ring or glow under
// the pointer, ripples or pulses on clicks, a spotlight, and an automatic zoom toward each click.
// Cursor positions are normalized with a top-left origin, which matches the canvas.
import type { CursorFX, CursorTrack } from './model'
import { ease } from './timing'
import type { Drawable } from './render'
import { drawableSize } from './render'

export function cursorAt(track: CursorTrack, t: number): { x: number; y: number } | null {
  const s = track.samples
  if (!s.length) return null
  const i = s.findIndex((x) => x.t >= t)
  if (i < 0) return { x: s[s.length - 1].x, y: s[s.length - 1].y }
  if (i === 0) return { x: s[0].x, y: s[0].y }
  const a = s[i - 1], b = s[i], p = (t - a.t) / Math.max(b.t - a.t, 0.0001)
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p }
}

/** Zoom factor and focus point at time t (1 = no zoom): in over 0.4 s, hold 1.2 s following the cursor, out over 0.5 s. */
export function zoomAt(fx: CursorFX, track: CursorTrack, t: number): { z: number; x: number; y: number } {
  let click
  for (let i = track.clicks.length - 1; i >= 0; i--) { const c = track.clicks[i]; if (c.zoomEnabled && c.t <= t && t < c.t + 2.1) { click = c; break } }
  if (!fx.autoZoom || !click) return { z: 1, x: 0.5, y: 0.5 }
  const dt = t - click.t
  const amount = dt < 0.4 ? ease('easeInOut', dt / 0.4) : dt < 1.6 ? 1 : 1 - ease('easeInOut', (dt - 1.6) / 0.5)
  const focus = cursorAt(track, t) ?? click
  return { z: 1 + (fx.zoomAmount - 1) * amount, x: focus.x, y: focus.y }
}

const rgbaCSS = (r: number, g: number, b: number, a: number) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`

/** The frame with the effects drawn on it, at the frame's own size. */
export function applyCursorFX(frame: Drawable, fx: CursorFX, track: CursorTrack, t: number): OffscreenCanvas {
  const { width: w, height: h } = drawableSize(frame)
  const c = new OffscreenCanvas(Math.max(1, w), Math.max(1, h))
  const g = c.getContext('2d')!
  const { z, x: fx0, y: fy0 } = zoomAt(fx, track, t)
  if (z > 1.001) {
    // Keep the zoomed frame covering the canvas.
    const cx = Math.min(Math.max(fx0 * w, w / (2 * z)), w - w / (2 * z))
    const cy = Math.min(Math.max(fy0 * h, h / (2 * z)), h - h / (2 * z))
    g.setTransform(z, 0, 0, z, w / 2 - cx * z, h / 2 - cy * z)
  }
  g.drawImage(frame, 0, 0, w, h)
  const r = Math.min(w, h) * 0.025
  const pos = cursorAt(track, t)
  if (fx.click === 'spotlight' && pos) {
    const grad = g.createRadialGradient(pos.x * w, pos.y * h, r * 4, pos.x * w, pos.y * h, r * 5)
    grad.addColorStop(0, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.6)')
    g.fillStyle = grad; g.fillRect(0, 0, w, h)
  }
  if (fx.highlight !== 'none' && pos) {
    const { r: cr, g: cg, b: cb, a } = fx.highlightColor
    const x = pos.x * w, y = pos.y * h
    if (fx.highlight === 'glow') {
      const grad = g.createRadialGradient(x, y, r * 0.42, x, y, r * 1.4)
      grad.addColorStop(0, rgbaCSS(cr, cg, cb, a)); grad.addColorStop(1, rgbaCSS(cr, cg, cb, 0))
      g.fillStyle = grad; g.beginPath(); g.arc(x, y, r * 1.4, 0, Math.PI * 2); g.fill()
    } else {
      g.strokeStyle = rgbaCSS(cr, cg, cb, a); g.lineWidth = r * 0.6
      g.beginPath(); g.arc(x, y, r * 1.1, 0, Math.PI * 2); g.stroke()
    }
  }
  if (fx.click === 'ripple' || fx.click === 'pulse') {
    for (const click of track.clicks) {
      if (t < click.t || t >= click.t + 0.6) continue
      const p = (t - click.t) / 0.6
      const radius = fx.click === 'ripple' ? r * (1 + 3 * p) : r * (1.5 + 0.5 * Math.sin(p * Math.PI * 4))
      g.strokeStyle = `rgba(255,255,255,${1 - p})`; g.lineWidth = radius * 0.2
      g.beginPath(); g.arc(click.x * w, click.y * h, radius * 0.9, 0, Math.PI * 2); g.stroke()
    }
  }
  return c
}
