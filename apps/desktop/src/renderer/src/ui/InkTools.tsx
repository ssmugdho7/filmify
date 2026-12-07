import { useEffect, useRef, type PointerEvent } from 'react'
import { drawInk, INK_COLORS, INK_SIZES, INK_TOOLS, MAX_INK_POINTS, unit, type InkMark, type InkPoint, type InkStyle } from '@engine/ink'
import { useEditor } from '../store'

export function InkTools({ style, change }: { style: InkStyle; change: (value: InkStyle) => void }) {
  const t = useEditor((s) => s.t)
  return <div className="ink-tools" data-testid="ink-tools">
    <div className="pair" role="group" aria-label={t('ink.tool')}>
      {INK_TOOLS.map((kind) => <button key={kind} type="button" aria-pressed={style.kind === kind} className={style.kind === kind ? 'on' : ''}
        onClick={() => change({ ...style, kind })} data-testid={`ink-${kind}`}>{t(`ink.${kind}`)}</button>)}
    </div>
    <div className="ink-style">
      <div className="ink-swatches" role="group" aria-label={t('insp.color')}>
        {INK_COLORS.map((color, i) => <button key={color} type="button" aria-pressed={style.color === color}
          aria-label={t(`ink.color${i}`)} title={t(`ink.color${i}`)} onClick={() => change({ ...style, color })}>
          <span style={{ backgroundColor: color }} />
        </button>)}
      </div>
      <label className="inline">{t('ink.weight')}
        <select value={style.width} onChange={(e) => {
          const width = INK_SIZES.find((value) => value === Number(e.target.value))
          if (width) change({ ...style, width })
        }}>{INK_SIZES.map((width, i) => <option key={width} value={width}>{t(`ink.weight${i}`)}</option>)}</select>
      </label>
    </div>
  </div>
}

/** Temporary strokes share the exact visual bounds of the video they will appear on. */
export function InkSurface({ width, height, style, commit }: { width: number; height: number; style: InkStyle; commit: (mark: InkMark) => void }) {
  const t = useEditor((s) => s.t)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<InkMark | null>(null)
  const pointer = useRef<number | null>(null)
  const keyCursor = useRef<InkPoint>({ x: 0.5, y: 0.5 })
  const paint = (cursor = false) => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    if (stroke.current) drawInk(ctx, stroke.current, width, height)
    if (cursor) {
      const x = keyCursor.current.x * width, y = keyCursor.current.y * height, size = Math.min(width, height) * 0.02
      ctx.beginPath()
      ctx.moveTo(x - size, y); ctx.lineTo(x + size, y)
      ctx.moveTo(x, y - size); ctx.lineTo(x, y + size)
      ctx.lineWidth = Math.max(2, size / 5)
      ctx.strokeStyle = style.color
      ctx.stroke()
    }
  }
  useEffect(() => { stroke.current = null; pointer.current = null; paint() }, [width, height, style])
  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: unit((e.clientX - rect.left) / rect.width), y: unit((e.clientY - rect.top) / rect.height) }
  }
  const extend = (p: InkPoint) => {
    const mark = stroke.current
    if (!mark) return
    const last = mark.points.at(-1)!
    if (Math.hypot(last.x - p.x, last.y - p.y) < 0.002) return
    if (mark.kind !== 'pen') mark.points = [mark.points[0], p]
    else if (mark.points.length < MAX_INK_POINTS) mark.points.push(p)
    else mark.points[MAX_INK_POINTS - 1] = p
  }
  const finish = () => {
    const mark = stroke.current
    stroke.current = null
    if (mark && mark.points.length > 1) commit(mark)
  }
  return <canvas ref={canvas} width={width} height={height} className="ink-surface" tabIndex={0}
    aria-label={t('ink.surface')} data-testid="ink-surface"
    onPointerDown={(e) => {
      if (e.button !== 0 || pointer.current !== null) return
      e.currentTarget.focus({ preventScroll: true })
      pointer.current = e.pointerId
      e.currentTarget.setPointerCapture(e.pointerId)
      stroke.current = { ...style, points: [point(e)] }
      paint()
    }}
    onPointerMove={(e) => { if (pointer.current === e.pointerId) { extend(point(e)); paint() } }}
    onPointerUp={(e) => {
      if (pointer.current !== e.pointerId) return
      pointer.current = null; extend(point(e)); finish(); paint()
    }}
    onLostPointerCapture={() => { pointer.current = null; stroke.current = null; paint() }}
    onBlur={() => { stroke.current = null; paint() }}
    onKeyDown={(e) => {
      if (pointer.current !== null) return
      const delta = e.shiftKey ? 0.005 : 0.025
      const p = keyCursor.current
      if (e.key === 'Enter' || e.key === ' ') {
        if (stroke.current) finish()
        else stroke.current = { ...style, points: [{ ...p }] }
      } else if (e.key === 'Escape' && stroke.current) stroke.current = null
      else if (!e.key.startsWith('Arrow')) return
      else {
        if (e.key === 'ArrowLeft') p.x = unit(p.x - delta)
        if (e.key === 'ArrowRight') p.x = unit(p.x + delta)
        if (e.key === 'ArrowUp') p.y = unit(p.y - delta)
        if (e.key === 'ArrowDown') p.y = unit(p.y + delta)
        extend({ ...p })
      }
      e.stopPropagation()
      e.preventDefault()
      paint(true)
      }}
    onFocus={() => paint(true)} />
}
