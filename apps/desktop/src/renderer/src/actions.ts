// Commands used by the toolbar, menus and keyboard shortcuts.
import { exportFrame, exportMP4 } from '@engine/exporter'
import { useEditor } from './store'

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

export async function exportVideo(): Promise<void> {
  const path = await window.api.saveDialog(`${safeName(s().project.name)}.mp4`, 'video')
  if (!path) return
  const abort = new AbortController()
  s().setExportState({ progress: 0, path, done: false, abort })
  const out = await fileWritable(path)
  try {
    await exportMP4(s().project, {
      writable: out.writable, signal: abort.signal,
      onProgress: (progress) => s().setExportState({ progress, path, done: false, abort })
    })
    await out.close()
    s().setExportState({ progress: 1, path, done: true })
  } catch (e) {
    await out.close()
    s().setExportState({ progress: 0, path, done: true, error: abort.signal.aborted ? s().t('export.cancelled') : String(e) })
  }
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
