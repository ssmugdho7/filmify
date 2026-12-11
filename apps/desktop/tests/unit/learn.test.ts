import { describe, expect, it } from 'vitest'
import { COURSES, coursePosition, lessonPosition, type CourseLanguage } from '@engine/learn'

describe('video course', () => {
  it.each(['en', 'bn'] as const)('maps the %s timeline to chapter boundaries and interior offsets', (language) => {
    const { lessons, starts, duration } = COURSES[language]
    expect(lessons.length).toBeGreaterThanOrEqual(28)
    expect(coursePosition(-1, language)).toEqual({ index: 0, seconds: 0 })
    starts.forEach((start, index) => {
      expect(coursePosition(start, language)).toEqual({ index, seconds: 0 })
      const interior = coursePosition(start + 2.5, language)
      expect(interior.index).toBe(index)
      expect(interior.seconds).toBeCloseTo(2.5, 6)
    })
    const last = coursePosition(duration + 1, language)
    expect(last.index).toBe(lessons.length - 1)
    expect(last.seconds).toBeCloseTo(lessons[last.index].duration, 6)
  })

  it('switches narration on the same step of the same chapter', () => {
    const english = COURSES.en.lessons
    const bengali = COURSES.bn.lessons
    expect(english.map(({ id }) => id)).toEqual(bengali.map(({ id }) => id))
    english.forEach((lesson, index) => {
      const localized = bengali[index]
      expect(lesson.steps.length).toBe(localized.steps.length)
      for (const [i, step] of lesson.steps.entries()) {
        const target = localized.steps[i]
        expect(lessonPosition(lesson, localized, step.start)).toBeCloseTo(target.start, 6)
        expect(lessonPosition(lesson, localized, (step.start + step.end) / 2)).toBeCloseTo((target.start + target.end) / 2, 6)
        expect(target.spoken).toMatch(/[\u0980-\u09ff]/)
      }
    })
  })

  it.each(['en', 'bn'] as const)('finishes the %s course with two full example exports', (language) => {
    const finale = COURSES[language].lessons.at(-1)!
    expect(finale.id).toBe('finale')
    expect(finale.steps).toHaveLength(2)
    for (const step of finale.steps) {
      expect(step.playbackStart).toBeGreaterThan(step.start)
      expect(step.playbackStart).toBeGreaterThanOrEqual(step.captions.at(-1)!.end)
      expect(step.end - step.playbackStart!).toBeGreaterThan(8)
    }
  })

  it.each(['en', 'bn'] satisfies CourseLanguage[])('keeps %s subtitles within the chapter and step', (language) => {
    const { lessons } = COURSES[language]
    expect(new Set(lessons.map((item) => item.id)).size).toBe(lessons.length)
    for (const item of lessons) {
      expect(item.steps.length).toBeGreaterThanOrEqual(item.id === 'finale' ? 2 : 3)
      for (const [index, step] of item.steps.entries()) {
        expect(step.start).toBe(index === 0 ? 0 : item.steps[index - 1].end)
        expect(step.end).toBeLessThanOrEqual(item.duration + 0.03)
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
