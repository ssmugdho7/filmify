// Timing math shared by preview and export. Ported from the macOS app (Interpolation.swift, SpeedRamp.swift,
// FrameRenderer.stackedClips) so both apps place and time everything the same way.
import type { Clip, Easing, Project, Transform } from './model'
import { clipEnd, uuid } from './model'

export function ease(e: Easing, t: number): number {
  const x = Math.min(Math.max(t, 0), 1)
  switch (e) {
    case 'linear': return x
    case 'easeIn': return x * x
    case 'easeOut': return 1 - (1 - x) * (1 - x)
    case 'easeInOut': return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
  }
}

/** Transform at a time local to the clip (0 = clip start), including fades. */
export function transformAt(clip: Clip, t: number, includeFades = true): Transform {
  let tr: Transform = { ...clip.baseTransform }
  const keys = [...clip.keyframes].sort((a, b) => a.time - b.time)
  if (keys.length) {
    const first = keys[0], last = keys[keys.length - 1]
    if (t <= first.time) tr = { ...first.transform }
    else if (t >= last.time) tr = { ...last.transform }
    else {
      const i = keys.findIndex((k) => k.time > t)
      const a = keys[i - 1], b = keys[i]
      const p = ease(b.easing, (t - a.time) / (b.time - a.time))
      const mix = (x: number, y: number) => x + (y - x) * p
      tr = { x: mix(a.transform.x, b.transform.x), y: mix(a.transform.y, b.transform.y), scale: mix(a.transform.scale, b.transform.scale),
        rotation: mix(a.transform.rotation, b.transform.rotation), opacity: mix(a.transform.opacity, b.transform.opacity),
        stretchX: mix(a.transform.stretchX ?? 1, b.transform.stretchX ?? 1), stretchY: mix(a.transform.stretchY ?? 1, b.transform.stretchY ?? 1) }
    }
  }
  if (!includeFades) return tr
  let fade = 1
  if (clip.fadeIn > 0) fade = Math.min(fade, t / clip.fadeIn)
  if (clip.fadeOut > 0) fade = Math.min(fade, (clip.duration - t) / clip.fadeOut)
  tr.opacity *= Math.min(Math.max(fade, 0), 1)
  return tr
}

/** Changes the visible transform, editing a keyframe at the playhead when the clip is animated. */
export function patchTransform(clip: Clip, localTime: number, patch: Partial<Transform>): Clip {
  if (!clip.keyframes.length) return { ...clip, baseTransform: { ...clip.baseTransform, ...patch } }
  const time = Math.max(0, Math.min(clip.duration, localTime))
  const index = clip.keyframes.findIndex((key) => Math.abs(key.time - time) < 0.02)
  const keys = [...clip.keyframes]
  if (index >= 0) keys[index] = { ...keys[index], transform: { ...keys[index].transform, ...patch } }
  else keys.push({ id: uuid(), time, easing: 'easeInOut', transform: { ...transformAt(clip, time, false), ...patch } })
  return { ...clip, keyframes: keys }
}

/** Visual clips on screen at `time`, bottom first: by `z`, then track order, then timeline order. */
export function stackedClips(p: Project, time: number): Clip[] {
  const items: { clip: Clip; key: [number, number, number] }[] = []
  p.tracks.forEach((track, ti) => {
    if (track.kind !== 'visual' || track.isHidden) return
    track.clips.forEach((clip, ci) => { if (!clip.disabled && time >= clip.start && time < clipEnd(clip)) items.push({ clip, key: [clip.z ?? 0, ti, ci] }) })
  })
  items.sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2])
  return items.map((i) => i.clip)
}

// MARK: - Speed ramps

export const SPEED_SLICES = 64
export const MIN_SPEED = 0.1, MAX_SPEED = 8
export const clampSpeed = (v: number) => Math.min(Math.max(v, MIN_SPEED), MAX_SPEED)

export function rampSpeed(ramp: number[], u: number): number {
  if (ramp.length <= 1) return clampSpeed(ramp[0] ?? 1)
  const x = Math.min(Math.max(u, 0), 1) * (ramp.length - 1)
  const i = Math.min(Math.floor(x), ramp.length - 2), f = x - i
  return clampSpeed(ramp[i] + (ramp[i + 1] - ramp[i]) * f)
}

/** Timeline seconds per source second, averaged over the whole clip. */
export function rampStretch(ramp: number[]): number {
  let s = 0
  for (let i = 0; i < SPEED_SLICES; i++) s += 1 / rampSpeed(ramp, (i + 0.5) / SPEED_SLICES)
  return s / SPEED_SLICES
}

export interface RampSlice { sourceStart: number; sourceLength: number; outputStart: number; outputLength: number }

export function rampSlices(ramp: number[], sourceSpan: number): RampSlice[] {
  const len = sourceSpan / SPEED_SLICES
  const out: RampSlice[] = []
  let t = 0
  for (let i = 0; i < SPEED_SLICES; i++) {
    const o = len / rampSpeed(ramp, (i + 0.5) / SPEED_SLICES)
    out.push({ sourceStart: i * len, sourceLength: len, outputStart: t, outputLength: o })
    t += o
  }
  return out
}

export const hasSpeedRamp = (c: Clip) => (c.speedRamp?.length ?? 0) >= 2

/** Seconds of source media this clip plays. */
export function sourceSpan(c: Clip): number {
  return hasSpeedRamp(c) ? c.duration / rampStretch(c.speedRamp!) : c.duration * c.speed
}

/** Time in the source media shown at a time local to the clip. */
export function sourceTime(c: Clip, t: number): number {
  if (!hasSpeedRamp(c)) return c.sourceIn + t * c.speed
  const slices = rampSlices(c.speedRamp!, sourceSpan(c))
  let s: RampSlice | undefined
  for (const x of slices) if (x.outputStart <= t) s = x
  if (!s) return c.sourceIn
  const f = Math.min(Math.max((t - s.outputStart) / s.outputLength, 0), 1)
  return c.sourceIn + s.sourceStart + f * s.sourceLength
}

/** Sets or clears the speed curve, keeping the same stretch of source and adjusting the clip's length. */
export function withSpeedRamp(c: Clip, ramp: number[] | undefined): Clip {
  const span = sourceSpan(c)
  if (ramp && ramp.length >= 2) {
    const r = ramp.map(clampSpeed)
    return { ...c, speedRamp: r, duration: span * rampStretch(r) }
  }
  return { ...c, speedRamp: undefined, duration: span / c.speed }
}

/** Splits a clip at a timeline time; ramped clips become two constant-speed halves. Returns undefined if `t` is outside. */
export function splitClip(o: Clip, t: number, newID: string): [Clip, Clip] | undefined {
  if (t <= o.start || t >= clipEnd(o)) return undefined
  const cut = sourceTime(o, t - o.start)
  const a: Clip = { ...o, duration: t - o.start }
  const b: Clip = { ...o, id: newID, start: t, duration: clipEnd(o) - t, sourceIn: cut, transitionIn: 'none',
    keyframes: o.keyframes.map((k) => ({ ...k, time: k.time - (t - o.start) })) }
  if (hasSpeedRamp(o)) {
    a.speedRamp = undefined; b.speedRamp = undefined
    a.speed = (cut - o.sourceIn) / Math.max(a.duration, 0.001)
    b.speed = (o.sourceIn + sourceSpan(o) - cut) / Math.max(b.duration, 0.001)
  }
  return [a, b]
}
