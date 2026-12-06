// Commands used by the toolbar, menus and keyboard shortcuts.
import { exportFrame, exportMP4 } from '@engine/exporter'
import { useEditor, type ExportJob, type ExportState } from './store'
import { PLATFORMS, type ReframeMode } from '@engine/presets'

const s = () => useEditor.getState()
const safeName = (n: string) => n.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Untitled'

export async function openProject(): Promise<void> {
  const r = await window.api.openProject()
  if (!r) return
  try { s().loadProject(r.text, r.path) } catch (e) { s().setError(String(e)) }
}

export async function saveProject(as = false): Promise<void> {
  let path = s().path
  if (!path || as) path = await window.api.saveDialog(`${safeName(s().project.name)}.chalchitra.json`, 'project')
  if (!path) return
  await window.api.writeText(path, s().saveText())
  s().markSaved(path)
}

export async function importMedia(): Promise<void> {
  const paths = await window.api.openMedia()
  if (paths.length) await s().importFiles(paths)
}

/** Writes positioned chunks from the exporter straight to a file through the main process. */
export async function fileWritable(path: string): Promise<{ writable: WritableStream<{ type: 'write'; data: Uint8Array; position: number }>; close: () => Promise<void> }> {
  const id = await window.api.fileOpen(path)
  const writable = new WritableStream<{ type: 'write'; data: Uint8Array; position: number }>({
    write: (chunk) => window.api.fileWrite(id, chunk.position, chunk.data)
  })
  return { writable, close: () => window.api.fileClose(id) }
}

/** Opens the export sheet (pick platforms and how to reframe). */
export function exportVideo(): void {
  s().setExportState({ phase: 'choose', jobs: [] })
}

/** Exports the project once per chosen platform. One platform asks for a file name; several ask for a folder. */
export async function runExports(presetIds: string[], mode: ReframeMode): Promise<void> {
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
    const out = await fileWritable(jobs[i].path)
    try {
      await exportMP4(project, {
        writable: out.writable, signal: abort.signal, preset: presets[i], reframe: mode,
        onProgress: (progress) => update(i, { progress })
      })
      await out.close()
      update(i, { progress: 1, done: true })
    } catch (e) {
      await out.close()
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
