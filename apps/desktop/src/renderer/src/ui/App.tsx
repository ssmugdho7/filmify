import { useEffect, useState } from 'react'
import { loadBundledFonts } from '@engine/fonts'
import { useEditor } from '../store'
import { exportCurrentFrame, exportVideo, importToTimeline, openProject, saveProject } from '../actions'
import { runExportJobs } from '../testRunner'
import { ExportDialog } from './ExportDialog'
import { HomePage } from './HomePage'
import { EditorPage } from './EditorPage'
import { AdMaker } from './AdMaker'
import { LearnPage, TourOverlay } from './Tour'
import { MyVoicesPage } from './MyVoicesPage'
import { BrandPage, CaptionsPage, MusicPage, Nav, RecordPage, SettingsPage, VoicePage } from './Pages'

export function App() {
  const [ready, setReady] = useState(false)
  const error = useEditor((s) => s.error)
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const page = useEditor((s) => s.page)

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
      const editing = s.page === 'editor'
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo() }
      else if (mod && k === 'y') { e.preventDefault(); s.redo() }
      else if (mod && k === 's') { e.preventDefault(); void saveProject(e.shiftKey) }
      else if (mod && k === 'o') { e.preventDefault(); void openProject().then(() => { if (useEditor.getState().path) useEditor.getState().setPage('editor') }) }
      else if (mod && k === 'i') { e.preventDefault(); s.setPage('editor'); void importToTimeline() }
      else if (mod && k === 'e') { e.preventDefault(); if (e.shiftKey) void exportCurrentFrame(); else exportVideo() }
      else if (mod && k === 'n') { e.preventDefault(); s.newProject(); s.setPage('home') }
      else if (mod || !editing) return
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
      <Nav />
      <main className={`app-main page-${page}`}>
        {page === 'home' && <HomePage />}
        {page === 'editor' && (ready ? <EditorPage /> : <div className="preview" />)}
        {page === 'ad' && <AdMaker />}
        {page === 'record' && <RecordPage />}
        {page === 'captions' && <CaptionsPage />}
        {page === 'voice' && <VoicePage />}
        {page === 'myVoices' && <MyVoicesPage />}
        {page === 'music' && <MusicPage />}
        {page === 'brand' && <BrandPage />}
        {page === 'settings' && <SettingsPage />}
        {page === 'learn' && <LearnPage />}
      </main>
      <ExportDialog />
      <TourOverlay />
      {error && (
        <div className="toast" role="alert" onClick={() => useEditor.getState().setError(null)}>
          <strong>{t('common.error')}:</strong> {error}
        </div>
      )}
    </div>
  )
}
