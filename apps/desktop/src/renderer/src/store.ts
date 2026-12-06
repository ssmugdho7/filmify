import { create } from 'zustand'
import type { AspectPreset, Clip, Content, MediaItem, Project, ShapeKind, Track } from '@engine/model'
import {
  clipEnd, contentKind, contentValue, gradientContent, mediaContent, newClip, newProject, newShapeLayer, newTextLayer,
  newTrack, parseProject, pathToFileURL, projectDuration, rgba, serializeProject, shapeContent, solidContent, textContent, uuid
} from '@engine/model'
import { splitClip } from '@engine/timing'
import { probeMedia } from '@engine/media'
import type { Lang } from './i18n'
import { translate } from './i18n'

export interface ExportJob { presetId: string; name: string; path: string; progress: number; done: boolean; error?: string }
export interface ExportState { phase: 'choose' | 'running' | 'done'; jobs: ExportJob[]; abort?: AbortController }

interface EditorState {
  project: Project
  path: string | null
  dirty: boolean
  selectedId: string | null
  playhead: number
  playing: boolean
  lang: Lang
  pxPerSecond: number
  error: string | null
  exportState: ExportState | null
  undoStack: Project[]
  redoStack: Project[]

  t: (key: string) => string
  edit: (change: (p: Project) => Project | void) => void
  undo: () => void
  redo: () => void
  select: (id: string | null) => void
  seek: (t: number) => void
  setPlaying: (v: boolean) => void
  setLang: (l: Lang) => void
  setZoom: (px: number) => void
  setError: (e: string | null) => void
  setExportState: (s: ExportState | null) => void

  newProject: () => void
  loadProject: (text: string, path: string | null) => void
  saveText: () => string
  markSaved: (path: string) => void
  importFiles: (paths: string[]) => Promise<MediaItem[]>
  addMediaToTimeline: (item: MediaItem, at?: number, trackIndex?: number) => void
  addText: (text?: string) => void
  /** Adds a ready-made layer on a free overlay track. */
  addLayer: (clip: Clip) => void
  /** Adds a sound at the playhead on the SFX track (or the music track for music) and the sound to the media list. */
  addSound: (item: MediaItem, music: boolean) => void
  addShape: (kind: ShapeKind) => void
  addBackground: (kind: 'solid' | 'gradient') => void
  updateClip: (id: string, change: (c: Clip) => Clip) => void
  moveClip: (id: string, toTrack: number, start: number) => void
  splitAtPlayhead: () => void
  deleteSelected: () => void
  setAspect: (a: AspectPreset) => void
}

const clone = (p: Project): Project => structuredClone(p)

export function findClip(p: Project, id: string | null): { clip: Clip; track: Track; ti: number; ci: number } | null {
  if (!id) return null
  for (let ti = 0; ti < p.tracks.length; ti++) {
    const ci = p.tracks[ti].clips.findIndex((c) => c.id === id)
    if (ci >= 0) return { clip: p.tracks[ti].clips[ci], track: p.tracks[ti], ti, ci }
  }
  return null
}

const savedLang = (localStorage.getItem('lang') as Lang | null) ?? (navigator.language.startsWith('bn') ? 'bn' : 'en')

export const useEditor = create<EditorState>((set, get) => ({
  project: newProject(),
  path: null,
  dirty: false,
  selectedId: null,
  playhead: 0,
  playing: false,
  lang: savedLang,
  pxPerSecond: 80,
  error: null,
  exportState: null,
  undoStack: [],
  redoStack: [],

  t: (key) => translate(get().lang, key),

  edit: (change) => {
    const before = get().project
    const draft = clone(before)
    const result = change(draft) ?? draft
    set((s) => ({ project: result, dirty: true, undoStack: [...s.undoStack.slice(-199), before], redoStack: [] }))
  },
  undo: () => {
    const { undoStack, project, redoStack } = get()
    const prev = undoStack[undoStack.length - 1]
    if (prev) set({ project: prev, undoStack: undoStack.slice(0, -1), redoStack: [...redoStack, project], dirty: true })
  },
  redo: () => {
    const { undoStack, project, redoStack } = get()
    const next = redoStack[redoStack.length - 1]
    if (next) set({ project: next, redoStack: redoStack.slice(0, -1), undoStack: [...undoStack, project], dirty: true })
  },
  select: (id) => set({ selectedId: id }),
  seek: (t) => set({ playhead: Math.min(Math.max(t, 0), projectDuration(get().project)) }),
  setPlaying: (v) => set({ playing: v }),
  setLang: (l) => { localStorage.setItem('lang', l); set({ lang: l }) },
  setZoom: (px) => set({ pxPerSecond: Math.min(Math.max(px, 10), 600) }),
  setError: (e) => set({ error: e }),
  setExportState: (s) => set({ exportState: s }),

  newProject: () => set({ project: newProject(), path: null, dirty: false, selectedId: null, playhead: 0, undoStack: [], redoStack: [] }),
  loadProject: (text, path) => {
    const project = parseProject(text)
    set({ project, path, dirty: false, selectedId: null, playhead: 0, undoStack: [], redoStack: [] })
  },
  saveText: () => serializeProject(get().project),
  markSaved: (path) => set({ path, dirty: false }),

  importFiles: async (paths) => {
    const items: MediaItem[] = []
    for (const path of paths) {
      const info = await probeMedia(path)
      if (!info) { get().setError(`${translate(get().lang, 'common.error')}: ${path}`); continue }
      items.push({ id: uuid(), url: pathToFileURL(path), kind: info.kind, duration: info.duration || 5 })
    }
    if (items.length) get().edit((p) => { p.media.push(...items) })
    return items
  },

  addMediaToTimeline: (item, at, trackIndex) => {
    get().edit((p) => {
      let ti = trackIndex ?? p.tracks.findIndex((t) => t.kind === (item.kind === 'audio' ? 'audio' : 'visual'))
      if (ti < 0) { p.tracks.push(newTrack(item.kind === 'audio' ? 'audio' : 'visual', item.kind === 'audio' ? 'Music' : 'Video')); ti = p.tracks.length - 1 }
      const start = at ?? Math.max(0, ...p.tracks[ti].clips.map(clipEnd))
      const clip = newClip(mediaContent(item.id), start, item.duration)
      p.tracks[ti].clips.push(clip)
      set({ selectedId: clip.id })
    })
  },

  addText: (text) => addOverlay(newClip(textContent(newTextLayer(text ?? (get().lang === 'bn' ? 'আপনার লেখা' : 'Your text'), { fontName: 'Hind Siliguri Bold' })), get().playhead, 4)),
  addLayer: (clip) => addOverlay(clip),
  addSound: (item, music) => get().edit((p) => {
    p.media.push(item)
    const name = music ? 'Music' : 'SFX'
    let t = p.tracks.find((x) => x.kind === 'audio' && x.name === name)
    if (!t) { t = newTrack('audio', name); p.tracks.splice(p.tracks.map((x) => x.kind).lastIndexOf('audio') + 1, 0, t) }
    const start = music ? 0 : get().playhead
    const length = music ? Math.min(item.duration, Math.max(projectDuration(p), 10)) : item.duration
    t.clips.push(newClip(mediaContent(item.id), start, length, music ? { fadeIn: 0.4, fadeOut: 1.5, volume: 0.8 } : { volume: 0.7 }))
    if (music && p.duckLevel === undefined) p.duckLevel = 0.25
  }),
  addShape: (kind) => addOverlay(newClip(shapeContent(newShapeLayer(kind)), get().playhead, 4)),
  addBackground: (kind) => {
    const content: Content = kind === 'solid' ? solidContent(rgba(0.12, 0.14, 0.22)) : gradientContent({ colors: [rgba(0.98, 0.25, 0.45), rgba(0.35, 0.2, 0.95)], angle: 120, drift: 6 })
    const clip = newClip(content, get().playhead, 5)
    get().edit((p) => { p.tracks[0].clips.push(clip) })
    set({ selectedId: clip.id })
  },

  updateClip: (id, change) => get().edit((p) => {
    const f = findClip(p, id)
    if (f) p.tracks[f.ti].clips[f.ci] = change(f.clip)
  }),

  moveClip: (id, toTrack, start) => get().edit((p) => {
    const f = findClip(p, id)
    if (!f) return
    const target = p.tracks[toTrack]
    const moved = { ...f.clip, start: Math.max(0, start) }
    // Clips only move between tracks of the same kind.
    if (target && target.kind === f.track.kind && toTrack !== f.ti) {
      p.tracks[f.ti].clips.splice(f.ci, 1)
      target.clips.push(moved)
    } else p.tracks[f.ti].clips[f.ci] = moved
  }),

  splitAtPlayhead: () => {
    const { playhead, selectedId } = get()
    get().edit((p) => {
      for (const track of p.tracks) {
        const i = track.clips.findIndex((c) => (selectedId ? c.id === selectedId : true) && playhead > c.start && playhead < clipEnd(c))
        if (i < 0) continue
        const parts = splitClip(track.clips[i], playhead, uuid())
        if (parts) { track.clips.splice(i, 1, ...parts); return }
      }
    })
  },

  deleteSelected: () => {
    const id = get().selectedId
    if (!id) return
    get().edit((p) => { for (const t of p.tracks) t.clips = t.clips.filter((c) => c.id !== id) })
    set({ selectedId: null })
  },

  setAspect: (a) => get().edit((p) => { p.aspect = a; p.customSize = undefined })
}))

/** Puts a new layer on the lowest overlay track that is free for its whole length, adding a track if none is. */
function addOverlay(clip: Clip): void {
  const s = useEditor.getState()
  s.edit((p) => {
    const free = (t: Track) => t.clips.every((c) => clipEnd(c) <= clip.start || c.start >= clipEnd(clip))
    let ti = p.tracks.findIndex((t, i) => t.kind === 'visual' && i > 0 && free(t))
    if (ti < 0) {
      // New tracks go above the last visual track.
      const lastVisual = p.tracks.map((t) => t.kind).lastIndexOf('visual')
      const n = p.tracks.filter((t) => t.kind === 'visual').length
      p.tracks.splice(lastVisual + 1, 0, newTrack('visual', `Overlay ${n}`))
      ti = lastVisual + 1
    }
    p.tracks[ti].clips.push(clip)
  })
  useEditor.setState({ selectedId: clip.id })
}

/** Track names the macOS app creates, translated; anything the user typed stays as it is. */
export function trackName(name: string, t: (k: string) => string): string {
  const m = name.match(/^(Video|Overlay)(?: (\d+))?$/)
  if (m) return `${t(m[1] === 'Video' ? 'track.video' : 'track.overlay')}${m[2] ? ' ' + m[2] : ''}`
  const known: Record<string, string> = { Music: 'track.music', Captions: 'track.captions', Voice: 'track.voice', Logo: 'tool.logo', Text: 'tool.text', SFX: 'sfx.title' }
  return known[name] ? t(known[name]) : name
}

export const clipLabel = (p: Project, c: Clip, t: (k: string) => string): string => {
  switch (contentKind(c.content)) {
    case 'media': { const m = p.media.find((x) => x.id === contentValue(c.content, 'media')); return m ? decodeURIComponent(m.url.split('/').pop() ?? '') : '?' }
    case 'text': return contentValue(c.content, 'text')!.text
    case 'shape': return t(`shape.${contentValue(c.content, 'shape')!.kind}`)
    case 'solid': return t('desk.solid')
    case 'gradient': return t('desk.gradient')
    case 'logo': return t('tool.logo')
    case 'carousel': return t('tool.carousel')
    case 'visualizer': return t('clip.visualizer')
    default: return contentKind(c.content)
  }
}
