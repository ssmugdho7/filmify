import { create } from 'zustand'
import type { AspectPreset, Clip, Content, MediaItem, Project, ShapeKind, Track } from '@engine/model'
import {
  clipEnd, contentKind, contentValue, gradientContent, mediaContent, newClip, newProject, newShapeLayer, newTextLayer,
  newTrack, parseProject, pathToFileURL, projectDuration, rgba, serializeProject, shapeContent, solidContent, textContent, uuid
} from '@engine/model'
import { deleteClip, isMainTrack, packMain, reorderMain, splitAt, addOverlayClip } from '@engine/edit'
import type { IntentID, Page } from '@engine/intents'
import type { TourPos } from '@engine/tour'
import { probeMedia } from '@engine/media'
import type { Lang } from './i18n'
import { translate } from './i18n'

export type ToolPanel = 'speed' | 'zoom' | 'transitions' | 'text' | 'stickers' | 'effects' | 'audio' | 'voice' | 'captions' | 'filters' | 'canvas' | 'background' | 'hooks' | 'volume' | 'project' | 'aiEdit' | 'annotate' | 'templates' | 'skills'
export type WorkspacePage = 'editor' | 'learn'

export function isWorkspacePage(page: Page): page is WorkspacePage {
  return page === 'editor' || page === 'learn'
}

export interface RecentProject { path: string; name: string; at: number }

export interface ExportJob { presetId: string; name: string; path: string; progress: number; done: boolean; error?: string }
export interface ExportState { phase: 'choose' | 'running' | 'done'; jobs: ExportJob[]; abort?: AbortController }

interface EditorState {
  project: Project
  path: string | null
  dirty: boolean
  selectedId: string | null
  selectedCaptionId: string | null
  playhead: number
  playing: boolean
  focusPreview: boolean
  captureActive: boolean
  lang: Lang
  pxPerSecond: number
  error: string | null
  exportState: ExportState | null
  undoStack: Project[]
  redoStack: Project[]
  page: Page
  aiSettingsOpen: boolean
  studioBusy: boolean
  /** The start-page choice whose steps show beside the editor ("How to do this"). */
  guide: IntentID | null
  panel: ToolPanel | null
  /** While set, a click on the preview picks a point (zoom to here) instead of moving the layer. */
  pickPoint: ((x: number, y: number) => void) | null
  recent: RecentProject[]
  /** What the editor does first when a start-page choice opens it. */
  startAction: 'import' | 'script' | null
  /** The guided tour being shown, if any. */
  tour: TourPos | null

  setPage: (p: Page) => void
  setGuide: (g: IntentID | null) => void
  setPanel: (p: ToolPanel | null) => void
  setPickPoint: (f: ((x: number, y: number) => void) | null) => void
  t: (key: string) => string
  edit: (change: (p: Project) => Project | void) => boolean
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
  markSaved: (path: string, saved: Project) => void
  importFiles: (paths: string[]) => Promise<MediaItem[]>
  addMediaToTimeline: (item: MediaItem, at?: number, trackIndex?: number, range?: { in: number; out: number }) => string | undefined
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

const loadRecent = (): RecentProject[] => { try { return JSON.parse(localStorage.getItem('recent') ?? '[]') } catch { return [] } }
function remember(path: string, name: string): RecentProject[] {
  const list = [{ path, name, at: Date.now() }, ...loadRecent().filter((r) => r.path !== path)].slice(0, 8)
  localStorage.setItem('recent', JSON.stringify(list))
  return list
}

const savedLang = (localStorage.getItem('lang') as Lang | null) ?? (navigator.language.startsWith('bn') ? 'bn' : 'en')

export const useEditor = create<EditorState>((set, get) => ({
  project: newProject(),
  path: null,
  dirty: false,
  selectedId: null,
  selectedCaptionId: null,
  playhead: 0,
  playing: false,
  focusPreview: false,
  captureActive: false,
  lang: savedLang,
  pxPerSecond: 80,
  error: null,
  exportState: null,
  undoStack: [],
  redoStack: [],
  page: 'editor',
  aiSettingsOpen: false,
  studioBusy: false,
  guide: null,
  panel: null,
  pickPoint: null,
  recent: loadRecent(),
  startAction: null,
  tour: null,

  setPage: (page) => {
    if (page === 'learn' && get().captureActive) return
    set({ page: isWorkspacePage(page) ? page : 'editor', panel: null, pickPoint: null, playing: false, focusPreview: false })
  },
  setGuide: (guide) => set({ guide }),
  setPanel: (panel) => set({ panel, pickPoint: null }),
  setPickPoint: (pickPoint) => set({ pickPoint }),

  t: (key) => translate(get().lang, key),

  edit: (change) => {
    const before = get().project
    const draft = clone(before)
    const result = change(draft) ?? draft
    for (const track of before.tracks) {
      if (!track.isLocked) continue
      const next = result.tracks.find((candidate) => candidate.id === track.id)
      const sameClips = next && JSON.stringify(track.clips) === JSON.stringify(next.clips)
      const sameCaptions = track.kind !== 'caption' || (before.captionStyle === result.captionStyle &&
        JSON.stringify(before.captions) === JSON.stringify(result.captions))
      if (!sameClips || !sameCaptions) { set({ error: get().t('studio.lockedTrack') }); return false }
    }
    set((s) => ({ project: result, dirty: true, undoStack: [...s.undoStack.slice(-199), before], redoStack: [] }))
    return true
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
  select: (id) => set({ selectedId: id, selectedCaptionId: null }),
  seek: (t) => set({ playhead: Math.min(Math.max(t, 0), projectDuration(get().project)) }),
  setPlaying: (v) => set({ playing: v }),
  setLang: (l) => { localStorage.setItem('lang', l); set({ lang: l }) },
  setZoom: (px) => set({ pxPerSecond: Math.min(Math.max(px, 0.5), 600) }),
  setError: (e) => set({ error: e }),
  setExportState: (s) => set({ exportState: s }),

  newProject: () => set({ project: newProject(), path: null, dirty: false, selectedId: null, selectedCaptionId: null, playhead: 0, playing: false, undoStack: [], redoStack: [] }),
  loadProject: (text, path) => {
    const project = parseProject(text)
    set({ project, path, dirty: false, selectedId: null, selectedCaptionId: null, playhead: 0, playing: false, undoStack: [], redoStack: [], ...(path ? { recent: remember(path, project.name) } : {}) })
  },
  saveText: () => serializeProject(get().project),
  markSaved: (path, saved) => set({ path, dirty: get().project !== saved, recent: remember(path, saved.name) }),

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

  addMediaToTimeline: (item, at, trackIndex, range) => {
    const sourceIn = range && item.kind !== 'image' ? Math.max(0, range.in) : 0
    const duration = (item.kind === 'image' ? 5 : Math.min(item.duration, range?.out ?? item.duration)) - sourceIn
    if (!Number.isFinite(duration) || duration <= 0) return
    let clipID: string | undefined
    const added = get().edit((p) => {
      let ti = trackIndex ?? p.tracks.findIndex((t) => t.kind === (item.kind === 'audio' ? 'audio' : 'visual'))
      if (ti < 0) { p.tracks.push(newTrack(item.kind === 'audio' ? 'audio' : 'visual', item.kind === 'audio' ? 'Music' : 'Video')); ti = p.tracks.length - 1 }
      const end = Math.max(0, ...p.tracks[ti].clips.map(clipEnd))
      let start = at ?? end
      if (isMainTrack(p, ti)) {
        const under = p.tracks[ti].clips.find((c) => start > c.start && start < clipEnd(c))
        // Source inserts cut at the playhead. A regular media-bin insert goes after the clip under it.
        if (under && range) splitAt(p, under.id, start)
        else start = under ? clipEnd(under) - 0.0001 : Math.min(start, end)
        for (const c of p.tracks[ti].clips) if (c.start >= start) c.start += duration
      }
      const clip = newClip(mediaContent(item.id), start, duration, { sourceIn })
      p.tracks[ti].clips.push(clip)
      if (isMainTrack(p, ti)) packMain(p)
      clipID = clip.id
    })
    if (added && clipID) { get().select(clipID); return clipID }
  },

  addText: (text) => addOverlay(newClip(textContent(newTextLayer(text ?? (get().lang === 'bn' ? 'আপনার লেখা' : 'Your text'), { fontName: 'Hind Siliguri Bold' })), get().playhead, 4)),
  addLayer: (clip) => addOverlay(clip),
  addSound: (item, music) => get().edit((p) => {
    if (!p.media.some((m) => m.id === item.id)) p.media.push(item)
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
    get().select(clip.id)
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
      if (isMainTrack(p, f.ti)) packMain(p)
    } else if (isMainTrack(p, f.ti)) {
      // On the main track, moving means changing the order: the clip goes where its middle lands.
      const mid = moved.start + moved.duration / 2
      const others = p.tracks[f.ti].clips.filter((c) => c.id !== id).sort((a, b) => a.start - b.start)
      reorderMain(p, id, others.filter((c) => c.start + c.duration / 2 < mid).length)
    } else p.tracks[f.ti].clips[f.ci] = moved
  }),

  splitAtPlayhead: () => {
    const { playhead, selectedId, project } = get()
    // The selected clip if the playhead is on it, otherwise the main-track clip under the playhead, otherwise any.
    const on = (c: Clip) => playhead > c.start + 0.01 && playhead < clipEnd(c) - 0.01
    const sel = findClip(project, selectedId)
    const target = sel && on(sel.clip) ? sel.clip
      : project.tracks.find((_, i) => isMainTrack(project, i))?.clips.find(on) ?? project.tracks.flatMap((t) => t.clips).find(on)
    if (!target) return
    let right: string | null = null
    if (get().edit((p) => { right = splitAt(p, target.id, playhead) }) && right) get().select(right)
  },

  deleteSelected: () => {
    const { selectedCaptionId, selectedId: id } = get()
    if (selectedCaptionId && !id) {
      if (get().edit((p) => { p.captions = p.captions.filter((cue) => cue.id !== selectedCaptionId) })) get().select(null)
      return
    }
    if (!id) return
    if (get().edit((p) => deleteClip(p, id))) {
      set({ selectedId: null, playhead: Math.min(get().playhead, projectDuration(get().project)) })
    }
  },

  setAspect: (a) => get().edit((p) => { p.aspect = a; p.customSize = undefined })
}))

/** Puts a new layer on the lowest overlay track that is free for its whole length, adding a track if none is. */
function addOverlay(clip: Clip): void {
  const s = useEditor.getState()
  s.edit((p) => { addOverlayClip(p, clip) })
  s.select(clip.id)
}

/** Track names the macOS app creates, translated; anything the user typed stays as it is. */
export function trackName(name: string, t: (k: string) => string): string {
  const m = name.match(/^(Video|Overlay)(?: (\d+))?$/)
  if (m) return `${t(m[1] === 'Video' ? 'track.video' : 'track.overlay')}${m[2] ? ' ' + m[2] : ''}`
  const known: Record<string, string> = { Annotations: 'ink.track', Music: 'track.music', Captions: 'track.captions', Voice: 'track.voice', Logo: 'tool.logo', Text: 'tool.text', SFX: 'sfx.title' }
  return known[name] ? t(known[name]) : name
}

export const clipLabel = (p: Project, c: Clip, t: (k: string) => string): string => {
  if (c.templateSlot) return c.templateSlot
  if (c.annotation) return `${t('ink.title')} · ${t(`ink.${c.annotation.kind}`)}`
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

// End-to-end tests read (and set up) the editor state through this; the renderer has no other secrets to protect.
;(globalThis as { __editor?: typeof useEditor }).__editor = useEditor
