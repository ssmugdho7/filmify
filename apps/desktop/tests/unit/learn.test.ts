import { describe, expect, it } from 'vitest'
import { COURSE_DURATION, LESSONS, LESSON_STARTS, coursePosition } from '@engine/learn'

describe('video course', () => {
  it('maps the continuous timeline to chapter boundaries and interior offsets', () => {
    expect(LESSONS.length).toBeGreaterThanOrEqual(20)
    expect(coursePosition(-1)).toEqual({ index: 0, seconds: 0 })
    LESSON_STARTS.forEach((start, index) => {
      expect(coursePosition(start)).toEqual({ index, seconds: 0 })
      expect(coursePosition(start + 2.5)).toEqual({ index, seconds: 2.5 })
    })
    const last = coursePosition(COURSE_DURATION + 1)
    expect(last.index).toBe(LESSONS.length - 1)
    expect(last.seconds).toBeCloseTo(LESSONS[last.index].duration, 6)
  })

  it('keeps each transcript within the chapter and its step', () => {
    expect(new Set(LESSONS.map((item) => item.id)).size).toBe(LESSONS.length)
    for (const item of LESSONS) {
      expect(item.steps.length).toBeGreaterThanOrEqual(3)
      for (const [index, step] of item.steps.entries()) {
        expect(step.start).toBe(index === 0 ? 0 : item.steps[index - 1].end)
        expect(step.end).toBeLessThanOrEqual(item.duration + 0.02)
        expect(step.captions.length).toBeGreaterThan(0)
        for (const cue of step.captions) {
          expect(cue.start).toBeGreaterThanOrEqual(step.start)
          expect(cue.end).toBeGreaterThan(cue.start)
          expect(cue.end).toBeLessThanOrEqual(step.end)
        }
      }
    }
  })
})
