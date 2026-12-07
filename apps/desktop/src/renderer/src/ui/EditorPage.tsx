// The Editor page, kept simple: a big preview, one row of large labelled tools that are always there, a bar of
// actions for the selected clip, and the timeline. Panels open on the right; the full Inspector (keyframes and
// exact numbers) is folded away under "Advanced".
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { DEFAULT_INK } from '@engine/ink'
import { ASPECTS, TEXT_ANIMATIONS, contentKind, contentValue, textContent, type AspectPreset, type TextLayer } from '@engine/model'
import { duplicate, splitAt } from '@engine/edit'
import { intent } from '@engine/intents'
import { FAMILIES } from '@engine/fonts'
import { useModules } from '../modules'
import { findClip, useEditor, type ToolPanel } from '../store'
import { createProject, exportCurrentFrame, exportVideo, freezeFrame, importToTimeline, openProject, saveProject } from '../actions'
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

const ESSENTIALS = ['add', 'aiEdit', 'split', 'text', 'annotate', 'audio', 'captions', 'undo', 'redo']
type Workspace = { media: boolean; inspector: boolean; clipActions: boolean; tools: boolean; timeline: 'small' | 'standard' | 'large' | 'hidden' }
const DEFAULT_VIEW: Workspace = { media: false, inspector: false, clipActions: true, tools: false, timeline: 'standard' }

function loadWorkspace(): Workspace {
  try {
    const saved = JSON.parse(localStorage.getItem('filmify.editorView') ?? '{}')
    return {
      media: saved.media === true, inspector: saved.inspector === true, clipActions: saved.clipActions !== false, tools: saved.tools === true,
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
      if (id === 'annotate') { s.setPlaying(false); s.setPickPoint(null) }
      s.setPanel(s.panel === id ? null : id)
  }
}

export function EditorPage() {
  const t = useEditor((s) => s.t)
  const panel = useEditor((s) => s.panel), guide = useEditor((s) => s.guide)
  const selectedId = useEditor((s) => s.selectedId)
  const empty = useEditor((s) => s.project.tracks.every((tr) => !tr.clips.length))
  const [script, setScript] = useState(false)
  const [help, setHelp] = useState(false)
  const touring = useEditor((s) => !!s.tour)
  const focused = useEditor((s) => s.focusPreview)
  const [view, setView] = useState(loadWorkspace)
  const [drawer, setDrawer] = useState(true)
  const [ink, setInk] = useState(DEFAULT_INK)
  const [inkSeconds, setInkSeconds] = useState(3)
  const inspector = useRef<HTMLDetailsElement>(null)
  const updateView = (patch: Partial<Workspace>) => setView((prev) => ({ ...prev, ...patch }))
  useEffect(() => { localStorage.setItem('filmify.editorView', JSON.stringify(view)) }, [view])
  useEffect(() => { if (panel) { setDrawer(true); if (inspector.current) inspector.current.open = false } }, [panel])

  // The first time in the editor, the feature tour starts by itself (until finished or skipped).
  useEffect(() => { if (!useEditor.getState().tour && shouldAutoStart(localKV(), 'editor')) startTour('editor') }, [])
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
      if (useEditor.getState().tour || useEditor.getState().exportState) return
      if (e.key === 'Escape') {
        if (useEditor.getState().focusPreview) useEditor.setState({ focusPreview: false })
        else { useEditor.getState().setPanel(null); setHelp(false) }
        return
      }
      if (useEditor.getState().focusPreview) return
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      if (e.key === '?') setHelp((h) => !h)
      else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'z') runTool('zoom')
      else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 't') runTool('text')
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  return (
    <div className={`editor-page timeline-${touring ? 'standard' : view.timeline}`} data-testid="editor">
      {!focused && <EditorTopBar onHelp={() => setHelp(true)} view={view} updateView={updateView}
        onInspector={() => { setDrawer(true); updateView({ inspector: !view.inspector }); if (panel) useEditor.getState().setPanel(null) }} />}
      <div className="editor-main">
        {view.media && !focused && <MediaPanel />}
        <div className="stage-col">
          <div className="stage-host">
            <PreviewPanel ink={panel === 'annotate' && drawer && !touring && !empty ? ink : undefined} inkSeconds={inkSeconds} />
            {empty && !focused && <div className="empty-overlay">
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
        <aside className="side" hidden={focused || !(touring || (drawer && (view.inspector || panel || guide)))} data-testid="editor-dock">
          <div className="dock-head"><span>{t('ux.workspacePanel')}</span><button className="icon-btn" aria-label={t('ux.hidePanel')}
            title={t('ux.hidePanel')} onClick={() => { setDrawer(false); updateView({ inspector: false }) }} data-testid="hide-dock"><Icon name="close" size={18} /></button></div>
          <details ref={inspector} className="advanced" data-testid="advanced"
            onToggle={(e) => { if (e.currentTarget.open) useEditor.getState().setPanel(null) }}>
            <summary>{t('ux.clipInspector')}</summary>
            <Inspector />
          </details>
          {panel === 'annotate' ? <section className="tool-panel" data-testid="panel-annotate">
            <header><h2>{t('ink.title')}</h2></header>
            <div className="tool-panel-body">
              <InkTools style={ink} change={setInk} />
              <label className="row"><span>{t('ink.hold')}</span>
                <select value={inkSeconds} onChange={(e) => setInkSeconds(Number(e.target.value))}>
                  {[1, 3, 5, 10].map((v) => <option key={v} value={v}>{v} s</option>)}
                </select>
              </label>
              <p className="hint">{t(empty ? 'ink.needMedia' : 'ink.editorHelp')}</p>
            </div>
          </section> : panel ? <ToolPanelView panel={panel} /> : guide ? <GuideCard /> : <SideHint />}
        </aside>
      </div>
      {!focused && <ToolRow expanded={touring || view.tools} toggle={() => updateView({ tools: !view.tools })}
        activate={(id) => {
          if (panel === id && !drawer) { setDrawer(true); return }
          runTool(id)
        }} />}
      {!focused && (touring || view.clipActions) && selectedId && <ClipBar />}
      {!focused && (touring || view.timeline !== 'hidden') && <Timeline />}
      {script && <ScriptDialog onClose={() => setScript(false)} />}
      {help && <ShortcutSheet onClose={() => setHelp(false)} />}
    </div>
  )
}

function EditorTopBar({ onHelp, onInspector, view, updateView }: { onHelp: () => void; onInspector: () => void; view: Workspace; updateView: (value: Partial<Workspace>) => void }) {
  const s = useEditor()
  const { t, project } = s
  return (
    <header className="toolbar editor-top">
      <input className="project-name" value={project.name} onChange={(e) => s.edit((p) => { p.name = e.target.value })} aria-label={t('ux.projectName')} />
      <div className="group">
        <button onClick={() => void createProject()} title="Ctrl/⌘ N" data-testid="project-new">{t('menu.new')}</button>
        <button onClick={() => void openProject()} title="Ctrl/⌘ O" data-testid="project-open">{t('menu.open')}</button>
        <button onClick={() => void saveProject()} title="Ctrl/⌘ S" data-testid="project-save">{t('menu.save')}{s.dirty ? ' •' : ''}</button>
        <button onClick={() => void saveProject(true)} title="Shift Ctrl/⌘ S" data-testid="project-save-as">{t('ux.saveAs')}</button>

      </div>
      <label className="inline aspect-pick">
        <select value={project.customSize ? 'custom' : project.aspect} onChange={(e) => s.setAspect(e.target.value as AspectPreset)} aria-label={t('common.aspect')}>
          {Object.entries(ASPECTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          {project.customSize && <option value="custom">{t('ux.custom')}</option>}
        </select>
      </label>
      <button className={s.panel === 'project' ? 'on' : ''} onClick={() => runTool('project')} aria-pressed={s.panel === 'project'} data-testid="project-settings">{t('ux.projectSettings')}</button>
      <div className="spacer" />
      <div className="group delivery-actions">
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
            <button aria-pressed={view.inspector} onClick={onInspector} data-testid="view-inspector">{t('ux.clipInspector')}</button>
            <button aria-pressed={view.clipActions} onClick={() => updateView({ clipActions: !view.clipActions })} data-testid="view-clips">{t('ux.clipTools')}</button>
            <label className="row"><span>{t('ux.timelineLabel')}</span><select value={view.timeline} data-testid="view-timeline"
              onChange={(e) => {
                const value = e.target.value
                if (value === 'small' || value === 'large' || value === 'standard' || value === 'hidden') updateView({ timeline: value })
              }}>
              {(['small', 'standard', 'large', 'hidden'] as const).map((v) => <option key={v} value={v}>{t(`ux.timeline.${v}`)}</option>)}
            </select></label>
            <button className="link" onClick={() => updateView(DEFAULT_VIEW)}>{t('ux.resetView')}</button>
          </div>
        </details>
        <button onClick={() => useEditor.setState({ focusPreview: true })} data-testid="preview-focus">{t('ux.previewOnly')}</button>
        <HelpMenu onShortcuts={onHelp} />
      <button onClick={() => exportCurrentFrame()} title="Shift Ctrl/⌘ E">{t('tool.frame')}</button>
      <button className="primary" onClick={exportVideo} title="Ctrl/⌘ E" data-testid="export"
        disabled={!project.tracks.some((t) => t.clips.length) && !project.captions.length}>{t('tool.export')}</button>
      </div>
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
      <Icon name={tool.icon} size={22} /><span>{t(tool.key)}</span>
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
  const dup = () => { let id: string | null = null; s.edit((p) => { id = duplicate(p, c.id) }); if (id) useEditor.setState({ selectedId: id }) }
  const split = () => { if (s.playhead > c.start && s.playhead < c.start + c.duration) { let r: string | null = null; s.edit((p) => { r = splitAt(p, c.id, s.playhead) }); if (r) useEditor.setState({ selectedId: r }) } }
  const replace = async () => {
    const [path] = await window.api.openMedia()
    if (!path) return
    const [m] = await s.importFiles([path])
    if (m) s.updateClip(c.id, (x) => ({ ...x, content: { media: { _0: m.id } } }))
  }
  const panel = (p: ToolPanel) => s.setPanel(p)
  let items: ReactElement[] = []
  if (kind === 'text') {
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
  return <div className="clip-bar" role="toolbar" aria-label={t('ux.clipTools')} data-testid="clip-bar">{items}</div>
}

function GuideCard() {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang), guide = useEditor((s) => s.guide)!
  const i = intent(guide)
  return (
    <section className="guide-card" data-testid="guide">
      <header><h2><Icon name={i.icon} /> {i.title[lang]}</h2>
        <button className="icon-btn" onClick={() => useEditor.getState().setGuide(null)} aria-label={t('common.close')}><Icon name="close" size={18} /></button></header>
      <ol className="steps">{i.steps.map((s, k) => <li key={k}>{s[lang]}</li>)}</ol>
      {i.tips.map((s, k) => <p key={k} className="hint">💡 {s[lang]}</p>)}
    </section>
  )
}

function SideHint() {
  const t = useEditor((s) => s.t)
  return (
    <section className="side-hint">
      <p>{t('ux.sideHint')}</p>
      <ul>
        <li><kbd>S</kbd> {t('ux.tool.split')}</li>
        <li><kbd>Delete</kbd> {t('ux.rippleDelete')}</li>
        <li><kbd>Space</kbd> {t('desk.play')}</li>
        <li><kbd>?</kbd> {t('ux.shortcuts')}</li>
      </ul>
    </section>
  )
}

const SHORTCUTS: [string, string][] = [
  ['Space', 'desk.play'], ['S', 'ux.tool.split'], ['Delete / Backspace', 'ux.rippleDelete'], ['← →', 'ux.frameStep'], ['Shift ← →', 'ux.secondStep'],
  ['Home', 'ux.toStart'], ['Z', 'ux.tool.zoom'], ['T', 'ux.tool.text'], ['Ctrl/⌘ Z', 'menu.undo'], ['Shift Ctrl/⌘ Z', 'menu.redo'],
  ['Ctrl/⌘ I', 'ux.tool.add'], ['Ctrl/⌘ S', 'menu.save'], ['Ctrl/⌘ E', 'tool.export'], ['Ctrl/⌘ + scroll', 'ux.timelineZoom'], ['Esc', 'ux.closePanel'], ['?', 'ux.shortcuts']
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



/** The ? button: replay the feature tour, keyboard shortcuts, or the Learn page. */
function HelpMenu({ onShortcuts }: { onShortcuts: () => void }) {
  const t = useEditor((s) => s.t)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const item = (label: string, run: () => void, testid: string) => (
    <button role="menuitem" onPointerDown={(e) => e.stopPropagation()} onClick={() => { setOpen(false); run() }} data-testid={testid}>{label}</button>
  )
  return (
    <div className="menu-wrap">
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title={t('ux.help')} aria-label={t('ux.help')} data-testid="help-btn"><Icon name="help" /></button>
      {open && (
        <div className="menu" role="menu" onPointerDown={(e) => e.stopPropagation()}>
          {item(t('ux.featureTour'), () => startTour('editor'), 'help-tour')}
          {item(t('ux.takeQuickTour'), () => startTour('quickStart'), 'help-quick-start')}
          {item(`${t('ux.shortcuts')}  ?`, onShortcuts, 'help-shortcuts')}
          {item(t('ux.nav.learn'), () => useEditor.getState().setPage('learn'), 'help-learn')}
        </div>
      )}
    </div>
  )
}
