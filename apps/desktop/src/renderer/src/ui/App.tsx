import { useEffect, useState } from 'react'
import { loadBundledFonts } from '@engine/fonts'
import { useEditor } from '../store'
import { exportCurrentFrame, exportVideo, importMedia, openProject, saveProject } from '../actions'
import { runExportJobs } from '../testRunner'
import { Toolbar } from './Toolbar'
import { MediaPanel } from './MediaPanel'
import { PreviewPanel } from './PreviewPanel'
import { Inspector } from './Inspector'
import { Timeline } from './Timeline'
import { ExportDialog } from './ExportDialog'

export function App() {
  const [ready, setReady] = useState(false)
  const error = useEditor((s) => s.error)
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)

  useEffect(() => {
    window.api.info().then(async (info) => {
      document.documentElement.dataset.platform = info.platform
      await loadBundledFonts(`${info.sharedURL}/assets/fonts`)
      setReady(true)
      if (info.testJobs) await runExportJobs()
    })
  }, [])

  useEffect(() => { document.documentElement.lang = lang }, [lang])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, [contenteditable]')) return
      const s = useEditor.getState()
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo() }
      else if (mod && k === 'y') { e.preventDefault(); s.redo() }
      else if (mod && k === 's') { e.preventDefault(); saveProject(e.shiftKey) }
      else if (mod && k === 'o') { e.preventDefault(); openProject() }
      else if (mod && k === 'i') { e.preventDefault(); importMedia() }
      else if (mod && k === 'e') { e.preventDefault(); if (e.shiftKey) exportCurrentFrame(); else exportVideo() }
      else if (mod && k === 'n') { e.preventDefault(); s.newProject() }
      else if (mod) return
      else if (e.key === ' ') { e.preventDefault(); s.setPlaying(!s.playing) }
      else if (k === 's') s.splitAtPlayhead()
      else if (e.key === 'Delete' || e.key === 'Backspace') s.deleteSelected()
      else if (e.key === 'ArrowLeft') s.seek(s.playhead - (e.shiftKey ? 1 : 1 / s.project.fps))
      else if (e.key === 'ArrowRight') s.seek(s.playhead + (e.shiftKey ? 1 : 1 / s.project.fps))
      else if (e.key === 'Home') s.seek(0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="app">
      <Toolbar />
      <div className="workspace">
        <MediaPanel />
        {ready ? <PreviewPanel /> : <div className="preview" />}
        <Inspector />
      </div>
      <Timeline />
      <ExportDialog />
      {error && (
        <div className="toast" role="alert" onClick={() => useEditor.getState().setError(null)}>
          <strong>{t('common.error')}:</strong> {error}
        </div>
      )}
    </div>
  )
}
