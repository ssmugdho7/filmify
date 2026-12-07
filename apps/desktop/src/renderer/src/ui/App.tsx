import { lazy, Suspense, useEffect, useState } from 'react'
import { loadBundledFonts } from '@engine/fonts'
import { useEditor } from '../store'
import { createProject, exportCurrentFrame, exportVideo, importToTimeline, openProject, saveProject } from '../actions'
import { runExportJobs } from '../testRunner'
import { ExportDialog } from './ExportDialog'
import { HomePage } from './HomePage'
import { EditorPage } from './EditorPage'
import './content-studio.css'
import { LearnPage, TourOverlay } from './Tour'
import { BrandPage, CaptionsPage, MusicPage, Nav, SettingsPage, VoicePage } from './Pages'
import { moduleEnabled, useModules, type OptionalModule } from '../modules'

const AdMaker = lazy(() => import('./AdMaker').then((module) => ({ default: module.AdMaker })))
const ContentStudio = lazy(() => import('./ContentStudio').then((module) => ({ default: module.ContentStudio })))
const MyVoicesPage = lazy(() => import('./MyVoicesPage').then((module) => ({ default: module.MyVoicesPage })))
const RecordPage = lazy(() => import('./RecordPage').then((module) => ({ default: module.RecordPage })))

export function App() {
  const [ready, setReady] = useState(false)
  const error = useEditor((s) => s.error)
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const page = useEditor((s) => s.page)
  const exportState = useEditor((s) => s.exportState)
  const touring = useEditor((s) => !!s.tour)
  const focusPreview = useEditor((s) => s.focusPreview)
  const capturing = useEditor((s) => s.captureActive)
  const disabled = useModules((s) => s.disabled)
  const setEnabled = useModules((s) => s.setEnabled)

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
      if (s.tour || s.exportState || s.captureActive || target.closest('[role=dialog]')) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (target.closest('input, textarea, select, [contenteditable]') && !(mod && k === 's')) return
      const editing = s.page === 'editor'
      if (s.focusPreview) {
        if (e.key === ' ') { if (!target.closest('button')) { e.preventDefault(); s.setPlaying(!s.playing) } }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          s.setPlaying(false)
          s.seek(s.playhead + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / s.project.fps))
        }
        return
      }
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo() }
      else if (mod && k === 'y') { e.preventDefault(); s.redo() }
      else if (mod && k === 's') { e.preventDefault(); void saveProject(e.shiftKey) }
      else if (mod && k === 'o') { e.preventDefault(); void openProject().then((opened) => { if (opened) useEditor.getState().setPage('editor') }) }
      else if (mod && k === 'i') { e.preventDefault(); s.setPage('editor'); void importToTimeline() }
      else if (mod && k === 'e') { e.preventDefault(); if (e.shiftKey) void exportCurrentFrame(); else exportVideo() }
      else if (mod && k === 'n') { e.preventDefault(); void createProject().then((created) => { if (created) s.setPage('home') }) }
      else if (mod || !editing) return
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
    <div className={focusPreview ? "app focus-preview" : "app"}>
      <Nav inactive={touring || !!exportState || capturing} />
      <main className={`app-main page-${page}`} inert={touring || !!exportState}>
        <Suspense fallback={<p className="page hint" role="status">{t('common.working')}</p>}>
        {moduleEnabled(page, disabled) ? <>
        {page === 'home' && <HomePage />}
        {page === 'editor' && (ready ? <EditorPage /> : <div className="preview" />)}
        {page === 'ad' && <AdMaker />}
        {page === 'content' && <ContentStudio />}
        {page === 'record' && <RecordPage />}
        {page === 'captions' && <CaptionsPage />}
        {page === 'voice' && <VoicePage />}
        {page === 'myVoices' && <MyVoicesPage />}
        {page === 'music' && <MusicPage />}
        {page === 'brand' && <BrandPage />}
        {page === 'settings' && <SettingsPage />}
        {page === 'learn' && <LearnPage />}
        </> : <div className="page">
          <p>{t('modules.pageOff')}</p>
          <button onClick={() => setEnabled(page as OptionalModule, true)}>{t('modules.enable')}</button>
        </div>}
        </Suspense>
      </main>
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
