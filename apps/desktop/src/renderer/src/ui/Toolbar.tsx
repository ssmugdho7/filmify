import { useState } from 'react'
import { ASPECTS, SHAPES, canvasSize, type AspectPreset } from '@engine/model'
import { CaptionDialog } from './CaptionDialog'
import { useEditor } from '../store'
import { exportCurrentFrame, exportVideo, importMedia, openProject, saveProject } from '../actions'

export function Toolbar() {
  const s = useEditor()
  const { t, project } = s
  const size = canvasSize(project)
  const [captioning, setCaptioning] = useState(false)
  return (
    <header className="toolbar">
      <div className="brand">{t('app.name')}</div>
      <div className="group">
        <button onClick={s.newProject} title="Ctrl/⌘ N">{t('menu.new')}</button>
        <button onClick={() => openProject()} title="Ctrl/⌘ O">{t('menu.open')}</button>
        <button onClick={() => saveProject()} title="Ctrl/⌘ S">{t('menu.save')}{s.dirty ? ' •' : ''}</button>
      </div>
      <div className="group">
        <button onClick={s.undo} disabled={!s.undoStack.length} title={`${t('menu.undo')} (Ctrl/⌘ Z)`} aria-label={t('menu.undo')}><Arrow /></button>
        <button onClick={s.redo} disabled={!s.redoStack.length} title={`${t('menu.redo')} (Shift Ctrl/⌘ Z)`} aria-label={t('menu.redo')}><Arrow flip /></button>
      </div>
      <div className="group">
        <button onClick={() => importMedia()}>{t('desk.import')}</button>
        <button onClick={() => s.addText()}>{t('tool.text')}</button>
        <button onClick={() => setCaptioning(true)}>{t('tool.caption')}</button>
        <select aria-label={t('tool.shapes')} value="" onChange={(e) => { if (e.target.value) s.addShape(e.target.value as never) }}>
          <option value="">{t('tool.shapes')}</option>
          {SHAPES.map((k) => <option key={k} value={k}>{t(`shape.${k}`)}</option>)}
        </select>
        <select aria-label={t('desk.background')} value="" onChange={(e) => { if (e.target.value) s.addBackground(e.target.value as 'solid' | 'gradient') }}>
          <option value="">{t('desk.background')}</option>
          <option value="solid">{t('desk.solid')}</option>
          <option value="gradient">{t('desk.gradient')}</option>
        </select>
      </div>
      <div className="group">
        <label className="inline">
          {t('common.aspect')}
          <select value={project.customSize ? 'custom' : project.aspect} onChange={(e) => s.setAspect(e.target.value as AspectPreset)}>
            {Object.entries(ASPECTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            {project.customSize && <option value="custom">{size.width}×{size.height}</option>}
          </select>
        </label>
      </div>
      <div className="spacer" />
      <div className="group">
        <button className="lang" onClick={() => s.setLang(s.lang === 'en' ? 'bn' : 'en')} title={t('common.language')}>
          {s.lang === 'en' ? 'বাংলা' : 'English'}
        </button>
        <button onClick={() => exportCurrentFrame()} title="Shift Ctrl/⌘ E">{t('tool.frame')}</button>
        <button className="primary" onClick={() => exportVideo()} title="Ctrl/⌘ E">{t('tool.export')}</button>
      </div>
      {captioning && <CaptionDialog onClose={() => setCaptioning(false)} />}
    </header>
  )
}

function Arrow({ flip = false }: { flip?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden style={{ transform: flip ? 'scaleX(-1)' : undefined, display: 'block' }}>
      <path d="M6 3 2 7l4 4M2.5 7H10a4 4 0 0 1 0 8H8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
