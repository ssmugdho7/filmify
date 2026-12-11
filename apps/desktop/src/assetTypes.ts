export type MotionAspect = 'landscape16x9' | 'portrait9x16' | 'square1x1'
export type MotionKind = 'type' | 'layout' | 'chart' | 'table' | 'transition' | 'texture' | 'scene'
export interface MotionAsset {
  id: string
  cat: MotionKind
  name: string
  tags?: string[]
}
export interface MotionSettings {
  id: string
  aspect: MotionAspect
  title: string
  detail: string
  lang: 'en' | 'bn'
  accent: string
  rows: { label: string; value: number }[]
  transparent: boolean
  seconds: number
}
export interface OpenFilmAudio {
  id: string
  name: string
  pack: string
  section: string
  tags: string[]
  seconds: number
  bpm: number | null
  sha: string
  bytes: number
  ext: string
}
