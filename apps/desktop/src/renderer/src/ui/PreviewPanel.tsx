import { useEffect, useMemo, useRef } from 'react'
import { canvasSize, newClip, newTrack, shapeContent, projectDuration } from '@engine/model'
import { FrameRenderer } from '@engine/render'
import { transformAt } from '@engine/timing'
import { findClip, useEditor } from '../store'
import { PreviewSources } from '../preview'
import type { InkStyle } from '@engine/ink'
import { InkSurface } from './InkTools'
import { formatTime } from './MediaPanel'

export function PreviewPanel({ ink, inkSeconds = 3 }: { ink?: InkStyle; inkSeconds?: number } = {}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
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
    renderer.render(c.getContext('2d')!, time, sources)
  }
  sources.onReady = () => { if (!useEditor.getState().playing) draw() }

  useEffect(() => () => sources.dispose(), [sources])
  useEffect(draw, [renderer, playhead, size.width, size.height])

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

  // Drag the selected layer around the canvas.
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = useEditor.getState()
    if (s.pickPoint) {
      const r = e.currentTarget.getBoundingClientRect()
      s.pickPoint((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
      return
    }
    const f = findClip(s.project, s.selectedId)
    if (!f || focused) return
    const rect = e.currentTarget.getBoundingClientRect()
    const startX = e.clientX, startY = e.clientY
    const local = s.playhead - f.clip.start
    const base = transformAt(f.clip, Math.max(0, local))
    let moved = false
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width, dy = (ev.clientY - startY) / rect.height
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 3) return
      if (!moved) { moved = true; s.edit(() => undefined) } // one undo step for the whole drag
      useEditor.setState((st) => {
        const p = structuredClone(st.project)
        const g = findClip(p, f.clip.id)
        if (!g) return {}
        const c = g.clip
        if (c.keyframes.length) {
          // With keyframes, move the keyframe at the playhead (or add one).
          let k = c.keyframes.find((k) => Math.abs(k.time - local) < 0.02)
          if (!k) { k = { id: crypto.randomUUID().toUpperCase(), time: local, transform: { ...base }, easing: 'easeInOut' }; c.keyframes.push(k) }
          k.transform = { ...k.transform, x: base.x + dx, y: base.y + dy }
        } else c.baseTransform = { ...c.baseTransform, x: base.x + dx, y: base.y + dy }
        return { project: p, dirty: true }
      })
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <section className="preview">
      <div className={`stage ${picking ? 'picking' : ''}`}>
        {picking && <div className="pick-hint">{t('ux.zoomHereNow')}</div>}
        <canvas
          ref={canvasRef}
          width={size.width}
          height={size.height}
          style={{ cursor: picking ? 'crosshair' : selectedId ? 'move' : 'default' }}
          onPointerDown={onPointerDown}
          data-testid="preview-canvas"
        />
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
