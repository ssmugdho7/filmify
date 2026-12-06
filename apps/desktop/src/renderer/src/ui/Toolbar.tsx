import { useState } from 'react'
import { ASPECTS, SHAPES, canvasSize, type AspectPreset } from '@engine/model'
import { CaptionDialog } from './CaptionDialog'
import { ScriptDialog, VoiceDialog } from './AIDialogs'
import { SettingsDialog } from './SettingsDialog'
import { AdDialog } from './AdDialog'
import { BrandDialog } from './BrandDialog'
import { MusicVideoDialog } from './MusicVideoDialog'
import { RecordDialog } from './RecordDialog'
import { useEditor } from '../store'
import { addCarousel, addLogoLayer, exportCurrentFrame, exportVideo, importMedia, openProject, saveProject } from '../actions'

export function Toolbar() {
  const s = useEditor()
  const { t, project } = s
  const size = canvasSize(project)
  const [dialog, setDialog] = useState<'caption' | 'voice' | 'script' | 'settings' | 'ad' | 'brand' | 'music' | 'record' | null>(null)
  const close = () => setDialog(null)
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
        <select aria-label={t('tool.shapes')} value="" onChange={(e) => { if (e.target.value) s.addShape(e.target.value as never) }}>
          <option value="">{t('tool.shapes')}</option>
          {SHAPES.map((k) => <option key={k} value={k}>{t(`shape.${k}`)}</option>)}
        </select>
        <select aria-label={t('desk.background')} value="" onChange={(e) => { if (e.target.value) s.addBackground(e.target.value as 'solid' | 'gradient') }}>
          <option value="">{t('desk.background')}</option>
          <option value="solid">{t('desk.solid')}</option>
          <option value="gradient">{t('desk.gradient')}</option>
        </select>
        <select aria-label={t('tool.logo')} value="" data-testid="logo-menu" onChange={(e) => {
          const v = e.target.value
          if (v === 'kit') setDialog('brand'); else if (v) void addLogoLayer(v as 'brand' | 'watermark' | 'file')
        }}>
          <option value="">{t('tool.logo')}</option>
          <option value="brand">{t('logo.add')}</option>
          <option value="watermark">{t('logo.watermark')}</option>
          <option value="file">{t('logo.pick')}</option>
          <option value="kit">{t('brand.title')}…</option>
        </select>
        <button onClick={() => void addCarousel()}>{t('tool.carousel')}</button>
      </div>
      <div className="group ai">
        <button className="accent" onClick={() => setDialog('ad')} data-testid="tool-ad">{t('tool.ad')}</button>
        <button onClick={() => setDialog('record')} data-testid="tool-record">{t('tool.record')}</button>
        <button onClick={() => setDialog('music')}>{t('tool.music')}</button>
        <button onClick={() => setDialog('script')}>{t('tool.script')}</button>
        <button onClick={() => setDialog('voice')}>{t('tool.voice')}</button>
        <button onClick={() => setDialog('caption')}>{t('tool.caption')}</button>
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
        <button onClick={() => setDialog('settings')} title={t('settings.ai')} aria-label={t('settings.ai')}><Gear /></button>
        <button className="lang" onClick={() => s.setLang(s.lang === 'en' ? 'bn' : 'en')} title={t('common.language')}>
          {s.lang === 'en' ? 'বাংলা' : 'English'}
        </button>
        <button onClick={() => exportCurrentFrame()} title="Shift Ctrl/⌘ E">{t('tool.frame')}</button>
        <button className="primary" onClick={() => exportVideo()} title="Ctrl/⌘ E">{t('tool.export')}</button>
      </div>
      {dialog === 'caption' && <CaptionDialog onClose={close} />}
      {dialog === 'voice' && <VoiceDialog onClose={close} />}
      {dialog === 'script' && <ScriptDialog onClose={close} />}
      {dialog === 'settings' && <SettingsDialog onClose={close} />}
      {dialog === 'ad' && <AdDialog onClose={close} onBrand={() => setDialog('brand')} />}
      {dialog === 'brand' && <BrandDialog onClose={close} />}
      {dialog === 'music' && <MusicVideoDialog onClose={close} />}
      {dialog === 'record' && <RecordDialog onClose={close} />}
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

function Gear() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}
