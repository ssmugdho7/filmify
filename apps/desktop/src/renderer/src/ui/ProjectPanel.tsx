import { useState } from 'react'
import { canvasSize, CAPTION_STYLES, cueEnd, cueStart, cueText, type CaptionStyleID, type RGBA } from '@engine/model'
import { captionEdits, toSRT } from '@engine/captions'
import { useEditor } from '../store'
import { formatTime } from './MediaPanel'

const toHex = (c: RGBA) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')

/** Shown in the inspector when no clip is selected: project settings and captions. */
export function ProjectPanel() {
  const s = useEditor()
  const { project, t } = s
  const { width, height } = canvasSize(project)
  const [editing, setEditing] = useState<string | null>(null)
  const setCues = (f: (c: typeof project.captions) => typeof project.captions) => s.edit((p) => { p.captions = f(p.captions) })

  const exportSRT = async () => {
    const path = await window.api.saveDialog(`${project.name}.srt`, 'subtitles')
    if (path) await window.api.writeText(path, toSRT(project.captions))
  }

  return (
    <>
      <section>
        <h3>{t('desk.project')}</h3>
        <label className="row"><span>{t('desk.name')}</span><input value={project.name} onChange={(e) => s.edit((p) => { p.name = e.target.value })} /></label>
        <label className="row"><span>{t('desk.fps')}</span>
          <select value={project.fps} onChange={(e) => s.edit((p) => { p.fps = Number(e.target.value) })} data-testid="project-fps">
            {[...new Set([24, 25, 30, 50, 60, project.fps])].sort((a, b) => a - b).map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <form key={`${width}×${height}`} className="project-dimensions" onSubmit={(e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const customSize = { width: Number(fields.get('width')), height: Number(fields.get('height')) }
          if (customSize.width !== width || customSize.height !== height) s.edit((p) => { p.customSize = customSize })
        }}>
          <label className="row"><span>{t('canvas.width')} (px)</span><input name="width" type="number" min={16} max={4096} step={2} required defaultValue={width} /></label>
          <label className="row"><span>{t('canvas.height')} (px)</span><input name="height" type="number" min={16} max={4096} step={2} required defaultValue={height} /></label>
          <button type="submit" data-testid="apply-canvas-size">{t('ux.applySize')}</button>
        </form>
        <label className="row"><span>{t('desk.background')}</span>
          <input type="color" value={toHex(project.background)} onChange={(e) => { const h = e.target.value; s.edit((p) => { p.background = { r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255, a: 1 } }) }} />
        </label>
      </section>
      <section>
        <h3>{t('tool.caption')}</h3>
        <label className="row"><span>{t('common.style')}</span>
          <select value={project.captionStyle} onChange={(e) => s.edit((p) => { p.captionStyle = e.target.value as CaptionStyleID })} data-testid="caption-style">
            {CAPTION_STYLES.map((id) => <option key={id} value={id}>{t(`caption.style.${id}`)}</option>)}
          </select>
        </label>
        {project.captions.length === 0 && <p className="hint">{t('caption.none')}</p>}
        <ol className="cues">
          {project.captions.map((c, i) => (
            <li key={c.id} className={s.playhead >= cueStart(c) && s.playhead < cueEnd(c) ? 'current' : ''}>
              <button className="time" onClick={() => s.seek(cueStart(c))}>{formatTime(cueStart(c))}</button>
              {editing === c.id
                ? <input autoFocus defaultValue={cueText(c)} onBlur={(e) => { setCues((cs) => captionEdits.setText(cs, c.id, e.target.value)); setEditing(null) }}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null) }} />
                : <span className="text" onDoubleClick={() => setEditing(c.id)} title={t('caption.editHint')}>{cueText(c)}</span>}
              <span className="cue-tools">
                <button className="mini" title={t('caption.earlier')} onClick={() => setCues((cs) => captionEdits.shift(cs, c.id, -0.1))}>−</button>
                <button className="mini" title={t('caption.later')} onClick={() => setCues((cs) => captionEdits.shift(cs, c.id, 0.1))}>+</button>
                {i < project.captions.length - 1 && <button className="mini" title={t('caption.merge')} onClick={() => setCues((cs) => captionEdits.mergeWithNext(cs, c.id))}>⤓</button>}
                {c.words.length > 1 && <button className="mini" title={t('caption.split')} onClick={() => setCues((cs) => captionEdits.split(cs, c.id))}>⫶</button>}
                <button className="mini" title={t('menu.delete')} onClick={() => setCues((cs) => captionEdits.remove(cs, c.id))}>✕</button>
              </span>
            </li>
          ))}
        </ol>
        <div className="pair">
          <button onClick={() => setCues((cs) => captionEdits.add(cs, s.playhead, t('caption.newText')))}>{t('caption.addAtPlayhead')}</button>
          {project.captions.length > 0 && <button onClick={exportSRT}>{t('caption.exportSRT')}</button>}
        </div>
      </section>
    </>
  )
}
