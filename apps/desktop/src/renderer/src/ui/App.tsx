import { lazy, Suspense, useEffect, useState } from 'react'
import { loadBundledFonts } from '@engine/fonts'
import { useEditor } from '../store'
import { createProject, exportCurrentFrame, exportVideo, importToTimeline, openProject, saveProject } from '../actions'
import { runExportJobs } from '../testRunner'
import { ExportDialog } from './ExportDialog'
import { EditorPage } from './EditorPage'
import './content-studio.css'
import './studio-workspace.css'
import { TourOverlay } from './Tour'

const LearnPage = lazy(() => import('./LearnPage').then((module) => ({ default: module.LearnPage })))
const SettingsDialog = lazy(() => import('./SettingsDialog').then((module) => ({ default: module.SettingsDialog })))
const closeAISettings = () => useEditor.setState({ aiSettingsOpen: false })

export function App() {
  const [ready, setReady] = useState(false)
  const error = useEditor((s) => s.error)
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const exportState = useEditor((s) => s.exportState)
  const touring = useEditor((s) => !!s.tour)
  const focusPreview = useEditor((s) => s.focusPreview)
  const aiSettingsOpen = useEditor((s) => s.aiSettingsOpen)
  const page = useEditor((s) => s.page)
  const learning = page === 'learn'
  const inactive = touring || !!exportState || aiSettingsOpen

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
      const s = useEditor.getState()
      if (s.page === 'learn' || s.tour || s.exportState || s.aiSettingsOpen || target.closest('[role=dialog]')) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (target.closest('input, textarea, select, [contenteditable]') && !(mod && k === 's')) return
      if (s.focusPreview) {
        if (e.key === ' ') { if (!target.closest('button')) { e.preventDefault(); s.setPlaying(!s.playing) } }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          s.setPlaying(false)
          s.seek(s.playhead + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / s.project.fps))
        }
        return
      }
      if (target.closest('.media-panel') && (e.key === 'Delete' || e.key === 'Backspace' || (mod && k === 'g'))) return
      if (mod && k === 'g') { e.preventDefault(); s.groupSelection(!e.shiftKey) }
      else if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo() }
      else if (mod && k === 'y') { e.preventDefault(); s.redo() }
      else if (mod && k === 's') { e.preventDefault(); void saveProject(e.shiftKey) }
      else if (mod && k === 'o') { e.preventDefault(); void openProject() }
      else if (mod && k === 'i') { e.preventDefault(); void importToTimeline() }
      else if (mod && k === 'e') { e.preventDefault(); if (e.shiftKey) void exportCurrentFrame(); else exportVideo() }
      else if (mod && k === 'n') { e.preventDefault(); void createProject() }
      else if (mod) return
      else if (e.key === ' ' && !target.closest('button, summary')) { e.preventDefault(); s.setPlaying(!s.playing) }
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
    <div className={focusPreview ? 'app single-editor focus-preview' : 'app single-editor'}>
      <main className={learning ? "app-main page-learn" : "app-main page-editor"} inert={inactive}>
        <Suspense fallback={<p className="page hint" role="status">{t('common.working')}</p>}>
          {ready ? (learning ? <LearnPage /> : <EditorPage />) : <p className="page hint" role="status">{t('common.working')}</p>}
        </Suspense>
      </main>
      {aiSettingsOpen && <Suspense><SettingsDialog onClose={closeAISettings} /></Suspense>}
      {exportState && <ExportDialog />}
      <TourOverlay />
      {error && (
        <div className="toast" role="alert" onClick={() => useEditor.getState().setError(null)}>
          <strong>{t('common.error')}:</strong> {error}
        </div>
      )}
    </div>
  )
}
