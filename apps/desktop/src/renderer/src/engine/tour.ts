// Guided tours and first-use tips. The content lives in shared/tours/tours.json (one entry per feature, each with
// steps that point at a control); a tour is a list of features. What the user finished or skipped, and which tips
// they have seen, is remembered in a small key-value store (localStorage in the app, a Map in tests).
import toursJson from '@shared/tours/tours.json'
import type { Page } from './intents'
import { gradientContent, newClip, newProject, newTextLayer, rgba, textContent, type MediaItem, type Project } from './model'

export type L = { en: string; bn: string }
export interface TourStep {
  target: string
  page: Page
  title: L
  text: L
  /** Open this tool panel first. */
  panel?: string
  /** Get the editor ready: 'sample' loads a sample project if it is empty, 'selectClip' also selects a clip. */
  prepare?: 'sample' | 'selectClip'
  /** A small "Try it" action on the sample project. */
  tryIt?: string
}
export interface Feature { id: string; group: 'editor' | 'pages'; page: Page; title: L; tip: L | null; steps: TourStep[] }
export interface TourDef { id: string; title: L; features: string[] }
export interface ToursFile { version: number; tours: TourDef[]; features: Feature[] }

export const TOURS = toursJson as unknown as ToursFile

export interface KV { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void; keys(): string[] }
export const memoryKV = (): KV => {
  const m = new Map<string, string>()
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k), keys: () => [...m.keys()] }
}
export const localKV = (): KV => ({
  get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v), remove: (k) => localStorage.removeItem(k),
  keys: () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(Boolean)
})

const PREFIX = 'tour.'
export type TourResult = 'done' | 'skipped'

/** The steps of a tour (by tour id) or of one feature (by feature id), in order. */
export function stepsOf(id: string, file: ToursFile = TOURS): TourStep[] {
  const tour = file.tours.find((t) => t.id === id)
  const ids = tour ? tour.features : [id]
  return ids.flatMap((f) => file.features.find((x) => x.id === f)?.steps ?? [])
}

export function titleOf(id: string, file: ToursFile = TOURS): L | null {
  return file.tours.find((t) => t.id === id)?.title ?? file.features.find((f) => f.id === id)?.title ?? null
}

export const tourResult = (kv: KV, id: string): TourResult | null => kv.get(PREFIX + id) as TourResult | null
export const finishTour = (kv: KV, id: string, result: TourResult) => kv.set(PREFIX + id, result)
/** The editor tour starts by itself the first time, until it is finished or skipped. */
export const shouldAutoStart = (kv: KV, id: string) => tourResult(kv, id) === null

export const tipSeen = (kv: KV, featureId: string) => kv.get(`tip.${featureId}`) === '1'
export const markTip = (kv: KV, featureId: string) => kv.set(`tip.${featureId}`, '1')
export function tipFor(kv: KV, featureId: string, file: ToursFile = TOURS): L | null {
  const f = file.features.find((x) => x.id === featureId)
  return f?.tip && !tipSeen(kv, featureId) ? f.tip : null
}

/** "Reset all tips": every tour and tip shows again. */
export function resetAll(kv: KV): void {
  for (const k of kv.keys()) if (k.startsWith(PREFIX) || k.startsWith('tip.')) kv.remove(k)
}

/** Features for the Learn page, filtered by a search in either language. */
export function searchFeatures(q: string, file: ToursFile = TOURS): Feature[] {
  const s = q.trim().toLowerCase()
  if (!s) return file.features
  return file.features.filter((f) => [f.id, f.title.en, f.title.bn, ...f.steps.flatMap((x) => [x.text.en, x.text.bn])].some((v) => v.toLowerCase().includes(s)))
}

/** Moving through a tour: index plus where Back/Next lead. */
export interface TourPos { id: string; index: number; total: number }
export const next = (p: TourPos): TourPos | null => (p.index + 1 < p.total ? { ...p, index: p.index + 1 } : null)
export const back = (p: TourPos): TourPos => ({ ...p, index: Math.max(0, p.index - 1) })

// MARK: - Sample project for "Try it"


/** Three coloured scenes, a title and (when given) a music bed: enough to try every tool without importing anything. */
export function sampleProject(bangla: boolean, music?: MediaItem): Project {
  const p = newProject()
  p.name = bangla ? 'নমুনা প্রজেক্ট' : 'Sample project'
  p.aspect = 'portrait9x16'
  const colors = [[rgba(0.98, 0.35, 0.3), rgba(0.95, 0.75, 0.2)], [rgba(0.2, 0.5, 0.95), rgba(0.4, 0.9, 0.8)], [rgba(0.55, 0.25, 0.9), rgba(0.95, 0.3, 0.6)]]
  p.tracks[0].clips = colors.map((c, i) => newClip(gradientContent({ colors: c, angle: 30 + i * 50, drift: 4 }), i * 4, 4))
  const title = newClip(textContent(newTextLayer(bangla ? 'আমার প্রথম ভিডিও' : 'My first video', { fontName: 'Hind Siliguri Bold', fontSize: 110, animation: 'popIn' })), 0.3, 3.5)
  p.tracks[1].clips = [title]
  if (music) {
    p.media.push(music)
    const t = p.tracks.find((x) => x.kind === 'audio')
    if (t) t.clips.push(newClip({ media: { _0: music.id } }, 0, 12, { volume: 0.6, fadeOut: 1.5 }))
  }
  return p
}
