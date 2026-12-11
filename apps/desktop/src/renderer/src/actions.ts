// Commands used by the toolbar, menus and keyboard shortcuts.
import { exportFrame, exportMP4 } from '@engine/exporter'
import { findClip, useEditor, type ExportJob, type ExportState } from './store'
import { encodeWAV } from '@engine/ai'
import { insertStill, replaceMedia } from '@engine/edit'
import { contentValue, fileURLToPath, mediaContent, newClip, pathToFileURL, uuid, type MediaItem, type Project } from '@engine/model'
import { probeMedia } from '@engine/media'
import { voiceTrack } from '@engine/scriptToVideo'
import type { VoiceFX } from '@engine/voicefx'
import { PLATFORMS, type ReframeMode } from '@engine/presets'

const s = () => useEditor.getState()
const safeName = (n: string) => n.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Untitled'

let saving = false
let replacing = false

async function replaceProject(replace: () => Promise<boolean>): Promise<boolean> {
  if (replacing || saving || s().tour || s().exportState) return false
  replacing = true
  try {
    if (s().dirty) {
      const choice = await window.api.confirmProjectChanges(s().lang)
      if (choice === 'cancel' || (choice === 'save' && !(await saveProject()))) return false
    }
    return await replace()
  } catch (e) {
    s().setError(String(e))
    return false
  } finally {
    replacing = false
  }
}

export async function createProject(): Promise<boolean> {
  return replaceProject(async () => { s().newProject(); return true })
}

export async function openDraft(project: Project): Promise<boolean> {
  return buildAndOpenDraft(async () => project)
}

export async function buildAndOpenDraft(build: () => Promise<Project | null>): Promise<boolean> {
  return replaceProject(async () => {
    const project = await build()
    if (!project) return false
    s().newProject()
    useEditor.setState({ project, dirty: true, guide: null, startAction: null })
    return true
  })
}

export async function openProject(): Promise<boolean> {
  return replaceProject(async () => {
    const r = await window.api.openProject()
    if (!r) return false
    s().loadProject(r.text, r.path)
    return true
  })
}

export async function saveProject(as = false): Promise<boolean> {
  if (saving || s().tour) return false
  saving = true
  try {
    let path = s().path
    if (!path || as) path = await window.api.saveDialog(`${safeName(s().project.name)}.filmify.json`, 'project')
    if (!path) return false
    const saved = s().project
    await window.api.writeProject(path, s().saveText())
    s().markSaved(path, saved)
    return !s().dirty
  } catch (e) {
    s().setError(String(e))
    return false
  } finally {
    saving = false
  }
}

export async function importMedia(): Promise<void> {
  const paths = await window.api.openMedia()
  if (paths.length) await s().importFiles(paths)
}

/** Writes positioned chunks from the exporter straight to a file through the main process. */
export async function fileWritable(path: string, staged = false): Promise<{ writable: WritableStream<{ type: 'write'; data: Uint8Array; position: number }>; close: (commit?: boolean) => Promise<void> }> {
  const id = await window.api.fileOpen(path, staged)
  const writable = new WritableStream<{ type: 'write'; data: Uint8Array; position: number }>({
    write: (chunk) => window.api.fileWrite(id, chunk.position, chunk.data)
  })
  return { writable, close: (commit) => window.api.fileClose(id, commit) }
}

/** Opens the export sheet (pick platforms and how to reframe). */
export function exportVideo(): void {
  const st = s()
  if (st.exportState || st.tour) return
  if (!st.project.tracks.some((t) => t.clips.length) && !st.project.captions.length) {
    st.setError(st.t('export.empty'))
    return
  }
  st.setExportState({ phase: 'choose', jobs: [] })
}

/** Exports the project once per chosen platform. One platform asks for a file name; several ask for a folder. */
export async function runExports(presetIds: string[], mode: ReframeMode, frameRate?: number, videoBitrate?: number): Promise<void> {
  const project = s().project
  const presets = presetIds.map((id) => PLATFORMS.find((p) => p.id === id)!).filter(Boolean)
  if (!presets.length) return
  const base = safeName(project.name)
  let jobs: ExportJob[]
  if (presets.length === 1) {
    const path = await window.api.saveDialog(`${base}${presets[0].id === 'master' ? '' : '-' + presets[0].id}.mp4`, 'video')
    if (!path) return
    jobs = [{ presetId: presets[0].id, name: presets[0].name, path, progress: 0, done: false }]
  } else {
    const folder = await window.api.chooseFolder()
    if (!folder) return
    const sep = folder.includes('\\') ? '\\' : '/'
    jobs = presets.map((p) => ({ presetId: p.id, name: p.name, path: `${folder}${sep}${base}-${p.id}.mp4`, progress: 0, done: false }))
  }
  const abort = new AbortController()
  const update = (i: number, patch: Partial<ExportJob>, phase: ExportState['phase'] = 'running') => {
    jobs = jobs.map((j, k) => (k === i ? { ...j, ...patch } : j))
    s().setExportState({ phase, jobs, abort })
  }
  update(0, {})
  for (let i = 0; i < jobs.length; i++) {
    if (abort.signal.aborted) { update(i, { done: true, error: s().t('export.cancelled') }); continue }
    try {
      const out = await fileWritable(jobs[i].path, true)
      let complete = false
      try {
        await exportMP4(project, {
          writable: out.writable, signal: abort.signal, preset: presets[i], reframe: mode, frameRate, videoBitrate,
          onProgress: (progress) => update(i, { progress })
        })
        abort.signal.throwIfAborted()
        complete = true
      } finally {
        await out.close(complete)
      }
      update(i, { progress: 1, done: true })
    } catch (e) {
      update(i, { done: true, error: abort.signal.aborted ? s().t('export.cancelled') : String(e) })
    }
  }
  s().setExportState({ phase: 'done', jobs })
}

export async function exportCurrentFrame(): Promise<void> {
  const path = await window.api.saveDialog(`${safeName(s().project.name)}-frame.png`, 'image')
  if (!path) return
  try {
    const blob = await exportFrame(s().project, s().playhead, /\.jpe?g$/i.test(path) ? 'image/jpeg' : 'image/png')
    await window.api.writeBytes(path, new Uint8Array(await blob.arrayBuffer()))
    window.api.showInFolder(path)
  } catch (e) { s().setError(String(e)) }
}

/** Logo menu: the Brand Kit logo (or a watermark), or a picture from a file, for the whole video. */
export async function addLogoLayer(source: 'brand' | 'watermark' | 'file'): Promise<void> {
  let path: string | null | undefined
  if (source === 'file') {
    path = (await window.api.openMedia()).find((x) => /\.(png|jpe?g|webp|gif|svg)$/i.test(x))
    if (!path) return
  } else {
    path = (await window.api.brand()).logoPath
    if (!path) { s().setError(s().t('brand.noLogo')); return }
  }
  const { addLogo } = await import('@engine/layers')
  let id = ''
  s().edit((p) => { id = addLogo(p, path!, source === 'watermark').id })
  useEditor.setState({ selectedId: id })
}

/** A 3D carousel of every photo in the project, at the playhead. */
export async function addCarousel(): Promise<void> {
  const { carouselClip } = await import('@engine/layers')
  const clip = carouselClip(s().project, s().playhead)
  if (!clip) { s().setError(s().t('desk.needPhotos')); return }
  s().addLayer(clip)
}

/** Picks files and puts them straight on the timeline (pictures and videos on the main track, sounds on Music). */
export async function importToTimeline(paths?: string[]): Promise<number> {
  const files = paths ?? await window.api.openMedia()
  if (!files.length) return 0
  const wasEmpty = s().project.tracks.every((t) => !t.clips.length)
  const items = await s().importFiles(files)
  // An empty project takes the shape of the first video added (portrait phone video → 9:16, and so on).
  if (wasEmpty) {
    const first = items.find((m) => m.kind === 'video')
    const info = first && await probeMedia(fileURLToPath(first.url))
    if (info?.width && info.height) {
      const r = info.width / info.height
      s().setAspect(r < 0.7 ? 'portrait9x16' : r < 0.9 ? 'portrait4x5' : r < 1.2 ? 'square1x1' : 'landscape16x9')
    }
  }
  for (const item of items) {
    if (item.kind === 'audio') s().addSound(item, true)
    else s().addMediaToTimeline(useEditor.getState().project.media.find((m) => m.id === item.id)!)
  }
  return items.length
}

/** Adds recorded or imported narration on the Voice track at a specific timeline position. */
export function addNarration(path: string, duration: number, at: number): string | undefined {
  const item: MediaItem = { id: uuid(), url: pathToFileURL(path), kind: 'audio', duration }
  const clip = newClip(mediaContent(item.id), at, duration)
  const state = s()
  if (!state.edit((project) => {
    project.media.push(item)
    voiceTrack(project).clips.push(clip)
    if (project.duckLevel === undefined && project.tracks.some((track) => track.name === 'Music' && track.clips.length)) {
      project.duckLevel = 0.25
    }
  })) return
  state.select(clip.id)
  return clip.id
}

export async function importNarration(): Promise<void> {
  const { project, playhead, t } = s()
  try {
    const [path] = await window.api.openMedia('audio')
    if (!path) return
    const info = await probeMedia(path)
    if (s().project !== project) return
    if (info?.kind !== 'audio' || !Number.isFinite(info.duration) || info.duration <= 0) {
      s().setError(t('desk.unreadableAudio'))
      return
    }
    s().setPlaying(false)
    s().seek(playhead)
    addNarration(path, info.duration, playhead)
  } catch (error) {
    s().setError(String(error))
  }
}

/** Freeze frame: the selected video's picture at the playhead, held for 2 seconds there. */
export async function freezeFrame(): Promise<void> {
  const st = s()
  const f = findClip(st.project, st.selectedId)
  if (!f || st.playhead < f.clip.start || st.playhead > f.clip.start + f.clip.duration) return
  const solo = structuredClone(st.project)
  for (const t of solo.tracks) t.clips = t.clips.filter((c) => c.id === f.clip.id)
  solo.captions = []
  try {
    const blob = await exportFrame(solo, st.playhead, 'image/png')
    const path = await window.api.generatedPath('png')
    await window.api.writeBytes(path, new Uint8Array(await blob.arrayBuffer()))
    let id: string | null = null
    st.edit((p) => { id = insertStill(p, f.clip.id, st.playhead, { id: uuid(), url: pathToFileURL(path), kind: 'image', duration: 2 }) })
    if (id) useEditor.setState({ selectedId: id })
  } catch (e) { st.setError(String(e)) }
}

/**
 * Voice clean-up and effects: renders the clip's original sound through the effect into a new WAV and swaps it in.
 * The original file is kept; choosing no clean-up and no effect swaps the original back.
 */
export async function applyVoiceFX(clipId: string, fx: VoiceFX): Promise<void> {
  const st = s()
  const f = findClip(st.project, clipId)
  const now = f && st.project.media.find((m) => m.id === contentValue(f.clip.content, 'media'))
  if (!f || !now) return
  const original = st.project.media.find((m) => m.id === now.derivedFrom) ?? now
  if (!fx.clean && !fx.normalize && fx.effect === 'none') {
    if (original.id !== now.id) st.edit((p) => replaceMedia(p, clipId, original))
    return
  }
  const { decodeAudio } = await import('@engine/media')
  const buf = await decodeAudio(original, new OfflineAudioContext(1, 1, 48000))
  if (!buf) throw new Error(st.t('desk.unreadableAudio'))
  const { processVoice } = await import('@engine/voicefx')
  const chans = processVoice(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), buf.sampleRate, fx)
  const out = new AudioBuffer({ length: buf.length, numberOfChannels: chans.length, sampleRate: buf.sampleRate })
  chans.forEach((c, i) => out.copyToChannel(c as Float32Array<ArrayBuffer>, i))
  const path = await window.api.generatedPath('wav')
  await window.api.writeBytes(path, encodeWAV(out))
  const item: MediaItem = { id: uuid(), url: pathToFileURL(path), kind: 'audio', duration: original.duration, derivedFrom: original.id }
  st.edit((p) => replaceMedia(p, clipId, item))
}

export async function openRecent(path: string): Promise<boolean> {
  return replaceProject(async () => {
    s().loadProject(await window.api.readText(path), path)
    return true
  })
}
