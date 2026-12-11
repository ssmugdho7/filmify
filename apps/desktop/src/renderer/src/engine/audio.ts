// Audio: the volume envelope (fades + ducking music under voice-over) ported from AudioEnvelope.swift, and the
// offline mix used for export.
import type { Clip, MediaItem, Project } from './model'
import { clipEnd, contentKind, contentValue, projectDuration } from './model'
import { hasSpeedRamp, rampSlices, sourceSpan } from './timing'

export const DUCK_ATTACK = 0.3, DUCK_RELEASE = 0.5
export interface Range { start: number; end: number }

/** Joins overlapping or nearly touching speech (gaps under a second stay ducked, so music doesn't pump). */
export function mergedSpeech(ranges: Range[]): Range[] {
  const out: Range[] = []
  for (const r of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1]
    if (last && r.start <= last.end + 1) last.end = Math.max(last.end, r.end)
    else out.push({ ...r })
  }
  return out
}

export function gainAt(clip: Clip, t: number, speech: Range[], duckLevel: number | undefined): number {
  let g = clip.volume
  const local = t - clip.start
  if (clip.fadeIn > 0) g *= Math.min(Math.max(local / clip.fadeIn, 0), 1)
  if (clip.fadeOut > 0) g *= Math.min(Math.max((clip.duration - local) / clip.fadeOut, 0), 1)
  if (duckLevel !== undefined) {
    let d = 1
    for (const r of speech) {
      if (t >= r.start && t <= r.end) { d = duckLevel; break }
      if (t < r.start && t > r.start - DUCK_ATTACK) d = Math.min(d, 1 - (1 - duckLevel) * (1 - (r.start - t) / DUCK_ATTACK))
      if (t > r.end && t < r.end + DUCK_RELEASE) d = Math.min(d, duckLevel + ((1 - duckLevel) * (t - r.end)) / DUCK_RELEASE)
    }
    g *= d
  }
  return g
}

/** Gain breakpoints for one clip; linear ramps in between. */
export function envelope(clip: Clip, voice: Range[], duckLevel: number | undefined): { time: number; gain: number }[] {
  const times = new Set<number>([clip.start, clipEnd(clip)])
  if (clip.fadeIn > 0) times.add(clip.start + Math.min(clip.fadeIn, clip.duration))
  if (clip.fadeOut > 0) times.add(clipEnd(clip) - Math.min(clip.fadeOut, clip.duration))
  const speech = duckLevel === undefined ? [] : mergedSpeech(voice)
  for (const r of speech) for (const t of [r.start - DUCK_ATTACK, r.start, r.end, r.end + DUCK_RELEASE]) if (t > clip.start && t < clipEnd(clip)) times.add(t)
  return [...times].sort((a, b) => a - b).map((time) => ({ time, gain: gainAt(clip, time, speech, duckLevel) }))
}

/** Speech intervals: clips on unmuted audio tracks named "Voice". */
export function voiceRanges(p: Project): Range[] {
  return p.tracks.filter((t) => t.kind === 'audio' && t.name === 'Voice' && !t.isMuted).flatMap((t) => t.clips.filter((c) => !c.disabled && c.volume > 0).map((c) => ({ start: c.start, end: clipEnd(c) })))
}

export interface AudibleClip { clip: Clip; item: MediaItem; isMusic: boolean }

/** Clips that make sound: audio and video media on unmuted tracks. */
export function audibleClips(p: Project): AudibleClip[] {
  const media = new Map(p.media.map((m) => [m.id, m]))
  const out: AudibleClip[] = []
  for (const track of p.tracks) {
    if (track.kind === 'caption' || track.isMuted) continue
    for (const clip of track.clips) {
      if (clip.disabled || clip.volume === 0 || contentKind(clip.content) !== 'media') continue
      const item = media.get(contentValue(clip.content, 'media')!)
      if (!item || item.kind === 'image') continue
      out.push({ clip, item, isMusic: track.name !== 'Voice' })
    }
  }
  return out
}

/**
 * Mixes the project's sound into one stereo buffer. `decode` turns a media item into an AudioBuffer (or null when
 * it has no sound). Speed changes play the source faster or slower (pitch follows, as in the macOS app's export).
 */
export async function mixAudio(p: Project, decode: (item: MediaItem) => Promise<AudioBuffer | null>, sampleRate = 48000): Promise<AudioBuffer | null> {
  const clips = audibleClips(p)
  if (!clips.length) return null
  const duration = projectDuration(p)
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate)
  const voice = voiceRanges(p)
  let any = false
  const cache = new Map<string, Promise<AudioBuffer | null>>()
  for (const { clip, item, isMusic } of clips) {
    if (!cache.has(item.id)) cache.set(item.id, decode(item).catch(() => null))
    const buf = await cache.get(item.id)!
    if (!buf) continue
    any = true
    const src = ctx.createBufferSource()
    src.buffer = buf
    const gain = ctx.createGain()
    const pts = envelope(clip, isMusic ? voice : [], isMusic ? p.duckLevel : undefined)
    gain.gain.setValueAtTime(pts[0]?.gain ?? clip.volume, 0)
    for (const pt of pts) gain.gain.linearRampToValueAtTime(pt.gain, pt.time)
    if (hasSpeedRamp(clip)) {
      // Step the playback rate slice by slice, matching the video's slices.
      for (const s of rampSlices(clip.speedRamp!, sourceSpan(clip))) src.playbackRate.setValueAtTime(s.sourceLength / s.outputLength, clip.start + s.outputStart)
    } else src.playbackRate.value = clip.speed
    src.connect(gain).connect(ctx.destination)
    src.start(clip.start, clip.sourceIn, sourceSpan(clip))
    src.stop(clipEnd(clip))
  }
  return any ? ctx.startRendering() : null
}
