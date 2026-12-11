import english from '@shared/learn/course.json'
import bangla from '@shared/learn/course-bn.json'

export type CourseLanguage = 'en' | 'bn'

export interface Lesson {
  id: string
  group: string
  title: string
  bn: string
  duration: number
  steps: { title: string; start: number; end: number; playbackStart?: number; spoken: string; captions: { start: number; end: number; text: string }[] }[]
}

function course(lessons: Lesson[]) {
  let duration = 0
  const starts = lessons.map((lesson) => {
    const start = duration
    duration += lesson.duration
    return start
  })
  return { lessons, starts, duration }
}

export const COURSES = { en: course(english), bn: course(bangla) }

export function coursePosition(seconds: number, language: CourseLanguage = 'en') {
  const { starts, duration } = COURSES[language]
  const time = Math.max(0, Math.min(duration, seconds))
  const index = Math.max(0, starts.findLastIndex((start) => start <= time + 0.001))
  return { index, seconds: Math.max(0, time - (starts[index] ?? 0)) }
}

/** Keep the same demonstration and approximate place within it when changing the narrated version. */
export function lessonPosition(from: Lesson, to: Lesson, seconds: number) {
  const index = Math.max(0, from.steps.findLastIndex((step) => step.start <= seconds))
  const previous = from.steps[index]
  const next = to.steps[index]
  if (!previous || !next) return 0
  const progress = Math.min(1, Math.max(0, (seconds - previous.start) / (previous.end - previous.start)))
  return next.start + progress * (next.end - next.start)
}

export function courseTime(seconds: number) {
  const whole = Math.floor(Math.max(0, seconds) + 0.001)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
