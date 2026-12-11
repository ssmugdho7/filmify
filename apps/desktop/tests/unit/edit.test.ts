import { describe, expect, it } from 'vitest'
import { applyZoom, cutPoints, deleteClip, detachAudio, duplicate, insertStill, locate, reorderMain, setSpeed, setSpeedRamp, splitAt, toggleClipMute, transitionToAll, trimToTime, zoomCenter } from '../../src/renderer/src/engine/edit'
import { clipEnd, mediaContent, newClip, newProject, parseProject, projectDuration, serializeProject, type MediaItem } from '../../src/renderer/src/engine/model'
import { transformAt } from '@engine/timing'
import { denoise, normalizeGain, pitchShift, processVoice, timeStretch } from '../../src/renderer/src/engine/voicefx'

/** Three 5-second video clips end to end on the main track. */
function three() {
  const p = newProject()
  const item: MediaItem = { id: 'V', url: 'file:///v.mp4', kind: 'video', duration: 30 }
  p.media = [item]
  p.tracks[0].clips = [0, 1, 2].map((i) => newClip(mediaContent('V'), i * 5, 5, { sourceIn: i * 5, id: `C${i}` }))
  return p
}
const starts = (p: ReturnType<typeof newProject>) => p.tracks[0].clips.map((c) => [c.id, c.start, c.duration])

describe('editing', () => {
  it('splits and ripple-deletes a middle part with no gap left', () => {
    const p = three()
    const right = splitAt(p, 'C1', 7)!
    const tail = splitAt(p, right, 9)!
    expect(p.tracks[0].clips).toHaveLength(5)
    deleteClip(p, right)
    expect(projectDuration(p)).toBeCloseTo(13)
    expect(locate(p, tail)!.clip.start).toBeCloseTo(7)
    expect(locate(p, tail)!.clip.sourceIn).toBeCloseTo(9)
    expect(locate(p, 'C2')!.clip.start).toBeCloseTo(8)
  })

  it('trims to the playhead and keeps overlay tracks where they are', () => {
    const p = three()
    p.tracks[1].clips = [newClip(mediaContent('V'), 12, 2, { id: 'O' })]
    trimToTime(p, 'C0', 2, 'start')
    expect(locate(p, 'C1')!.clip.start).toBeCloseTo(3)
    expect(locate(p, 'O')!.clip.start).toBe(12)
    trimToTime(p, 'C2', 10, 'end') // C2 now runs 8–13
    expect(projectDuration(p)).toBeCloseTo(14) // overlay ends at 14
    expect(clipEnd(p.tracks[0].clips[2])).toBeCloseTo(10)
  })

  it('reorders, duplicates and changes speed on the magnetic main track', () => {
    const p = three()
    reorderMain(p, 'C2', 0)
    expect(starts(p).map((x) => x[0])).toEqual(['C2', 'C0', 'C1'])
    const copy = duplicate(p, 'C2')!
    expect(starts(p).map((x) => x[0])).toEqual(['C2', copy, 'C0', 'C1'])
    setSpeed(p, 'C0', 2)
    expect(locate(p, 'C0')!.clip.duration).toBeCloseTo(2.5)
    expect(locate(p, 'C1')!.clip.start).toBeCloseTo(12.5)
    setSpeedRamp(p, 'C1', [1, 4, 1])
    expect(locate(p, 'C1')!.clip.speedRamp).toEqual([1, 4, 1])
    expect(locate(p, 'C1')!.clip.duration).toBeLessThan(5)
  })

  it('applies a transition to every cut and lists the cuts', () => {
    const p = three()
    transitionToAll(p, 'whipPan', 0.4)
    expect(p.tracks[0].clips.map((c) => c.transitionIn)).toEqual(['none', 'whipPan', 'whipPan'])
    expect(cutPoints(p).map((c) => c.time)).toEqual([5, 10])
  })

  it('zooms in, punches in at a point and keeps the frame covered', () => {
    const p = three()
    applyZoom(p, 'C0', 'zoomIn', 1.5)
    const k = locate(p, 'C0')!.clip.keyframes
    expect(k.map((x) => x.transform.scale)).toEqual([1, 1.5])
    applyZoom(p, 'C1', 'punchIn', 2, 1, { x: 0.1, y: 0.9 })
    const pk = locate(p, 'C1')!.clip.keyframes
    expect(pk.map((x) => x.time)).toEqual([1, 1.25, 2.75, 3.05])
    expect(pk[1].transform.scale).toBe(2)
    expect(pk[1].transform.x).toBeCloseTo(0.9) // the point at x 0.1 stays at 0.1 on screen
    expect(zoomCenter(0.5, 0.5, 2)).toEqual({ x: 0.5, y: 0.5 })
    applyZoom(p, 'C1', 'none')
    expect(locate(p, 'C1')!.clip.keyframes).toHaveLength(0)
    // Asked for at the very end of the clip, the punch-in starts early enough to be seen.
    applyZoom(p, 'C2', 'punchIn', 1.5, 99)
    expect(locate(p, 'C2')!.clip.keyframes.length).toBeGreaterThanOrEqual(3)
  })

  it('holds a close-up and returns to the existing framing even near the end of a clip', () => {
    const p = three()
    const clip = p.tracks[0].clips[0]
    clip.baseTransform = { x: 0.42, y: 0.53, scale: 0.8, rotation: 0.12, opacity: 1, stretchY: 1.2 }
    const prior = clip.baseTransform
    applyZoom(p, clip.id, 'punchIn', 2, 1, { x: 0.35, y: 0.45 }, 2)
    const changed = p.tracks[0].clips[0]
    expect(transformAt(changed, 1, false)).toEqual(prior)
    expect(transformAt(changed, 2, false).scale).toBe(1.6)
    expect(transformAt(changed, 3.25, false).scale).toBe(1.6)
    expect(transformAt(changed, 4, false)).toEqual(prior)
    applyZoom(p, 'C1', 'punchIn', 2, 4.9, undefined, 5)
    const end = p.tracks[0].clips[1]
    expect(end.keyframes.at(-1)?.time).toBe(5)
    expect(end.keyframes.at(-1)?.transform.scale).toBe(1)
    expect(end.keyframes[1].transform.scale).toBe(2)
  })

  it('restores the same volume after reopening a muted project', () => {
    const p = three()
    const clip = p.tracks[0].clips[0]
    clip.volume = 0.65
    p.tracks[0].clips[0] = toggleClipMute(clip)
    const saved = parseProject(serializeProject(p)).tracks[0].clips[0]
    expect(saved.volume).toBe(0)
    expect(toggleClipMute(saved).volume).toBe(0.65)
  })

  it('detaches a video’s sound and inserts a freeze frame', () => {
    const p = three()
    const a = detachAudio(p, 'C1')!
    expect(locate(p, 'C1')!.clip.volume).toBe(0)
    expect(p.tracks[locate(p, a)!.ti].name).toBe('Voice')
    const still = insertStill(p, 'C0', 2, { id: 'S', url: 'file:///s.png', kind: 'image', duration: 2 })!
    expect(locate(p, still)!.clip.start).toBeCloseTo(2)
    expect(projectDuration(p)).toBeCloseTo(17)
  })
})

describe('voice effects', () => {
  const sr = 16000
  const tone = (f: number, secs = 1, amp = 0.3) => Float32Array.from({ length: sr * secs }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / sr))
  const zeroCrossHz = (x: Float32Array) => { let n = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) n++; return n / (x.length / sr) }
  const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length)

  it('normalizes quiet speech up and keeps peaks under -1 dBFS', () => {
    const g = normalizeGain(tone(200, 1, 0.01), sr)
    expect(g).toBeGreaterThan(10)
    expect(0.01 * g).toBeLessThanOrEqual(0.892)
  })

  it('stretches time without changing pitch, and shifts pitch without changing length', () => {
    const x = tone(220)
    const s = timeStretch(x, 1.5, sr)
    expect(s.length).toBe(x.length * 1.5)
    expect(zeroCrossHz(s.subarray(2000, 20000))).toBeCloseTo(220, -1)
    const up = pitchShift(x, 12, sr)
    expect(up.length).toBe(x.length)
    expect(zeroCrossHz(up.subarray(2000, 14000))).toBeGreaterThan(380)
    expect(zeroCrossHz(pitchShift(x, -12, sr).subarray(2000, 14000))).toBeLessThan(130)
  })

  it('turns steady hiss down while keeping the voice', () => {
    let seed = 1
    const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 0.02 }
    const x = Float32Array.from({ length: sr * 2 }, (_, i) => noise() + (i > sr ? 0.3 * Math.sin((2 * Math.PI * 300 * i) / sr) : 0))
    const y = denoise(x)
    expect(rms(y.subarray(2000, sr - 2000))).toBeLessThan(rms(x.subarray(2000, sr - 2000)) * 0.5)
    expect(rms(y.subarray(sr + 2000, 2 * sr - 2000))).toBeGreaterThan(rms(x.subarray(sr + 2000, 2 * sr - 2000)) * 0.8)
  })

  it('runs every effect and keeps the length', () => {
    for (const effect of ['deeper', 'higher', 'robot', 'echo', 'radio'] as const) {
      const [out] = processVoice([tone(200)], sr, { clean: true, normalize: true, effect })
      expect(out.length).toBe(sr)
      expect(Number.isFinite(rms(out))).toBe(true)
      expect(rms(out)).toBeGreaterThan(0.01)
    }
  })
})
