import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { canvasSize, clampStretch, contentValue, newClip, newTrack, shapeContent, projectDuration, type Transform } from '@engine/model'
import { FrameRenderer, type PreviewRegion } from '@engine/render'
import { patchTransform, transformAt } from '@engine/timing'
import { findClip, useEditor } from '../store'
import { PreviewSources } from '../preview'
import type { InkStyle } from '@engine/ink'
import { InkSurface } from './InkTools'
import { formatTime } from './MediaPanel'
import type { InspectItem } from './EditorPage'

const RESIZE_EDGES = [
  { name: 'left', x: -1, y: 0 }, { name: 'right', x: 1, y: 0 },
  { name: 'top', x: 0, y: -1 }, { name: 'bottom', x: 0, y: 1 }
] as const

function hitRegion(canvas: HTMLCanvasElement, regions: PreviewRegion[], clientX: number, clientY: number): PreviewRegion | undefined {
  const rect = canvas.getBoundingClientRect()
  const x = (clientX - rect.left) * canvas.width / rect.width
  const y = (clientY - rect.top) * canvas.height / rect.height
  return regions.findLast((region) => {
    const point = region.matrix.inverse().transformPoint({ x, y })
    return Math.abs(point.x) <= region.width / 2 && Math.abs(point.y) <= region.height / 2
  })
}

const selectPreviewItem: InspectItem = (id, kind) => {
  if (kind === 'clip') useEditor.getState().select(id)
  else useEditor.getState().selectCaption(id)
}

export function PreviewPanel({ inspect = selectPreviewItem, ink, inkSeconds = 3 }: { inspect?: InspectItem; ink?: InkStyle; inkSeconds?: number } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const regions = useRef<PreviewRegion[]>([])
  const [selectionBounds, setSelectionBounds] = useState<PreviewRegion>()
  const dragCleanup = useRef<() => void>(null)
  const didDrag = useRef(false)
  const project = useEditor((s) => s.project)
  const playhead = useEditor((s) => s.playhead)
  const playing = useEditor((s) => s.playing)
  const focused = useEditor((s) => s.focusPreview)
  const selectedId = useEditor((s) => s.selectedId)
  const picking = useEditor((s) => s.pickPoint !== null)
  const t = useEditor((s) => s.t)
  const sources = useMemo(() => new PreviewSources(), [])
  const renderer = useMemo(() => new FrameRenderer(project), [project])
  const size = canvasSize(project)
  const duration = projectDuration(project)

  const draw = () => {
    const c = canvasRef.current
    if (!c) return
    const s = useEditor.getState()
    const time = Math.min(s.playhead, Math.max(0, projectDuration(s.project) - 1 / s.project.fps))
    sources.sync(s.project, time, s.playing)
    const hits: PreviewRegion[] | undefined = s.playing || s.focusPreview ? undefined : []
    renderer.render(c.getContext('2d')!, time, sources, hits)
    regions.current = hits ?? []
    if (!s.playing) setSelectionBounds(hits?.find((region) => region.id === (s.selectedId ?? s.selectedCaptionId)))
  }
  sources.onReady = () => { if (!useEditor.getState().playing) draw() }

  useEffect(() => () => sources.dispose(), [sources])
  const multiClip = useEditor((s) => s.selectedClipIds.length > 1)
  const selectedCaptionId = useEditor((s) => s.selectedCaptionId)
  useEffect(draw, [renderer, playhead, selectedId, selectedCaptionId, focused, size.width, size.height])
  useEffect(() => () => dragCleanup.current?.(), [])

  // Playback clock: the playhead follows real time; media elements follow the playhead.
  useEffect(() => {
    if (!playing) { sources.pauseAll(); draw(); return }
    let raf = 0
    const startWall = performance.now(), startHead = useEditor.getState().playhead >= duration - 0.05 ? 0 : useEditor.getState().playhead
    const tick = () => {
      const now = startHead + (performance.now() - startWall) / 1000
      if (now >= duration) { useEditor.setState({ playhead: duration, playing: false }); return }
      useEditor.setState({ playhead: now })
      draw()
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  const hit = (event: React.MouseEvent<HTMLCanvasElement>) => hitRegion(event.currentTarget, regions.current, event.clientX, event.clientY)

  const startDrag = (event: React.PointerEvent, id: string, change: (dx: number, dy: number) => Partial<Transform>) => {
    const s = useEditor.getState()
    const found = findClip(s.project, id)
    if (!found || found.track.isLocked || (found.clip.groupId && s.project.tracks.some((track) =>
      track.clips.some((clip) => clip.id !== id && clip.groupId === found.clip.groupId)))) return
    const time = s.playhead - found.clip.start
    const startX = event.clientX, startY = event.clientY, pointer = event.pointerId
    let started = false
    didDrag.current = false
    dragCleanup.current?.()
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      const dx = ev.clientX - startX, dy = ev.clientY - startY
      if (!started) {
        if (Math.hypot(dx, dy) < 3 || !s.edit(() => undefined)) return
        started = true
        didDrag.current = true
        inspect(id, 'clip')
      }
      useEditor.setState((state) => {
        const current = findClip(state.project, id)
        if (!current || current.track.isLocked) return {}
        const project = structuredClone(state.project)
        project.tracks[current.ti].clips[current.ci] = patchTransform(current.clip, time, change(dx, dy))
        return { project, dirty: true }
      })
    }
    const stop = (ev?: PointerEvent) => {
      if (ev && ev.pointerId !== pointer) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      dragCleanup.current = null
    }
    dragCleanup.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return
    didDrag.current = false
    const s = useEditor.getState()
    const rect = event.currentTarget.getBoundingClientRect()
    if (s.pickPoint) {
      didDrag.current = true
      s.pickPoint((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
      return
    }
    if (focused || playing) return
    const target = hit(event)
    if (target?.kind !== 'clip') return
    const found = findClip(s.project, target.id)
    if (!found || contentValue(found.clip.content, 'logo')) return
    const base = transformAt(found.clip, s.playhead - found.clip.start, false)
    startDrag(event, target.id, (dx, dy) => ({ x: base.x + dx / rect.width, y: base.y + dy / rect.height }))
  }

  const inspectAt = (event: React.MouseEvent<HTMLCanvasElement>, focusText: boolean) => {
    if (focused || playing || picking || didDrag.current) return
    const target = hit(event)
    if (target) inspect(target.id, target.kind, focusText)
    else if (!focusText) useEditor.getState().select(null)
  }

  const resizeFrom = (event: React.PointerEvent, bounds: PreviewRegion, edge: typeof RESIZE_EDGES[number]) => {
    if (event.button !== 0 || !canvasRef.current) return
    event.preventDefault()
    const s = useEditor.getState()
    const selected = findClip(s.project, bounds.id)
    if (!selected) return
    const rect = canvasRef.current.getBoundingClientRect()
    const inverse = bounds.matrix.inverse()
    const center = inverse.transformPoint({ x: bounds.matrix.e, y: bounds.matrix.f })
    const base = transformAt(selected.clip, s.playhead - selected.clip.start, false)
    startDrag(event, bounds.id, (dx, dy) => {
      const point = inverse.transformPoint({ x: bounds.matrix.e + dx * size.width / rect.width, y: bounds.matrix.f + dy * size.height / rect.height })
      const delta = edge.x ? point.x - center.x : point.y - center.y
      const stretch = edge.x ? base.stretchX ?? 1 : base.stretchY ?? 1
      const dimension = edge.x ? bounds.width : bounds.height
      const direction = edge.x || edge.y
      const next = clampStretch(stretch * (1 + direction * delta / dimension))
      // Keep the opposite edge still, including when the clip is rotated.
      const offset = direction * dimension * (next / stretch - 1) / 2
      const { a, b, c, d } = bounds.matrix
      return {
        x: base.x + offset * (edge.x ? a : c) / size.width,
        y: base.y + offset * (edge.x ? b : d) / size.height,
        ...(edge.x ? { stretchX: next } : { stretchY: next })
      }
    })
  }

  const selected = findClip(project, selectedId)
  const item = selected && project.media.find((media) => media.id === contentValue(selected.clip.content, 'media'))
  const showBounds = !multiClip && !focused && !playing && !picking && !ink && selectionBounds?.id === (selectedId ?? selectedCaptionId) && selectionBounds
  const percent = (value: number, length: number) => `${value * 100 / length}%`

  return (
    <section className="preview">
      <div className={`stage ${picking ? 'picking' : ''}`}>
        {picking && <div className="pick-hint">{t('ux.zoomHereNow')}</div>}
        <div className="preview-surface" style={{ '--preview-aspect': size.width / size.height } as CSSProperties}>
          <canvas
            ref={canvasRef}
            width={size.width}
            height={size.height}
            style={{ cursor: picking ? 'crosshair' : selectedId ? 'move' : 'default' }}
            onPointerDown={onPointerDown}
            onClick={(event) => inspectAt(event, false)}
            onDoubleClick={(event) => inspectAt(event, true)}
            data-testid="preview-canvas"
          />
          {showBounds && <>
            <div className="preview-selection" aria-hidden="true" style={{
              left: percent(showBounds.matrix.e, size.width), top: percent(showBounds.matrix.f, size.height),
              width: percent(showBounds.width * Math.hypot(showBounds.matrix.a, showBounds.matrix.b), size.width),
              height: percent(showBounds.height * Math.hypot(showBounds.matrix.c, showBounds.matrix.d), size.height),
              transform: `translate(-50%, -50%) rotate(${Math.atan2(showBounds.matrix.b, showBounds.matrix.a)}rad)`
            }} />
            {item && item.kind !== 'audio' && !selected?.track.isLocked && RESIZE_EDGES.map((edge) => {
              const at = showBounds.matrix.transformPoint({ x: edge.x * showBounds.width / 2, y: edge.y * showBounds.height / 2 })
              return <span className="preview-resize" key={edge.name} aria-hidden="true" title={t(edge.x ? 'ux.mediaWidth' : 'ux.mediaHeight')}
                data-testid={`resize-${edge.name}`} onPointerDown={(event) => resizeFrom(event, showBounds, edge)}
                style={{ left: percent(at.x, size.width), top: percent(at.y, size.height), cursor: edge.x ? 'ew-resize' : 'ns-resize' }} />
            })}
          </>}
          {ink && !focused && <InkSurface width={size.width} height={size.height} style={ink} commit={(annotation) => {
            const s = useEditor.getState()
            const end = projectDuration(s.project)
            const start = s.playhead >= end - 1 / s.project.fps ? Math.max(0, end - inkSeconds) : s.playhead
            const duration = Math.min(inkSeconds, end - start)
            // A transparent shape keeps the clip readable by older desktop project readers.
            const mark = newClip(shapeContent({ kind: 'rectangle', size: { width: 2, height: 2 }, strokeWidth: 0 }), start, duration, { annotation, z: 50 })
            s.edit((project) => {
              let track = project.tracks.find((entry) => entry.name === 'Annotations' && entry.kind === 'visual')
              if (!track) { track = newTrack('visual', 'Annotations'); project.tracks.push(track) }
              track.isHidden = false
              track.clips.push(mark)
            })
            s.select(mark.id)
            s.seek(start)
          }} />}
        </div>
      </div>
      <div className="transport">
        <button className="play" onClick={() => useEditor.getState().setPlaying(!playing)} aria-label={playing ? t('desk.pause') : t('desk.play')}>
          {playing ? '❚❚' : '▶'}
        </button>
        <span className="time">{formatTime(playhead)} / {formatTime(duration)}</span>
        <input className="preview-seek" type="range" min={0} max={duration} step={1 / project.fps}
          value={playhead} aria-label={t('ux.previewSeek')} onChange={(e) => {
            const s = useEditor.getState()
            s.setPlaying(false)
            s.seek(Number(e.target.value))
          }} />
        {focused && <button onClick={() => useEditor.setState({ focusPreview: false })} data-testid="preview-exit">{t('ux.exitPreview')}</button>}
        <span className="dims">{size.width}×{size.height} · {project.fps} fps</span>
      </div>
    </section>
  )
}
