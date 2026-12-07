import type { Ctx } from './render'

export const INK_TOOLS = ['pen', 'arrow', 'box'] as const
export const INK_COLORS = ['#ffca45', '#ff5684', '#69e4ff', '#ffffff'] as const
export const INK_SIZES = [0.004, 0.009, 0.016] as const
export const MAX_INK_POINTS = 512
export type InkPoint = { x: number; y: number }
export interface InkStyle {
  kind: (typeof INK_TOOLS)[number]
  color: (typeof INK_COLORS)[number]
  width: (typeof INK_SIZES)[number]
}
export interface InkMark extends InkStyle { points: InkPoint[] }
export const DEFAULT_INK: InkStyle = { kind: 'arrow', color: INK_COLORS[0], width: INK_SIZES[1] }
export const unit = (n: number): number => Math.max(0, Math.min(1, n))

export function parseInk(raw: unknown): InkMark | undefined {
  if (!raw || typeof raw !== 'object') return
  const mark = raw as Partial<InkMark>
  const kind = INK_TOOLS.find((v) => v === mark.kind)
  const color = INK_COLORS.find((v) => v === mark.color)
  const width = INK_SIZES.find((v) => v === mark.width)
  if (!kind || !color || !width || !Array.isArray(mark.points)) return
  const points = mark.points.slice(0, MAX_INK_POINTS).flatMap((p) =>
    p && Number.isFinite(p.x) && Number.isFinite(p.y) ? [{ x: unit(p.x), y: unit(p.y) }] : [])
  if (points.length < 2) return
  return { kind, color, width, points }
}

/** Draws the same normalized mark in the editor, export and recorder. */
export function drawInk(ctx: Ctx, mark: InkMark, width: number, height: number): void {
  if (mark.points.length < 2) return
  const first = mark.points[0], last = mark.points[mark.points.length - 1]
  const x = first.x * width, y = first.y * height, tx = last.x * width, ty = last.y * height
  const thickness = Math.max(1, Math.min(width, height) * mark.width)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  if (mark.kind === 'box') ctx.rect(x, y, tx - x, ty - y)
  else {
    ctx.moveTo(x, y)
    if (mark.kind === 'pen') {
      for (const point of mark.points.slice(1)) ctx.lineTo(point.x * width, point.y * height)
    } else {
      ctx.lineTo(tx, ty)
      const angle = Math.atan2(ty - y, tx - x)
      const head = Math.min(Math.hypot(tx - x, ty - y) * 0.55, thickness * 4)
      ctx.moveTo(tx - head * Math.cos(angle - Math.PI / 5), ty - head * Math.sin(angle - Math.PI / 5))
      ctx.lineTo(tx, ty)
      ctx.lineTo(tx - head * Math.cos(angle + Math.PI / 5), ty - head * Math.sin(angle + Math.PI / 5))
    }
  }
  ctx.strokeStyle = '#101219'
  ctx.lineWidth = thickness * 1.65
  ctx.stroke()
  ctx.lineWidth = thickness
  ctx.strokeStyle = mark.color
  ctx.stroke()
  ctx.restore()
}
