import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react'
import { DEFAULT_INK } from '@engine/ink'
import { ASPECTS, TEXT_ANIMATIONS, contentKind, contentValue, mediaContent, pathToFileURL, textContent, uuid, type AspectPreset, type TextLayer } from '@engine/model'
import { probeMedia } from '@engine/media'
import { duplicate, splitAt, toggleClipMute } from '@engine/edit'
import { intent } from '@engine/intents'
import { FAMILIES } from '@engine/fonts'
import { useModules } from '../modules'
import { useReleaseUpdate } from './useReleaseUpdate'
import { EditorHelp } from './EditorHelp'
import type { GuideAction } from '@engine/editorGuide'
import { findClip, useEditor, type ToolPanel } from '../store'
import { createProject, exportCurrentFrame, exportVideo, freezeFrame, importToTimeline, openProject, saveProject } from '../actions'
import { TemplatePreview, type TemplatePreviewState } from './TemplateLibrary'
import { PreviewPanel } from './PreviewPanel'
import { Timeline } from './Timeline'
import { InkTools } from './InkTools'
import { Inspector } from './Inspector'
import { MediaPanel } from './MediaPanel'
import { ToolPanelView } from './EditorPanels'
import { ScriptDialog } from './AIDialogs'
import { Icon } from './Icons'
import { startTour } from './Tour'
import { localKV, shouldAutoStart } from '@engine/tour'

type Tool = { id: ToolPanel | 'split' | 'delete' | 'undo' | 'redo' | 'add'; icon: string; key: string; shortcut?: string }
const TOOLS: Tool[] = [
  { id: 'add', icon: 'plus', key: 'ux.tool.add', shortcut: 'Ctrl/⌘ I' },
  { id: 'templates', icon: 'canvas', key: 'library.title' },
  { id: 'aiEdit', icon: 'sparkle', key: 'aiEdit.title' },
  { id: 'split', icon: 'split', key: 'ux.tool.split', shortcut: 'S' },
  { id: 'annotate', icon: 'pen', key: 'ink.title' },
  { id: 'delete', icon: 'trash', key: 'ux.tool.delete', shortcut: 'Delete' },
  { id: 'speed', icon: 'speed', key: 'ux.tool.speed' },
  { id: 'zoom', icon: 'zoom', key: 'ux.tool.zoom', shortcut: 'Z' },
  { id: 'text', icon: 'text', key: 'ux.tool.text', shortcut: 'T' },
  { id: 'hooks', icon: 'hook', key: 'ux.tool.hooks' },
  { id: 'stickers', icon: 'sticker', key: 'ux.tool.stickers' },
  { id: 'transitions', icon: 'transition', key: 'ux.tool.transitions' },
  { id: 'effects', icon: 'sparkle', key: 'ux.tool.effects' },
  { id: 'audio', icon: 'audio', key: 'ux.tool.audio' },
  { id: 'voice', icon: 'mic', key: 'ux.tool.voice' },
  { id: 'captions', icon: 'cc', key: 'ux.tool.captions' },
  { id: 'filters', icon: 'filter', key: 'ux.tool.filters' },
  { id: 'canvas', icon: 'canvas', key: 'ux.tool.canvas' },
  { id: 'background', icon: 'background', key: 'ux.tool.background' },
  { id: 'undo', icon: 'undo', key: 'menu.undo', shortcut: 'Ctrl/⌘ Z' },
  { id: 'redo', icon: 'redo', key: 'menu.redo', shortcut: 'Shift Ctrl/⌘ Z' }
]

const ESSENTIALS = ['add', 'templates', 'hooks', 'aiEdit', 'split', 'text', 'annotate', 'audio', 'captions', 'undo', 'redo']
export type InspectItem = (id: string, kind: 'clip' | 'caption', focusText?: boolean) => void
type Workspace = { media: boolean; inspector: boolean; clipActions: boolean; tools: boolean; mediaWidth: number; inspectorWidth: number; timelineHeight?: number; timeline: 'small' | 'standard' | 'large' | 'hidden' }
const WORKSPACE_KEY = 'filmify.editorView.v2'
const DEFAULT_VIEW: Workspace = { media: true, inspector: false, clipActions: true, tools: false, mediaWidth: 252, inspectorWidth: 305, timeline: 'standard' }

function loadWorkspace(): Workspace {
  try {
    const saved = JSON.parse(localStorage.getItem(WORKSPACE_KEY) ?? '{}')
    return {
      media: saved.media !== false, inspector: saved.inspector === true, clipActions: saved.clipActions !== false, tools: saved.tools === true,
      mediaWidth: paneWidth(saved.mediaWidth, DEFAULT_VIEW.mediaWidth), inspectorWidth: paneWidth(saved.inspectorWidth, DEFAULT_VIEW.inspectorWidth),
      timelineHeight: typeof saved.timelineHeight === 'number' && Number.isFinite(saved.timelineHeight) ? clampTimeline(saved.timelineHeight) : undefined,
      timeline: ['small', 'standard', 'large', 'hidden'].includes(saved.timeline) ? saved.timeline : 'standard'
    }
  } catch { return DEFAULT_VIEW }
}

export function runTool(id: Tool['id']): void {
  const s = useEditor.getState()
  switch (id) {
    case 'add': void importToTimeline(); break
    case 'split': s.splitAtPlayhead(); break
    case 'delete': s.deleteSelected(); break
    case 'undo': s.undo(); break
    case 'redo': s.redo(); break
    default:
      if (id === 'templates' || id === 'skills') s.setPlaying(false)
      if (id === 'annotate') { s.setPlaying(false); s.setPickPoint(null) }
      s.setPanel(s.panel === id ? null : id)
  }
}

export function EditorPage() {
  const t = useEditor((s) => s.t)
  const panel = useEditor((s) => s.panel), guide = useEditor((s) => s.guide)
  const selectedId = useEditor((s) => s.selectedId)
  const empty = useEditor((s) => !s.project.captions.length && s.project.tracks.every((tr) => !tr.clips.length))
  const [script, setScript] = useState(false)
  const [help, setHelp] = useState<'guide' | 'shortcuts' | null>(null)
  const release = useReleaseUpdate()
  const touring = useEditor((s) => !!s.tour)
  const focused = useEditor((s) => s.focusPreview)
  const [view, setView] = useState(loadWorkspace)
  const [drawer, setDrawer] = useState(true)
  const [templatePreview, setTemplatePreview] = useState<TemplatePreviewState | null>(null)
  const showingTemplate = (panel === 'templates' || panel === 'skills') && drawer && !touring && !focused && templatePreview
  const [ink, setInk] = useState(DEFAULT_INK)
  const [inkSeconds, setInkSeconds] = useState(3)
  const dock = useRef<HTMLElement>(null)
  const timeline = useRef<HTMLElement>(null)
  const [inspection, setInspection] = useState<{ focusText: boolean } | null>(null)
  const inspect: InspectItem = (id, kind, focusText = false) => {
    const s = useEditor.getState()
    if (kind === 'caption') useEditor.setState({ selectedId: null, selectedCaptionId: id })
    else s.select(id)
    useEditor.setState({ panel: null, pickPoint: null })
    setDrawer(true)
    if (!view.inspector) updateView({ inspector: true })
    setInspection({ focusText })
  }
  useLayoutEffect(() => {
    if (!inspection || !dock.current) return
    dock.current.scrollTop = 0
    if (inspection.focusText) {
      const input = dock.current.querySelector<HTMLTextAreaElement>('textarea[data-primary-edit]:enabled')
      input?.focus({ preventScroll: true })
      input?.select()
    }
  }, [inspection])
  const updateView = (patch: Partial<Workspace>) => setView((prev) => ({ ...prev, ...patch }))
  useEffect(() => { localStorage.setItem(WORKSPACE_KEY, JSON.stringify(view)) }, [view])
  useEffect(() => { if (panel) { setDrawer(true); if (dock.current) dock.current.scrollTop = 0 } }, [panel])

  // The first time in the editor, the feature tour starts by itself (until finished or skipped).
  useEffect(() => { if (!useEditor.getState().tour && useEditor.getState().panel !== 'templates' && shouldAutoStart(localKV(), 'editor')) startTour('editor') }, [])
  // A start-page choice can ask the editor to open the file picker or the script box first.
  useEffect(() => {
    const a = useEditor.getState().startAction
    if (!a) return
    useEditor.setState({ startAction: null })
    if (a === 'import') void importToTimeline()
    else setScript(true)
  }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const { tour, exportState, aiSettingsOpen } = useEditor.getState()
      if (tour || exportState || aiSettingsOpen) return
      if (e.key === 'Escape') {
        if (useEditor.getState().focusPreview) useEditor.setState({ focusPreview: false })
        else { useEditor.getState().setPanel(null); setHelp(null) }
        return
      }
      if (useEditor.getState().focusPreview) return
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      if (e.key === '?' && !(e.target as HTMLElement).closest('[role=dialog]')) setHelp((h) => h ? null : 'guide')
      else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'z') runTool('zoom')
      else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 't') runTool('text')
      else if (!e.metaKey && !e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'e') {
        const s = useEditor.getState()
        if (s.selectedId) s.updateClip(s.selectedId, (clip) => ({ ...clip, disabled: !clip.disabled || undefined }))
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const dockVisible = !focused && (touring || (drawer && (view.inspector || !!panel || !!guide)))
  const showInspector = view.inspector && !panel
  const openInspector = () => {
    setDrawer(true)
    updateView({ inspector: true })
    useEditor.getState().setPanel(null)
    setInspection({ focusText: false })
  }
  const collapse = () => {
    setDrawer(false)
    updateView({ inspector: false })
  }
  const openGuideTool = (action: GuideAction | 'aiEdit') => {
    if (view.timeline === 'hidden' && action !== 'export') updateView({ timeline: 'standard' })
    if (action === 'inspector') openInspector()
    else if (action === 'timeline') {
      requestAnimationFrame(() => timeline.current?.querySelector('button')?.focus())
    } else if (action === 'add') void importToTimeline()
    else if (action === 'export') exportVideo()
    else { setDrawer(true); useEditor.getState().setPanel(action) }
  }
  const inspectorIcon = (id: string, anchor = false) => <button className="icon-btn"
    type="button" aria-label={t('ux.openInspector')} title={t('ux.openInspector')}
    aria-expanded={dockVisible && showInspector} aria-controls={dockVisible ? "editor-inspector-dock" : undefined}
    data-testid={id} onClick={openInspector}>
    <Icon name="inspector" size={18} />
    {anchor && <span className="inspector-tour-anchor" data-testid="advanced" />}
  </button>
  const collapseIcon = <button type="button" className="icon-btn" aria-label={t('ux.hidePanel')} title={t('ux.hidePanel')}
    data-testid="hide-dock" onClick={collapse}><Icon name="panel-collapse" size={18} /></button>
  const dockActions = <div className="dock-actions">{!showInspector && inspectorIcon('dock-inspector', true)}{collapseIcon}</div>
  const paneStyle = { '--timeline-height': view.timelineHeight && !touring ? `${view.timelineHeight}px` : undefined, '--media-width': `${view.mediaWidth}px`, '--inspector-width': `${view.inspectorWidth}px` } as CSSProperties

  return (
    <div className={`editor-page timeline-${touring ? 'standard' : view.timeline}`} style={paneStyle} data-testid="editor">
      {!focused && <EditorTopBar onHelp={() => setHelp('guide')} helpOpen={help === 'guide'} release={release} view={view} updateView={updateView} />}
      <div className="editor-main">
        {(view.media || touring) && !focused && <><MediaPanel />
          <PaneDivider label={t('desk.media')} value={view.mediaWidth} change={(mediaWidth) => updateView({ mediaWidth })} />
        </>}
        <div className="stage-col">
          <div className="stage-host">
            {showingTemplate ? <section className="preview">
              <div className="stage"><TemplatePreview {...templatePreview} /></div>
              <div className="transport"><strong>{templatePreview.title}</strong><span className="dims">{t('library.preview')}</span></div>
            </section> : <PreviewPanel inspect={inspect} ink={panel === 'annotate' && drawer && !touring && !empty ? ink : undefined} inkSeconds={inkSeconds} />}
            {empty && !focused && !showingTemplate && <div className="empty-overlay">
              <Icon name="plus" size={40} />
              <p>{t('ux.empty.editor')}</p>
              <div className="pair">
                <button className="primary big" onClick={() => void importToTimeline()} data-testid="empty-import">{t('ux.addMedia')}</button>
                <button className="big" onClick={() => setScript(true)}>{t('tool.script')}</button>
              </div>
              <p className="hint">{t('ux.dropHint')}</p>
            </div>}
          </div>
        </div>
        {dockVisible && <PaneDivider label={t('ux.clipInspector')} value={view.inspectorWidth} right
          change={(inspectorWidth) => updateView({ inspectorWidth })} />}
        {!dockVisible && !focused && <div className="inspector-edge">{inspectorIcon('show-inspector')}</div>}
        {dockVisible && <aside ref={dock} className="side" id="editor-inspector-dock" data-testid="editor-dock">
          {showInspector && <><div className="dock-head">{collapseIcon}</div>
            <div className="advanced" data-testid="advanced"><Inspector /></div>
          </>}
          {panel === 'annotate' ? <section className="tool-panel" data-testid="panel-annotate">
            <header><h2>{t('ink.title')}</h2>{dockActions}</header>
            <div className="tool-panel-body">
              <InkTools style={ink} change={setInk} />
              <label className="row"><span>{t('ink.hold')}</span>
                <select value={inkSeconds} onChange={(e) => setInkSeconds(Number(e.target.value))}>
                  {[1, 3, 5, 10].map((v) => <option key={v} value={v}>{v} s</option>)}
                </select>
              </label>
              <p className="hint">{t(empty ? 'ink.needMedia' : 'ink.editorHelp')}</p>
            </div>
          </section> : panel ? <ToolPanelView panel={panel} onTemplatePreview={setTemplatePreview} inspect={inspect} dockActions={dockActions} /> : guide ? <GuideCard actions={showInspector ? undefined : dockActions} /> : (!showInspector && <div className="dock-head">{dockActions}</div>)}
        </aside>}
      </div>
      {!focused && <ToolRow expanded={touring || view.tools} toggle={() => updateView({ tools: !view.tools })}
        activate={(id) => {
          if (panel === id && !drawer) { setDrawer(true); return }
          runTool(id)
        }} />}
      {!focused && (touring || view.clipActions) && selectedId && <ClipBar />}
      {!focused && (touring || view.timeline !== 'hidden') && <>
        <TimelineDivider label={t('ux.timelineResize')} timeline={timeline} change={(timelineHeight) => updateView({ timelineHeight })} />
        <Timeline inspect={inspect} container={timeline} />
      </>}
      {script && <ScriptDialog onClose={() => setScript(false)} />}
      {help === 'guide' && <EditorHelp close={() => setHelp(null)} openTool={openGuideTool}
        shortcuts={() => setHelp('shortcuts')} checkUpdates={() => void release.check()} />}
      {help === 'shortcuts' && <ShortcutSheet onClose={() => setHelp(null)} />}
    </div>
  )
}

const MIN_PANE = 180
const MAX_PANE = 420
function paneWidth(input: unknown, fallback: number) {
  return typeof input === 'number' && Number.isFinite(input) ? Math.min(MAX_PANE, Math.max(MIN_PANE, input)) : fallback
}

function PaneDivider({ label, value, change, right = false }: { label: string; value: number; change: (width: number) => void; right?: boolean }) {
  const drag = useRef<{ x: number; width: number }>(null)
  const direction = right ? -1 : 1
  return <div className="pane-divider" role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label={label} aria-valuemin={MIN_PANE} aria-valuemax={MAX_PANE} aria-valuenow={value}
    onPointerDown={(e) => {
      if (e.button !== 0) return
      drag.current = { x: e.clientX, width: value }
      e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerMove={(e) => {
      if (drag.current) change(paneWidth(drag.current.width + direction * (e.clientX - drag.current.x), value))
    }}
    onLostPointerCapture={() => { drag.current = null }}
    onKeyDown={(e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      e.stopPropagation()
      change(paneWidth(value + (e.key === 'ArrowRight' ? 12 : -12) * direction, value))
    }} />
}

function clampTimeline(height: number) {
  return Math.round(Math.min(Math.max(142, Math.min(560, window.innerHeight * 0.66)), Math.max(142, height)))
}

function TimelineDivider({ label, timeline, change }: { label: string; timeline: React.RefObject<HTMLElement | null>; change: (height: number) => void }) {
  const origin = useRef<{ y: number; height: number }>(null)
  return <div className="timeline-divider" role="separator" tabIndex={0} aria-orientation="horizontal" aria-label={label}
    onPointerDown={(event) => {
      if (event.button !== 0 || !timeline.current) return
      origin.current = { y: event.clientY, height: timeline.current.getBoundingClientRect().height }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerMove={(event) => {
      if (origin.current) change(clampTimeline(origin.current.height + origin.current.y - event.clientY))
    }}
    onPointerUp={(event) => {
      if (origin.current) change(clampTimeline(origin.current.height + origin.current.y - event.clientY))
      origin.current = null
    }}
    onLostPointerCapture={() => { origin.current = null }}
    onKeyDown={(event) => {
      if (!timeline.current || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      change(clampTimeline(timeline.current.getBoundingClientRect().height + (event.key === 'ArrowUp' ? 16 : -16)))
    }} />
}

function EditorTopBar({ onHelp, helpOpen, release, view, updateView }: {
  onHelp: () => void
  helpOpen: boolean
  release: ReturnType<typeof useReleaseUpdate>
  view: Workspace
  updateView: (value: Partial<Workspace>) => void
}) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const project = useEditor((s) => s.project), dirty = useEditor((s) => s.dirty), panel = useEditor((s) => s.panel)
  const s = useEditor.getState()
  const captureActive = useEditor((state) => state.captureActive)
  const { update, notice, download } = release
  return (
    <header className="toolbar editor-top">
      <div className="group file-actions">
        <button onClick={() => void createProject()} title="Ctrl/⌘ N" data-testid="project-new">{t('menu.new')}</button>
        <button onClick={() => void openProject()} title="Ctrl/⌘ O" data-testid="project-open">{t('menu.open')}</button>
        <button onClick={() => void saveProject()} title="Ctrl/⌘ S" data-testid="project-save">{t('menu.save')}{dirty ? ' •' : ''}</button>
        <button onClick={() => void saveProject(true)} title="Shift Ctrl/⌘ S" data-testid="project-save-as">{t('ux.saveAs')}</button>

      </div>
      <input className="project-name" value={project.name} onChange={(e) => s.edit((p) => { p.name = e.target.value })} aria-label={t('ux.projectName')} />
      <div className="group delivery-actions">
      <label className="inline aspect-pick">
        <select value={project.customSize ? 'custom' : project.aspect} onChange={(e) => s.setAspect(e.target.value as AspectPreset)} aria-label={t('common.aspect')}>
          {Object.entries(ASPECTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          {project.customSize && <option value="custom">{t('ux.custom')}</option>}
        </select>
      </label>
      <button className={panel === 'project' ? 'on' : ''} onClick={() => runTool('project')} aria-pressed={panel === 'project'} data-testid="project-settings">{t('ux.projectSettings')}</button>

        <details className="view-menu" onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
        }} onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.stopPropagation()
          e.currentTarget.open = false
          e.currentTarget.querySelector('summary')?.focus()
        }}>
          <summary data-testid="editor-view">{t('ux.workspaceView')}</summary>
          <div className="view-options">
            <button className={view.media ? 'on' : ''} onClick={() => updateView({ media: !view.media })} aria-pressed={view.media} data-testid="toggle-media">{t('ux.library')}</button>
            <button aria-pressed={view.clipActions} onClick={() => updateView({ clipActions: !view.clipActions })} data-testid="view-clips">{t('ux.clipTools')}</button>
            <label className="row"><span>{t('ux.timelineLabel')}</span><select value={view.timeline} data-testid="view-timeline"
              onChange={(e) => {
                const value = e.target.value
                if (value === 'small' || value === 'large' || value === 'standard' || value === 'hidden') updateView({ timeline: value, timelineHeight: undefined })
              }}>
              {(['small', 'standard', 'large', 'hidden'] as const).map((v) => <option key={v} value={v}>{t(`ux.timeline.${v}`)}</option>)}
            </select></label>
            <button className="link" onClick={() => updateView(DEFAULT_VIEW)}>{t('ux.resetView')}</button>
          </div>
        </details>
        <button onClick={() => useEditor.setState({ focusPreview: true })} data-testid="preview-focus">{t('ux.previewOnly')}</button>
        {update && <button className="editor-update" onClick={() => void download()} data-testid="editor-update"
          title={t('updates.available').replace('%s', update)} aria-label={t('updates.available').replace('%s', update)}>
          <Icon name="download" size={15} /> {t('updates.button')}
        </button>}
        <button className="lang" type="button" onClick={() => s.setLang(lang === 'en' ? 'bn' : 'en')}
          aria-label={t('common.language')} title={t('common.language')}>{lang === 'en' ? 'বাংলা' : 'English'}</button>
        <button className="learn-link" data-testid="open-learn" disabled={captureActive} onClick={() => s.setPage('learn')}>
          <Icon name="play" size={15} /> {lang === 'bn' ? 'শিখুন' : 'Learn'}
        </button>
        <button className="icon-btn" onClick={onHelp} aria-haspopup="dialog" aria-expanded={helpOpen}
          title={t('ux.editingHelp')} aria-label={t('ux.editingHelp')} data-testid="help-btn"><Icon name="help" size={18} /></button>
      <button onClick={() => exportCurrentFrame()} title="Shift Ctrl/⌘ E">{t('tool.frame')}</button>
      <button className="primary" onClick={exportVideo} title="Ctrl/⌘ E" data-testid="export"
        disabled={!project.tracks.some((t) => t.clips.length) && !project.captions.length}>{t('tool.export')}</button>
      </div>
      {notice && <div className="editor-update-status" role="status">{t(`updates.${notice}`)}</div>}
    </header>
  )
}

function ToolRow({ expanded, toggle, activate }: { expanded: boolean; toggle: () => void; activate: (id: Tool['id']) => void }) {
  const t = useEditor((s) => s.t), panel = useEditor((s) => s.panel)
  const canUndo = useEditor((s) => s.undoStack.length > 0), canRedo = useEditor((s) => s.redoStack.length > 0), sel = useEditor((s) => s.selectedId)
  const aiDisabled = useModules((s) => s.disabled.includes('aiEdit'))
  const button = (tool: Tool) => {
    const disabled = (tool.id === 'undo' && !canUndo) || (tool.id === 'redo' && !canRedo) || (tool.id === 'delete' && !sel)
    return <button key={tool.id} className={`tool ${panel === tool.id ? 'on' : ''} ${tool.id === 'add' || tool.id === 'aiEdit' ? 'accent' : ''}`} disabled={disabled}
      onClick={() => activate(tool.id)} title={tool.shortcut ? `${t(tool.key)} (${tool.shortcut})` : t(tool.key)}
      data-testid={`tool-${tool.id}`} aria-pressed={panel === tool.id}>
      <Icon name={tool.icon} size={16} /><span>{t(tool.key)}</span>
    </button>
  }
  return <div className="editor-tools" data-coach="tools">
    <div className="tool-row" role="toolbar" aria-label={t('ux.tools')}>
      {ESSENTIALS.filter((id) => id !== 'aiEdit' || !aiDisabled).map((id) => button(TOOLS.find((tool) => tool.id === id)!))}
      <button type="button" className="more-tools" onClick={toggle} aria-controls="editor-extra-tools" aria-expanded={expanded}
        data-testid="more-tools">{t(expanded ? 'ux.fewerTools' : 'ux.moreTools')}</button>
    </div>
    <div className="tool-row extra-tools" id="editor-extra-tools" hidden={!expanded} role="toolbar" aria-label={t('ux.moreTools')}>
      {TOOLS.filter((tool) => !ESSENTIALS.includes(tool.id)).map(button)}
    </div>
  </div>
}

/** Actions for the selected clip, depending on what it is. */
function ClipBar() {
  const s = useEditor()
  const { t, project, selectedId } = s
  const f = findClip(project, selectedId)
  if (!f) return null
  const c = f.clip
  const kind = contentKind(c.content)
  const item = kind === 'media' ? project.media.find((m) => m.id === contentValue(c.content, 'media')) : undefined
  const isAudio = f.track.kind === 'audio'
  const btn = (icon: string, key: string, run: () => void, testid?: string) => (
    <button key={key} onClick={run} data-testid={testid}><Icon name={icon} size={18} /> {t(key)}</button>
  )
  const dup = () => {
    let id: string | null = null
    if (s.edit((p) => { id = duplicate(p, c.id) }) && id) s.select(id)
  }
  const split = () => {
    if (s.playhead <= c.start || s.playhead >= c.start + c.duration) return
    let right: string | null = null
    if (s.edit((p) => { right = splitAt(p, c.id, s.playhead) }) && right) s.select(right)
  }
  const replace = async () => {
    const [path] = await window.api.openMedia()
    if (!path) return
    const [m] = await s.importFiles([path])
    if (m) s.updateClip(c.id, (x) => ({ ...x, content: { media: { _0: m.id } } }))
  }
  const replaceShot = async () => {
    const before = useEditor.getState().project
    try {
      const [path] = await window.api.openMedia()
      if (!path) return
      const info = await probeMedia(path)
      const current = useEditor.getState()
      if (current.project !== before) return
      if (!info || info.kind === 'audio') { current.setError(t('library.visualOnly')); return }
      if (info.kind === 'video' && info.duration + 1 / before.fps < c.duration) {
        current.setError(t('library.shortShot').replace('%s', c.duration.toFixed(1)))
        return
      }
      const media = { id: uuid(), url: pathToFileURL(path), kind: info.kind, duration: info.duration }
      current.edit((p) => {
        const found = findClip(p, c.id)
        if (!found) return
        p.media.push(media)
        found.track.clips[found.ci] = { ...found.clip, content: mediaContent(media.id), sourceIn: 0, speed: 1, speedRamp: undefined, templateSlot: undefined }
      })
      current.seek(c.start)
    } catch (e) { useEditor.getState().setError(String(e)) }
  }
  const panel = (p: ToolPanel) => s.setPanel(p)
  let items: ReactElement[] = []
  if (c.templateSlot) {
    items = [btn('replace', 'library.replaceShot', () => void replaceShot(), 'template-replace-shot'),
      btn('split', 'ux.tool.split', split, 'clip-split'), btn('trash', 'menu.delete', s.deleteSelected, 'clip-delete')]
  } else if (kind === 'text') {
    const layer = contentValue(c.content, 'text') as TextLayer
    const setLayer = (patch: Partial<TextLayer>) => s.updateClip(c.id, (x) => ({ ...x, content: textContent({ ...(contentValue(x.content, 'text') as TextLayer), ...patch }) }))
    const hex = '#' + [layer.color.r, layer.color.g, layer.color.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')
    items = [
      <input key="text" className="clip-text" value={layer.text} onChange={(e) => setLayer({ text: e.target.value })} aria-label={t('ux.editText')} data-testid="clipbar-text" />,
      <select key="font" value={layer.fontName} onChange={(e) => setLayer({ fontName: e.target.value })} aria-label={t('insp.font')}>
        {!FAMILIES.some((f) => layer.fontName.startsWith(f)) && <option value={layer.fontName}>{layer.fontName}</option>}
        {FAMILIES.flatMap((f) => [f, `${f} Bold`]).map((f) => <option key={f} value={f}>{f}</option>)}
      </select>,
      <select key="anim" value={layer.animation} onChange={(e) => setLayer({ animation: e.target.value as TextLayer['animation'] })} aria-label={t('insp.animation')}>
        {TEXT_ANIMATIONS.map((a) => <option key={a} value={a}>{t(`anim.${a}`)}</option>)}
      </select>,
      <label key="color" className="inline" title={t('insp.color')}><Icon name="palette" size={18} /><input type="color" value={hex} onChange={(e) => { const v = e.target.value; setLayer({ color: { r: parseInt(v.slice(1, 3), 16) / 255, g: parseInt(v.slice(3, 5), 16) / 255, b: parseInt(v.slice(5, 7), 16) / 255, a: 1 } }) }} /></label>,
      <label key="box" className="inline"><input type="checkbox" checked={!!layer.background} onChange={(e) => setLayer({ background: e.target.checked ? { r: 0, g: 0, b: 0, a: 0.6 } : undefined })} /> {t('ux.textBox')}</label>,
      <label key="size" className="inline">{t('insp.size')}<input type="range" min={24} max={240} value={layer.fontSize} onChange={(e) => setLayer({ fontSize: +e.target.value })} /></label>,
      btn('copy', 'ux.duplicate', dup), btn('trash', 'menu.delete', s.deleteSelected, 'clip-delete')
    ]
  } else if (isAudio) {
    items = [
      btn('split', 'ux.tool.split', split, 'clip-split'),
      btn('speed', 'ux.tool.speed', () => panel('speed'), 'clip-speed'),
      btn(c.volume === 0 ? 'mute' : 'volume', c.volume === 0 ? 'ux.clipUnmute' : 'ux.clipMute', () => s.updateClip(c.id, toggleClipMute), 'clipbar-mute'),
      <label key="vol" className="inline"><Icon name="volume" size={18} /><input type="range" min={0} max={2} step={0.05} value={c.volume} onChange={(e) => s.updateClip(c.id, (x) => ({ ...x, volume: parseFloat(e.target.value) }))} aria-label={t('insp.volume')} /><output>{Math.round(c.volume * 100)}%</output></label>,
      btn('fade', 'ux.fade', () => s.updateClip(c.id, (x) => ({ ...x, fadeIn: x.fadeIn ? 0 : Math.min(1, x.duration / 4), fadeOut: x.fadeOut ? 0 : Math.min(1.5, x.duration / 4) })), 'clip-fade'),
      btn('mic', 'ux.voiceFx', () => panel('voice'), 'clip-voicefx'),
      btn('copy', 'ux.duplicate', dup), btn('trash', 'menu.delete', s.deleteSelected, 'clip-delete')
    ]
  } else if (kind === 'media') {
    items = [
      btn('split', 'ux.tool.split', split, 'clip-split'),
      ...(item?.kind === 'video' ? [btn('speed', 'ux.tool.speed', () => panel('speed'), 'clip-speed'), btn('volume', 'insp.volume', () => panel('audio'), 'clip-volume-btn')] : []),
      btn('zoom', 'ux.tool.zoom', () => panel('zoom'), 'clip-zoom'),
      btn('filter', 'ux.tool.filters', () => panel('filters')),
      btn('crop', 'ux.tool.canvas', () => panel('canvas')),
      btn('replace', 'ux.replace', () => void replace()),
      btn('copy', 'ux.duplicate', dup, 'clip-duplicate'),
      ...(item?.kind === 'video' ? [btn('freeze', 'ux.freeze', () => void freezeFrame(), 'clip-freeze')] : [btn('background', 'ux.removeBg', () => panel('background'))]),
      btn('trash', 'menu.delete', s.deleteSelected, 'clip-delete')
    ]
  } else {
    items = [btn('split', 'ux.tool.split', split), btn('zoom', 'ux.tool.zoom', () => panel('zoom')), btn('copy', 'ux.duplicate', dup), btn('trash', 'menu.delete', s.deleteSelected, 'clip-delete')]
  }
  return <div className="clip-bar" role="toolbar" aria-label={t('ux.clipTools')} data-testid="clip-bar">{items}
    {btn('visibility', c.disabled ? 'studio.enableClip' : 'studio.disableClip', () =>
      s.updateClip(c.id, (clip) => ({ ...clip, disabled: !clip.disabled || undefined })), 'clip-toggle-visibility')}
  </div>
}

function GuideCard({ actions }: { actions?: ReactElement }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang), guide = useEditor((s) => s.guide)!
  const i = intent(guide)
  return (
    <section className="guide-card" data-testid="guide">
      <header><h2><Icon name={i.icon} /> {i.title[lang]}</h2>
        {actions ?? <button className="icon-btn" onClick={() => useEditor.getState().setGuide(null)} aria-label={t('common.close')}><Icon name="close" size={18} /></button>}</header>
      <ol className="steps">{i.steps.map((s, k) => <li key={k}>{s[lang]}</li>)}</ol>
      {i.tips.map((s, k) => <p key={k} className="hint">💡 {s[lang]}</p>)}
    </section>
  )
}

const SHORTCUTS: [string, string][] = [
  ['Space', 'desk.play'], ['S', 'ux.tool.split'], ['Delete / Backspace', 'ux.rippleDelete'], ['← →', 'ux.frameStep'], ['Shift ← →', 'ux.secondStep'],
  ['Home', 'ux.toStart'], ['Z', 'ux.tool.zoom'], ['T', 'ux.tool.text'], ['Ctrl/⌘ Z', 'menu.undo'], ['Shift Ctrl/⌘ Z', 'menu.redo'],
  ['Ctrl/⌘ I', 'ux.tool.add'], ['Ctrl/⌘ S', 'menu.save'], ['Ctrl/⌘ E', 'tool.export'], ['Ctrl/⌘ + scroll', 'ux.timelineZoom'], ['Esc', 'ux.closePanel'], ['?', 'ux.editingHelp']
]

function ShortcutSheet({ onClose }: { onClose: () => void }) {
  const t = useEditor((s) => s.t)
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal shortcuts" role="dialog" aria-modal="true" aria-label={t('ux.shortcuts')} onClick={(e) => e.stopPropagation()} data-testid="shortcuts">
        <h2>{t('ux.shortcuts')}</h2>
        <table><tbody>{SHORTCUTS.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{t(v)}</td></tr>)}</tbody></table>
        <div className="buttons"><button className="primary" onClick={onClose}>{t('common.close')}</button></div>
      </div>
    </div>
  )
}
