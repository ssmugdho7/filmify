// Everyday editing operations, CapCut-style, as pure functions on a project (the store wraps them for undo).
// The first visual track is the "main track": it is magnetic, so its clips always sit end to end with no gaps,
// and deleting, trimming or changing speed there closes the gap (ripple). Other tracks keep their clips in place.
import type { Clip, Keyframe, MediaItem, Project, Track, Transform, TransitionKind } from './model'
import { clipEnd, contentKind, contentValue, mediaContent, newClip, newTrack, uuid } from './model'
import { clampSpeed, sourceSpan, splitClip, transformAt, withSpeedRamp } from './timing'

export const MAIN = 0
export const isMainTrack = (p: Project, ti: number) => ti === p.tracks.findIndex((t) => t.kind === 'visual')

export function locate(p: Project, id: string): { ti: number; ci: number; clip: Clip } | null {
  for (let ti = 0; ti < p.tracks.length; ti++) {
    const ci = p.tracks[ti].clips.findIndex((c) => c.id === id)
    if (ci >= 0) return { ti, ci, clip: p.tracks[ti].clips[ci] }
  }
  return null
}

/** Puts the main track's clips end to end from 0, in their current order. */
export function packMain(p: Project): void {
  const ti = p.tracks.findIndex((t) => t.kind === 'visual')
  if (ti < 0) return
  const clips = p.tracks[ti].clips.sort((a, b) => a.start - b.start)
  let t = 0
  for (const c of clips) { c.start = t; t += c.duration }
}

const after = (p: Project, ti: number) => { if (isMainTrack(p, ti)) packMain(p) }

/** Splits the clip at a timeline time; returns the id of the right half. */
export function splitAt(p: Project, id: string, time: number): string | null {
  const f = locate(p, id)
  if (!f) return null
  const newID = uuid()
  const parts = splitClip(f.clip, time, newID)
  if (!parts) return null
  p.tracks[f.ti].clips.splice(f.ci, 1, ...parts)
  return newID
}

/** Removes a clip; on the main track the clips after it move up to fill the gap. */
export function deleteClip(p: Project, id: string, ripple = true): void {
  const f = locate(p, id)
  if (!f) return
  p.tracks[f.ti].clips.splice(f.ci, 1)
  if (ripple) after(p, f.ti)
}

/** Cuts the part of the clip before (or after) the playhead. */
export function trimToTime(p: Project, id: string, time: number, side: 'start' | 'end'): string | null {
  const f = locate(p, id)
  if (!f || time <= f.clip.start || time >= clipEnd(f.clip)) return null
  const right = splitAt(p, id, time)
  if (!right) return null
  deleteClip(p, side === 'start' ? id : right)
  return side === 'start' ? right : id
}

export function duplicate(p: Project, id: string): string | null {
  const f = locate(p, id)
  if (!f) return null
  const copy: Clip = { ...structuredClone(f.clip), id: uuid(), groupId: undefined, start: clipEnd(f.clip), keyframes: f.clip.keyframes.map((k) => ({ ...k, id: uuid() })) }
  if (isMainTrack(p, f.ti)) {
    for (const c of p.tracks[f.ti].clips) if (c.start >= clipEnd(f.clip)) c.start += f.clip.duration
    p.tracks[f.ti].clips.splice(f.ci + 1, 0, copy)
    packMain(p)
  } else p.tracks[f.ti].clips.push(copy)
  return copy.id
}

/** Moves a main-track clip to a new position in the sequence. */
export function reorderMain(p: Project, id: string, index: number): void {
  const ti = p.tracks.findIndex((t) => t.kind === 'visual')
  const clips = p.tracks[ti].clips.sort((a, b) => a.start - b.start)
  const from = clips.findIndex((c) => c.id === id)
  if (from < 0) return
  const [c] = clips.splice(from, 1)
  clips.splice(Math.min(Math.max(index, 0), clips.length), 0, c)
  let t = 0
  for (const x of clips) { x.start = t; t += x.duration }
}

/** Constant speed; the clip keeps the same stretch of source, so its length changes. */
export function setSpeed(p: Project, id: string, speed: number): void {
  const f = locate(p, id)
  if (!f) return
  const span = sourceSpan(f.clip)
  const s = clampSpeed(speed)
  const scale = (span / s) / f.clip.duration
  p.tracks[f.ti].clips[f.ci] = { ...f.clip, speed: s, speedRamp: undefined, duration: span / s, keyframes: f.clip.keyframes.map((k) => ({ ...k, time: k.time * scale })) }
  after(p, f.ti)
}

export function setSpeedRamp(p: Project, id: string, ramp: number[] | undefined): void {
  const f = locate(p, id)
  if (!f) return
  p.tracks[f.ti].clips[f.ci] = withSpeedRamp({ ...f.clip, speed: ramp ? 1 : f.clip.speed }, ramp)
  after(p, f.ti)
}

/** Restore the previous gain when unmuting, including on projects saved while muted. */
export function toggleClipMute(c: Clip): Clip {
  if (c.volume === 0) return { ...c, volume: c.volumeBeforeMute ?? 1, volumeBeforeMute: undefined }
  return { ...c, volume: 0, volumeBeforeMute: c.volume }
}

// MARK: - Zoom

export type ZoomPreset = 'zoomIn' | 'zoomOut' | 'kenBurns' | 'punchIn' | 'none'
const tr = (base: Transform, patch: Partial<Transform>): Transform => ({ ...base, ...patch })
const kf = (time: number, transform: Transform, easing: Keyframe['easing'] = 'easeInOut'): Keyframe => ({ id: uuid(), time, transform, easing })

/** Where the layer's centre must be for point (fx, fy) to stay put at zoom z, kept so the frame still covers the canvas. */
export function zoomCenter(fx: number, fy: number, z: number): { x: number; y: number } {
  const lim = (z - 1) / 2
  const c = (f: number) => Math.min(Math.max(f - (f - 0.5) * z, 0.5 - lim), 0.5 + lim)
  return { x: c(fx), y: c(fy) }
}

/**
 * Zoom animations on a clip. `at` (seconds into the clip) and `focus` are for punch-in: zoom quickly into the focus
 * point, hold, and come back out.
 */
export function applyZoom(p: Project, id: string, preset: ZoomPreset, amount = 1.3, at = 0, focus = { x: 0.5, y: 0.5 }, hold = 1.5): void {
  const f = locate(p, id)
  if (!f) return
  const c = f.clip, d = c.duration, b = c.baseTransform
  const z = Math.max(amount, 1.01)
  const at0 = zoomCenter(focus.x, focus.y, 1), atZ = zoomCenter(focus.x, focus.y, z)
  const scaled = (k: number, pos: { x: number; y: number }) => tr(b, { scale: b.scale * k, x: pos.x, y: pos.y })
  let keys: Keyframe[] = []
  switch (preset) {
    case 'zoomIn': keys = [kf(0, scaled(1, at0)), kf(d, scaled(z, atZ), 'easeInOut')]; break
    case 'zoomOut': keys = [kf(0, scaled(z, atZ)), kf(d, scaled(1, at0), 'easeInOut')]; break
    case 'kenBurns': keys = [kf(0, scaled(1, zoomCenter(0.45, 0.5, 1))), kf(d, scaled(Math.min(z, 1.2), zoomCenter(0.55, 0.45, Math.min(z, 1.2))), 'linear')]; break
    case 'punchIn': {
      // Leave room for both ramps even when the playhead is near the end of the clip.
      const rampTime = Math.min(0.55, d)
      const t0 = Math.min(Math.max(at, 0), d - rampTime)
      const t1 = t0 + rampTime * (0.25 / 0.55)
      const t3 = Math.min(d, t0 + rampTime + Math.max(0, hold))
      const t2 = t3 - rampTime * (0.3 / 0.55)
      const before = transformAt(c, t0, false)
      const after = transformAt(c, t3, false)
      const closeUp = tr(before, {
        scale: before.scale * z,
        x: before.x + (before.x - focus.x) * (z - 1),
        y: before.y + (before.y - focus.y) * (z - 1)
      })
      keys = c.keyframes.filter((k) => k.time < t0)
      keys.push(kf(t0, before), kf(t1, closeUp))
      if (t2 > t1 + 0.001) keys.push(kf(t2, closeUp))
      keys.push(kf(t3, after), ...c.keyframes.filter((k) => k.time > t3))
      break
    }
    case 'none': keys = []
  }
  // Keyframe times must be unique and sorted.
  const seen = new Set<number>()
  p.tracks[f.ti].clips[f.ci] = { ...c, keyframes: keys.sort((a, b) => a.time - b.time).filter((k) => !seen.has(k.time) && !!seen.add(k.time)) }
}

// MARK: - Transitions

/** The transition into every main-track clip after the first (CapCut's "Apply to all"). */
export function transitionToAll(p: Project, kind: TransitionKind, duration = 0.5): void {
  const ti = p.tracks.findIndex((t) => t.kind === 'visual')
  p.tracks[ti].clips.sort((a, b) => a.start - b.start).forEach((c, i) => {
    if (i === 0) return
    c.transitionIn = kind
    c.transitionDuration = Math.min(duration, c.duration / 2)
  })
}

/** Pairs of neighbouring main-track clips: where a transition button goes. */
export function cutPoints(p: Project): { time: number; leftId: string; rightId: string; kind: TransitionKind }[] {
  const ti = p.tracks.findIndex((t) => t.kind === 'visual')
  if (ti < 0) return []
  const clips = [...p.tracks[ti].clips].sort((a, b) => a.start - b.start)
  return clips.slice(1).map((c, i) => ({ time: c.start, leftId: clips[i].id, rightId: c.id, kind: c.transitionIn }))
}

// MARK: - Audio

/** Plays a video's sound from its own clip on an audio track so it can be edited on its own; the video goes silent. */
export function detachAudio(p: Project, id: string): string | null {
  const f = locate(p, id)
  if (!f || contentKind(f.clip.content) !== 'media') return null
  const item = p.media.find((m) => m.id === contentValue(f.clip.content, 'media'))
  if (!item || item.kind !== 'video') return null
  let ti = p.tracks.findIndex((t) => t.kind === 'audio' && t.name === 'Voice')
  if (ti < 0) {
    ti = p.tracks.map((t) => t.kind).lastIndexOf('audio') + 1 || p.tracks.length
    p.tracks.splice(ti, 0, newTrack('audio', 'Voice'))
  }
  const a: Clip = { ...structuredClone(f.clip), id: uuid(), keyframes: [], transitionIn: 'none', cursorFX: undefined, chromaKey: undefined }
  p.tracks[ti].clips.push(a)
  const v = locate(p, id)!
  p.tracks[v.ti].clips[v.ci] = { ...v.clip, volume: 0 }
  return a.id
}

/** Swaps the media a clip plays (e.g. for a cleaned-up voice), keeping its timing. */
export function replaceMedia(p: Project, id: string, item: MediaItem): void {
  const f = locate(p, id)
  if (!f) return
  if (!p.media.some((m) => m.id === item.id)) p.media.push(item)
  p.tracks[f.ti].clips[f.ci] = { ...f.clip, content: mediaContent(item.id) }
}

/** Inserts a still picture (a freeze frame) into the clip at `time`, pushing the rest of the main track along. */
export function insertStill(p: Project, id: string, time: number, still: MediaItem, seconds = 2): string | null {
  const f = locate(p, id)
  if (!f) return null
  const right = time > f.clip.start + 0.01 && time < clipEnd(f.clip) - 0.01 ? splitAt(p, id, time) : null
  const at = right ? time : clipEnd(f.clip)
  const track = p.tracks[f.ti]
  for (const c of track.clips) if (c.start >= at - 0.001) c.start += seconds
  p.media.push(still)
  const c = newClip(mediaContent(still.id), at, seconds)
  track.clips.push(c)
  if (isMainTrack(p, f.ti)) packMain(p)
  return c.id
}

/** Places a layer on a free visual overlay, adding a track when all overlays overlap. */
export function addOverlayClip(p: Project, clip: Clip): number {
  const free = (t: Track) => t.clips.every((c) => clipEnd(c) <= clip.start || c.start >= clipEnd(clip))
  let ti = p.tracks.findIndex((t, i) => t.kind === 'visual' && i > 0 && !t.isHidden && free(t))
  if (ti < 0) {
    // New tracks go above the last visual track.
    const lastVisual = p.tracks.map((t) => t.kind).lastIndexOf('visual')
    const n = p.tracks.filter((t) => t.kind === 'visual').length
    p.tracks.splice(lastVisual + 1, 0, newTrack('visual', `Overlay ${n}`))
    ti = lastVisual + 1
  }
  p.tracks[ti].clips.push(clip)
  return ti
}
