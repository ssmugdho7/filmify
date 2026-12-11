import { useEffect, useMemo, useRef, useState } from 'react'
import { cutPoints, isMainTrack, packMain, reorderMain } from '@engine/edit'
import type { CaptionCue, Clip } from '@engine/model'
import { clipEnd, contentKind, contentValue, cueEnd, cueStart, cueText, projectDuration } from '@engine/model'
import { canGroup, expandGroups, orderedClips, planSelectionMove, selectedRange, selectionUnlocked } from '@engine/selection'
import { sourceSpan } from '@engine/timing'
import { MediaArtwork } from './MediaArtwork'
import { Icon } from './Icons'
import { clipLabel, findClip, trackName, useEditor } from '../store'
import type { InspectItem } from './EditorPage'

const TRACK_H = 46
const HEAD_W = 110
const SNAP_PX = 8

/** Edges clips snap to while dragging: other clips' edges, the playhead and zero. */
function snapPoints(clips: Clip[], except: readonly string[], playhead: number): number[] {
  const moving = new Set(except)
  return [0, playhead, ...clips.filter((c) => !moving.has(c.id)).flatMap((c) => [c.start, clipEnd(c)])]
}

export function Timeline({ inspect, container }: { inspect: InspectItem; container: React.RefObject<HTMLElement | null> }) {
  const s = useEditor()
  const { project, pxPerSecond: px, t } = s
  const scroller = useRef<HTMLDivElement>(null)
  const [snapping, setSnapping] = useState(true)
  const [multiSelect, setMultiSelect] = useState(false)
  const [movePreview, setMovePreview] = useState<Map<string, number> | null>(null)
  const draggedClip = useRef(false)
  const dragCleanup = useRef<(() => void) | null>(null)
  const anchor = useRef<string>(undefined)
  useEffect(() => () => dragCleanup.current?.(), [])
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
  const allClips = useMemo(() => orderedClips(project), [project])
  const groupSizes = useMemo(() => {
    const counts = new Map<string, number>()
    for (const clip of allClips) if (clip.groupId) counts.set(clip.groupId, (counts.get(clip.groupId) ?? 0) + 1)
    return counts
  }, [allClips])
  const selection = new Set(s.selectedClipIds)
  const selectedClips = allClips.filter((clip) => selection.has(clip.id))
  const canEditSelection = selectionUnlocked(project, s.selectedClipIds)
  const media = new Map(project.media.map((item) => [item.id, item]))

  const timeAt = (clientX: number) => {
    const el = scroller.current!
    return (clientX - el.getBoundingClientRect().left + el.scrollLeft - HEAD_W) / px
  }

  const snap = (v: number, points: number[]) => {
    if (!snapping) return v
    let best = v, dist = SNAP_PX / px
    for (const p of points) if (Math.abs(p - v) < dist) { best = p; dist = Math.abs(p - v) }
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
    draggedClip.current = false
    if (e.shiftKey || e.metaKey || e.ctrlKey) return
    const moving = selection.has(clip.id) ? s.selectedClipIds : expandGroups(allClips, [clip.id])
    if (mode === 'move' && moving.length > 1) { dragSelection(e, clip, moving); return }
    if (mode !== 'move' && moving.length > 1) return
    const points = snapPoints(allClips, [clip.id], s.playhead)
    const origin = findClip(project, clip.id)!
    if (origin.track.isLocked) return
    const startX = e.clientX, startY = e.clientY
    const orig = { ...clip }
    const isMedia = contentKind(clip.content) === 'media'
    const item = isMedia ? project.media.find((m) => m.id === (clip.content as { media: { _0: string } }).media._0) : undefined
    const maxSource = item && item.kind !== 'image' ? item.duration : Infinity
    let started = false
    const move = (ev: PointerEvent) => {
      const dt = (ev.clientX - startX) / px
      if (!started) { if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 3) return; started = true; draggedClip.current = true; s.select(clip.id); s.edit(() => undefined) }
      useEditor.setState((st) => {
        const p = structuredClone(st.project)
        const f = findClip(p, clip.id)
        if (!f || f.track.isLocked) return {}
        let c = { ...f.clip }
        if (mode === 'move') {
          c.start = Math.max(0, snap(orig.start + dt, points))
          const endSnap = snap(orig.start + dt + orig.duration, points)
          if (endSnap !== orig.start + dt + orig.duration) c.start = Math.max(0, endSnap - orig.duration)
          const rowDelta = Math.round((ev.clientY - startY) / TRACK_H)
          const requested = origin.ti + rowDelta
          const destination = p.tracks[requested]
          const ti = destination?.kind === origin.track.kind && !destination.isLocked ? requested : origin.ti
          if (ti !== f.ti) {
            p.tracks[f.ti].clips.splice(f.ci, 1); p.tracks[ti].clips.push(c)
            return { project: p, dirty: true }
          }
        } else if (mode === 'left') {
          // Trimming the start keeps the clip's end and moves the source in-point with it.
          const minStart = isMedia ? orig.start - orig.sourceIn / orig.speed : 0
          const ns = Math.min(Math.max(snap(orig.start + dt, points), Math.max(0, minStart)), clipEnd(orig) - 0.1)
          c = { ...c, start: ns, duration: clipEnd(orig) - ns, sourceIn: isMedia ? Math.max(0, orig.sourceIn + (ns - orig.start) * orig.speed) : orig.sourceIn }
        } else {
          const maxDur = c.speedRamp ? Infinity : (maxSource - orig.sourceIn) / orig.speed
          c.duration = Math.min(Math.max(snap(clipEnd(orig) + dt, points) - orig.start, 0.1), maxDur)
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
        if (!f || f.track.isLocked || p.tracks[origin.ti]?.isLocked) return {}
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

  const dragSelection = (e: React.PointerEvent, clip: Clip, ids: string[]) => {
    dragCleanup.current?.()
    const startX = e.clientX
    const pointer = e.pointerId
    const unlocked = selectionUnlocked(project, ids)
    const points = snapPoints(allClips, ids, s.playhead)
    let positions: Map<string, number> | null = null
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointer || (!draggedClip.current && Math.abs(event.clientX - startX) < 3)) return
      if (!draggedClip.current) {
        draggedClip.current = true
        s.setPlaying(false)
        s.selectClips(ids)
        if (!unlocked) s.setError(t('studio.lockedTrack'))
      }
      if (!unlocked) return
      const raw = clip.start + (event.clientX - startX) / px
      const atStart = snap(raw, points)
      const atEnd = snap(raw + clip.duration, points) - clip.duration
      const delta = (Math.abs(atEnd - raw) > 0.00001 &&
        (atStart === raw || Math.abs(atEnd - raw) < Math.abs(atStart - raw)) ? atEnd : atStart) - clip.start
      positions = planSelectionMove(project, ids, delta)
      setMovePreview(positions)
    }
    const cleanup = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      dragCleanup.current = null
    }
    const stop = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return
      cleanup()
      setMovePreview(null)
      if (event.type !== 'pointerup' || !positions?.size || useEditor.getState().project !== project) return
      const finalPositions = positions
      s.edit((draft) => {
        draft.tracks.forEach((track, index) => {
          for (const item of track.clips) item.start = finalPositions.get(item.id) ?? item.start
          if (isMainTrack(draft, index) && track.clips.some((item) => finalPositions.has(item.id))) track.clips.sort((a, b) => a.start - b.start)
        })
      })
    }
    dragCleanup.current = cleanup
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }

  const chooseClip = (clip: Clip, event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }, open = false) => {
    if (event.shiftKey || event.metaKey || event.ctrlKey || (multiSelect && !open)) {
      const current = useEditor.getState()
      const range = event.shiftKey ? selectedRange(allClips.map((item) => item.id), anchor.current ?? current.selectedId ?? undefined, clip.id) : [clip.id]
      const ids = expandGroups(allClips, range)
      if (event.shiftKey) current.selectClips(event.ctrlKey || event.metaKey ? [...current.selectedClipIds, ...ids] : ids)
      else if (ids.every((id) => current.selectedClipIds.includes(id))) current.selectClips(current.selectedClipIds.filter((id) => !ids.includes(id)))
      else current.selectClips([...current.selectedClipIds, ...ids])
      if (!event.shiftKey) anchor.current = clip.id
      current.setPlaying(false)
      current.setPanel(null)
      return
    }
    anchor.current = clip.id
    inspect(clip.id, 'clip', open)
    s.setPlaying(false)
    if (s.playhead < clip.start || s.playhead >= clipEnd(clip)) s.seek(clip.start)
  }

  const inspectClip = (clip: Clip, focusText = false, seek = false) => {
    inspect(clip.id, 'clip', focusText)
    s.setPlaying(false)
    if (seek || s.playhead < clip.start || s.playhead >= clipEnd(clip)) s.seek(clip.start)
  }

  const inspectCaption = (cue: CaptionCue, focusText = false) => {
    inspect(cue.id, 'caption', focusText)
    s.setPlaying(false)
    if (s.playhead < cueStart(cue) || s.playhead >= cueEnd(cue)) s.seek(cueStart(cue))
  }

  const onDrop = (e: React.DragEvent, ti: number) => {
    const id = e.dataTransfer.getData('application/x-chalchitra-media')
    const item = project.media.find((m) => m.id === id)
    if (!item) return
    e.preventDefault()
    if (project.tracks[ti].isLocked) { s.setError(t('studio.lockedTrack')); return }
    const kind = project.tracks[ti].kind
    const fits = (item.kind === 'audio') === (kind === 'audio') && kind !== 'caption'
    s.addMediaToTimeline(item, Math.max(0, timeAt(e.clientX)), fits ? ti : undefined)
  }

  const ticks: number[] = []
  const step = px > 150 ? 0.5 : px > 60 ? 1 : px > 25 ? 5 : px > 5 ? 10 : px > 1 ? 30 : Math.ceil(60 / px / 60) * 60
  for (let x = 0; x <= width / px; x += step) ticks.push(x)

  return (
    <footer ref={container} className="timeline" data-testid="timeline" onKeyDown={(event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && !(event.target as HTMLElement).matches('input')) {
        event.preventDefault()
        s.selectClips(allClips.map((clip) => clip.id))
        s.setPanel(null)
        s.setPlaying(false)
      }
    }}>
      <div className="timeline-tools">
        <span className="hint" title={t('ux.timelineHint')}>{t('ux.timelineHint')}</span>
        <span className="spacer" />
        <button type="button" aria-pressed={multiSelect} className={multiSelect ? 'on' : ''} title={t('ux.selectClipsHint')}
          onClick={() => setMultiSelect(!multiSelect)} data-testid="timeline-multi">{t('ux.selectClips')}</button>
        {selectedClips.length > 1 && <span className="timeline-selected" role="status">{t('ux.clipsSelected').replace('%d', String(selectedClips.length))}</span>}
        {canGroup(selectedClips) && <button type="button" disabled={!canEditSelection} onClick={() => s.groupSelection(true)}
          title={t('ux.groupShortcut')} data-testid="timeline-group">{t('ux.groupClips')}</button>}
        {selectedClips.some((clip) => clip.groupId) && <button type="button" disabled={!canEditSelection} onClick={() => s.groupSelection(false)}
          title={t('ux.ungroupShortcut')} data-testid="timeline-ungroup">{t('ux.ungroupClips')}</button>}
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
            <div className={`track ${track.kind} ${isMainTrack(project, ti) ? 'main' : ''}${track.isLocked ? ' track-locked' : ''}`} key={track.id} style={{ height: TRACK_H }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, ti)}>
              <div className="track-head" style={{ width: HEAD_W }}>
                <span title={track.name}>{trackName(track.name, t)}</span>
                <button className="mini track-lock" aria-label={`${t(track.isLocked ? 'studio.unlockTrack' : 'studio.lockTrack')} · ${trackName(track.name, t)}`}
                  aria-pressed={!!track.isLocked} data-testid="track-lock"
                  onClick={() => s.edit((p) => { p.tracks[ti].isLocked = !track.isLocked || undefined })}>
                  <Icon name={track.isLocked ? 'lock' : 'unlock'} size={13} />
                </button>
                <button className="mini" aria-label={`${t(track.kind === 'audio' ? 'ux.trackMute' : 'ux.trackHide')} · ${trackName(track.name, t)}`} aria-pressed={track.kind === 'audio' ? track.isMuted : track.isHidden}
                  onClick={() => s.edit((p) => { const tr = p.tracks[ti]; if (tr.kind === 'audio') tr.isMuted = !tr.isMuted; else tr.isHidden = !tr.isHidden })}>
                  {track.kind === 'audio' ? (track.isMuted ? '🔇' : '🔊') : track.isHidden ? '◌' : '●'}
                </button>
              </div>
              <div className="lane" onPointerDown={(e) => { if (e.target === e.currentTarget) { anchor.current = undefined; s.select(null); scrub(e) } }}>
                {track.kind === 'caption'
                  ? project.captions.map((cue) => (
                    <div key={cue.id} className={`clip caption ${s.selectedCaptionId === cue.id && !s.selectedId ? 'selected' : ''}`}
                      style={{ left: cueStart(cue) * px, width: Math.max((cueEnd(cue) - cueStart(cue)) * px, 4) }}
                      role="button" tabIndex={0} aria-pressed={s.selectedCaptionId === cue.id && !s.selectedId}
                      onClick={() => inspectCaption(cue)} onDoubleClick={() => inspectCaption(cue, true)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return
                        e.preventDefault()
                        e.stopPropagation()
                        inspectCaption(cue, true)
                      }}
                      data-testid="caption-clip" title={cueText(cue)}>{cueText(cue)}</div>
                  ))
                  : [...(isMainTrack(project, ti) ? cutPoints(project).map((cut) => (
                    <button key={`cut-${cut.rightId}`} className={`cut-btn ${cut.kind !== 'none' ? 'has' : ''}`} style={{ left: cut.time * px - 11 }}
                      title={t('ux.tool.transitions')} aria-label={t('ux.tool.transitions')} data-testid="cut-btn"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        s.select(cut.rightId)
                        s.setPlaying(false)
                        s.seek(Math.max(0, cut.time - 0.35))
                        s.setPanel('transitions')
                      }}>{cut.kind !== 'none' ? '⧓' : '+'}</button>
                  )) : []), ...track.clips.map((clip) => {
                    const item = media.get(contentValue(clip.content, 'media') ?? '')
                    const artwork = item && clip.duration * px >= 40
                    const isSelected = selection.has(clip.id)
                    const canTrim = (groupSizes.get(clip.groupId ?? '') ?? 0) <= 1 && (!isSelected || selection.size === 1)
                    return <div key={clip.id} className={`clip ${contentKind(clip.content)} ${isSelected ? 'selected' : ''}${clip.groupId ? ' clip-grouped' : ''}${artwork ? ' clip-has-art' : ''}${clip.disabled ? ' clip-disabled' : ''}`}
                      style={{ left: (movePreview?.get(clip.id) ?? clip.start) * px, width: Math.max(clip.duration * px, 6) }}
                      role="button" tabIndex={0} aria-pressed={isSelected}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return
                        e.preventDefault()
                        e.stopPropagation()
                        if (e.shiftKey || e.ctrlKey || e.metaKey || multiSelect) chooseClip(clip, e)
                        else inspectClip(clip, true, true)
                      }}
                      onClick={(event) => { if (!draggedClip.current) chooseClip(clip, event); draggedClip.current = false }}
                      onDoubleClick={(event) => { if (!draggedClip.current && !event.shiftKey && !event.ctrlKey && !event.metaKey) chooseClip(clip, event, true) }}
                      onPointerDown={(e) => dragClip(e, clip, 'move')} data-testid="clip" title={clip.groupId ? `${clipLabel(project, clip, t)} · ${t('ux.groupedClip')}` : clipLabel(project, clip, t)}>
                      {artwork && <MediaArtwork media={item} from={clip.sourceIn} to={clip.sourceIn + sourceSpan(clip)} repeat />}
                      {canTrim && <div className="handle left" onPointerDown={(e) => dragClip(e, clip, 'left')} />}
                      <span className="label">{clip.groupId && <span aria-label={t('ux.groupedClip')}>⛓ </span>}{clipLabel(project, clip, t)}</span>
                      {canTrim && <div className="handle right" onPointerDown={(e) => dragClip(e, clip, 'right')} />}
                    </div>
                  })]}
              </div>
            </div>
          ))}
          <div className="playhead" style={{ left: HEAD_W + s.playhead * px }} />
        </div>
      </div>
    </footer>
  )
}
