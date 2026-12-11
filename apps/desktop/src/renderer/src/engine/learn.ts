import course from '@shared/learn/course.json'

export interface Lesson {
  id: string
  group: string
  title: string
  bn: string
  duration: number
  steps: { title: string; start: number; end: number; spoken: string; captions: { start: number; end: number; text: string }[] }[]
}

export const LESSONS: Lesson[] = course
export const LESSON_STARTS = LESSONS.map((_lesson, index) => LESSONS.slice(0, index).reduce((sum, lesson) => sum + lesson.duration, 0))
export const COURSE_DURATION = LESSONS.reduce((sum, lesson) => sum + lesson.duration, 0)

export function coursePosition(seconds: number) {
  const time = Math.max(0, Math.min(COURSE_DURATION, seconds))
  const index = Math.max(0, LESSON_STARTS.findLastIndex((start) => start <= time + 0.001))
  return { index, seconds: Math.max(0, time - (LESSON_STARTS[index] ?? 0)) }
}

export function courseTime(seconds: number) {
  const whole = Math.floor(Math.max(0, seconds) + 0.001)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
