import { describe, expect, it } from 'vitest'
import { mediaContent, newClip, newProject, solidContent, rgba } from '@engine/model'
import { ease, rampStretch, sourceSpan, sourceTime, splitClip, stackedClips, transformAt, withSpeedRamp } from '@engine/timing'

describe('timing (same math as the macOS app)', () => {
  it('eases', () => {
    expect(ease('linear', 0.3)).toBeCloseTo(0.3)
    expect(ease('easeInOut', 0.5)).toBeCloseTo(0.5)
    expect(ease('easeOut', 2)).toBe(1)
  })

  it('interpolates keyframes and applies fades', () => {
    const c = newClip(solidContent(rgba(1, 0, 0)), 0, 4, { fadeIn: 1 })
    c.keyframes = [
      { id: 'a', time: 0, transform: { x: 0, y: 0.5, scale: 1, rotation: 0, opacity: 1 }, easing: 'linear' },
      { id: 'b', time: 2, transform: { x: 1, y: 0.5, scale: 2, rotation: 0, opacity: 1 }, easing: 'linear' }
    ]
    const tr = transformAt(c, 0.5)
    expect(tr.x).toBeCloseTo(0.25)
    expect(tr.scale).toBeCloseTo(1.25)
    expect(tr.opacity).toBeCloseTo(0.5)
    expect(transformAt(c, 3).x).toBe(1)
  })

  it('speed ramp 0.5 → 2 over 4 s of source lasts 4·ln4/1.5 s', () => {
    const c = withSpeedRamp(newClip(mediaContent('v'), 0, 4), [0.5, 2])
    expect(c.duration).toBeCloseTo((4 * Math.log(4)) / 1.5, 1)
    expect(sourceSpan(c)).toBeCloseTo(4, 6)
    expect(sourceTime(c, c.duration)).toBeCloseTo(4, 2)
    expect(rampStretch([1, 1])).toBeCloseTo(1)
  })

  it('splits a ramped clip into two halves that play the same source', () => {
    const c = withSpeedRamp(newClip(mediaContent('v'), 1, 4, { sourceIn: 2 }), [0.5, 2])
    const [a, b] = splitClip(c, 2.5, 'new')!
    expect(a.duration + b.duration).toBeCloseTo(c.duration)
    expect(b.sourceIn).toBeCloseTo(sourceTime(c, 1.5))
    expect(sourceTime(a, a.duration)).toBeCloseTo(b.sourceIn)
    expect(b.sourceIn + sourceSpan(b)).toBeCloseTo(2 + sourceSpan(c))
    expect(splitClip(c, 0.5, 'x')).toBeUndefined()
  })

  it('stacks by z, then track, then timeline order', () => {
    const p = newProject()
    const bottom = newClip(solidContent(rgba(0, 0, 0)), 0, 5)
    const top = newClip(solidContent(rgba(1, 1, 1)), 0, 5)
    const raised = newClip(solidContent(rgba(1, 0, 0)), 0, 5, { z: 1 })
    p.tracks[0].clips = [raised, bottom]
    p.tracks[1].clips = [top]
    expect(stackedClips(p, 1).map((c) => c.id)).toEqual([bottom.id, top.id, raised.id])
    p.tracks[1].isHidden = true
    expect(stackedClips(p, 1)).toHaveLength(2)
    expect(stackedClips(p, 5)).toHaveLength(0)
  })
})
