import { useEffect, useRef, useState } from 'react'
import { cutPoints, isMainTrack, packMain, reorderMain } from '@engine/edit'
import type { Clip } from '@engine/model'
import { clipEnd, contentKind, cueEnd, cueStart, cueText, projectDuration } from '@engine/model'
import { clipLabel, findClip, trackName, useEditor } from '../store'

const TRACK_H = 46
const HEAD_W = 110
const SNAP_PX = 8

/** Edges clips snap to while dragging: other clips' edges, the playhead and zero. */
function snapPoints(clips: Clip[], except: string, playhead: number): number[] {
  return [0, playhead, ...clips.filter((c) => c.id !== except).flatMap((c) => [c.start, clipEnd(c)])]
}

export function Timeline() {
  const s = useEditor()
  const { project, pxPerSecond: px, t } = s
  const scroller = useRef<HTMLDivElement>(null)
  const [snapping, setSnapping] = useState(true)
  // Ctrl/⌘ + scroll (or a trackpad pinch) zooms the timeline around the pointer.
  useEffect(() => {
    const el = scroller.current!
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const st = useEditor.getState()
      const at = (e.clientX - el.getBoundingClientRect().left + el.scrollLeft - HEAD_W) / st.pxPerSecond
      st.setZoom(st.pxPerSecond * Math.exp(-e.deltaY * 0.01))
      el.scrollLeft = at * useEditor.getState().pxPerSecond - (e.clientX - el.getBoundingClientRect().left - HEAD_W)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  const duration = projectDuration(project)
  const width = Math.max((duration + 10) * px, 800)
  const allClips = project.tracks.flatMap((tr) => tr.clips)

  const timeAt = (clientX: number) => {
    const el = scroller.current!
    return (clientX - el.getBoundingClientRect().left + el.scrollLeft - HEAD_W) / px
  }

  const snap = (v: number, id: string) => {
    if (!snapping) return v
    let best = v, dist = SNAP_PX / px
    for (const p of snapPoints(allClips, id, s.playhead)) if (Math.abs(p - v) < dist) { best = p; dist = Math.abs(p - v) }
    return best
  }

  const scrub = (e: React.PointerEvent) => {
    const go = (x: number) => useEditor.getState().seek(timeAt(x))
    go(e.clientX)
    const move = (ev: PointerEvent) => go(ev.clientX)
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  /** Drag a clip body to move it (also to another track of the same kind); drag an edge to trim. */
  const dragClip = (e: React.PointerEvent, clip: Clip, mode: 'move' | 'left' | 'right') => {
    e.stopPropagation()
    if (e.button !== 0) return
    s.select(clip.id)
    const origin = findClip(project, clip.id)!
    const startX = e.clientX, startY = e.clientY
    const orig = { ...clip }
    const isMedia = contentKind(clip.content) === 'media'
    const item = isMedia ? project.media.find((m) => m.id === (clip.content as { media: { _0: string } }).media._0) : undefined
    const maxSource = item && item.kind !== 'image' ? item.duration : Infinity
    let started = false
    const move = (ev: PointerEvent) => {
      const dt = (ev.clientX - startX) / px
      if (!started) { if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 3) return; started = true; s.edit(() => undefined) }
      useEditor.setState((st) => {
        const p = structuredClone(st.project)
        const f = findClip(p, clip.id)
        if (!f) return {}
        let c = { ...f.clip }
        if (mode === 'move') {
          c.start = Math.max(0, snap(orig.start + dt, clip.id))
          const endSnap = snap(orig.start + dt + orig.duration, clip.id)
          if (endSnap !== orig.start + dt + orig.duration) c.start = Math.max(0, endSnap - orig.duration)
          const rowDelta = Math.round((ev.clientY - startY) / TRACK_H)
          const requested = origin.ti + rowDelta
          const ti = p.tracks[requested]?.kind === origin.track.kind ? requested : origin.ti
          if (ti !== f.ti) {
            p.tracks[f.ti].clips.splice(f.ci, 1); p.tracks[ti].clips.push(c)
            return { project: p, dirty: true }
          }
        } else if (mode === 'left') {
          // Trimming the start keeps the clip's end and moves the source in-point with it.
          const minStart = isMedia ? orig.start - orig.sourceIn / orig.speed : 0
          const ns = Math.min(Math.max(snap(orig.start + dt, clip.id), Math.max(0, minStart)), clipEnd(orig) - 0.1)
          c = { ...c, start: ns, duration: clipEnd(orig) - ns, sourceIn: isMedia ? Math.max(0, orig.sourceIn + (ns - orig.start) * orig.speed) : orig.sourceIn }
        } else {
          const maxDur = c.speedRamp ? Infinity : (maxSource - orig.sourceIn) / orig.speed
          c.duration = Math.min(Math.max(snap(clipEnd(orig) + dt, clip.id) - orig.start, 0.1), maxDur)
        }
        p.tracks[f.ti].clips[f.ci] = c
        // The main track stays gap-free while trimming; moving reorders when the drag ends.
        if (mode !== 'move' && isMainTrack(p, f.ti)) packMain(p)
        return { project: p, dirty: true }
      })
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      if (!started || mode !== 'move') return
      useEditor.setState((st) => {
        const p = structuredClone(st.project)
        const f = findClip(p, clip.id)
        if (!f) return {}
        if (!isMainTrack(p, f.ti)) {
          if (!isMainTrack(p, origin.ti)) return {}
          packMain(p)
          return { project: p }
        }
        const mid = f.clip.start + f.clip.duration / 2
        const others = p.tracks[f.ti].clips.filter((x) => x.id !== clip.id)
        reorderMain(p, clip.id, others.filter((x) => x.start + x.duration / 2 < mid).length)
        return { project: p }
      })
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const onDrop = (e: React.DragEvent, ti: number) => {
    const id = e.dataTransfer.getData('application/x-chalchitra-media')
    const item = project.media.find((m) => m.id === id)
    if (!item) return
    e.preventDefault()
    const kind = project.tracks[ti].kind
    const fits = (item.kind === 'audio') === (kind === 'audio') && kind !== 'caption'
    s.addMediaToTimeline(item, Math.max(0, timeAt(e.clientX)), fits ? ti : undefined)
  }

  const ticks: number[] = []
  const step = px > 150 ? 0.5 : px > 60 ? 1 : px > 25 ? 5 : px > 5 ? 10 : px > 1 ? 30 : Math.ceil(60 / px / 60) * 60
  for (let x = 0; x <= width / px; x += step) ticks.push(x)

  return (
    <footer className="timeline" data-testid="timeline">
      <div className="timeline-tools">
        <span className="hint">{t('ux.timelineHint')}</span>
        <span className="spacer" />
        <button aria-pressed={snapping} className={snapping ? 'on' : ''} onClick={() => setSnapping(!snapping)} data-testid="timeline-snap">{t('ux.snap')}</button>
        <button onClick={() => {
          const el = scroller.current!
          s.setZoom((el.clientWidth - HEAD_W - 16) / duration)
          el.scrollLeft = 0
        }} data-testid="timeline-fit">{t('ux.fitTimeline')}</button>
        <label className="inline">{t('desk.zoom')}<input type="range" min={0.5} max={600} step="any" value={px} onChange={(e) => s.setZoom(Number(e.target.value))} aria-label={t('ux.timelineZoom')} /></label>
      </div>
      <div className="tracks" ref={scroller}>
        <div className="tracks-inner" style={{ width: width + HEAD_W }}>
          <div className="ruler" onPointerDown={scrub} style={{ marginLeft: HEAD_W }}>
            {ticks.map((x) => <span key={x} style={{ left: x * px }}>{Number.isInteger(x) ? `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}` : ''}</span>)}
          </div>
          {project.tracks.map((track, ti) => (
            <div className={`track ${track.kind} ${isMainTrack(project, ti) ? 'main' : ''}`} key={track.id} style={{ height: TRACK_H }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, ti)}>
              <div className="track-head" style={{ width: HEAD_W }}>
                <span title={track.name}>{trackName(track.name, t)}</span>
                <button className="mini" aria-label={`${t(track.kind === 'audio' ? 'ux.trackMute' : 'ux.trackHide')} · ${trackName(track.name, t)}`} aria-pressed={track.kind === 'audio' ? track.isMuted : track.isHidden}
                  onClick={() => s.edit((p) => { const tr = p.tracks[ti]; if (tr.kind === 'audio') tr.isMuted = !tr.isMuted; else tr.isHidden = !tr.isHidden })}>
                  {track.kind === 'audio' ? (track.isMuted ? '🔇' : '🔊') : track.isHidden ? '◌' : '●'}
                </button>
              </div>
              <div className="lane" onPointerDown={(e) => { if (e.target === e.currentTarget) { s.select(null); scrub(e) } }}>
                {track.kind === 'caption'
                  ? project.captions.map((cue) => (
                    <div key={cue.id} className="clip caption" style={{ left: cueStart(cue) * px, width: Math.max((cueEnd(cue) - cueStart(cue)) * px, 4) }} title={cueText(cue)}>{cueText(cue)}</div>
                  ))
                  : [...(isMainTrack(project, ti) ? cutPoints(project).map((cut) => (
                    <button key={`cut-${cut.rightId}`} className={`cut-btn ${cut.kind !== 'none' ? 'has' : ''}`} style={{ left: cut.time * px - 11 }}
                      title={t('ux.tool.transitions')} aria-label={t('ux.tool.transitions')} data-testid="cut-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => { s.select(cut.rightId); s.setPanel('transitions') }}>{cut.kind !== 'none' ? '⧓' : '+'}</button>
                  )) : []), ...track.clips.map((clip) => (
                    <div key={clip.id} className={`clip ${contentKind(clip.content)} ${s.selectedId === clip.id ? 'selected' : ''}`}
                      style={{ left: clip.start * px, width: Math.max(clip.duration * px, 6) }}
                      role="button" tabIndex={0} aria-pressed={s.selectedId === clip.id}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return
                        e.preventDefault()
                        e.stopPropagation()
                        s.select(clip.id)
                        s.seek(clip.start)
                      }}
                      onPointerDown={(e) => dragClip(e, clip, 'move')} data-testid="clip" title={clipLabel(project, clip, t)}>
                      <div className="handle left" onPointerDown={(e) => dragClip(e, clip, 'left')} />
                      <span className="label">{clipLabel(project, clip, t)}</span>
                      <div className="handle right" onPointerDown={(e) => dragClip(e, clip, 'right')} />
                    </div>
                  ))]}
              </div>
            </div>
          ))}
          <div className="playhead" style={{ left: HEAD_W + s.playhead * px }} />
        </div>
      </div>
    </footer>
  )
}
