import { useState } from 'react'
import { projectDuration } from '@engine/model'
import { PLATFORMS, REFRAME_MODES, overLimit, resolvePreset, type ReframeMode } from '@engine/presets'
import { useEditor } from '../store'
import { runExports } from '../actions'

export function ExportDialog() {
  const st = useEditor((s) => s.exportState)
  const project = useEditor((s) => s.project)
  const t = useEditor((s) => s.t)
  const [picked, setPicked] = useState<string[]>(['master'])
  const [mode, setMode] = useState<ReframeMode>('blurFill')
  if (!st) return null
  const close = () => useEditor.getState().setExportState(null)
  const seconds = projectDuration(project)
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  if (st.phase === 'choose') {
    const project0 = resolvePreset(PLATFORMS.find((p) => p.id === 'master')!, project)
    const reshaped = picked.some((id) => { const p = resolvePreset(PLATFORMS.find((x) => x.id === id)!, project); return p.width * project0.height !== p.height * project0.width })
    return (
      <div className="modal-backdrop">
        <div className="modal wide" role="dialog" aria-modal="true" aria-label={t('export.video')}>
          <h2>{t('export.video')}</h2>
          <p className="hint">{t('export.pickPlatforms')}</p>
          <div className="platforms">
            {PLATFORMS.map((p0) => {
              const p = resolvePreset(p0, project)
              const over = overLimit(p, seconds)
              return (
                <label key={p.id} className={`platform ${picked.includes(p.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
                  <span className="pname">{p.id === 'master' ? `${t('desk.projectSize')}` : p.name}</span>
                  <span className="psize">{p.width}×{p.height}</span>
                  {over > 0 && <span className="warn" title={t('export.tooLong').replace('%d', String(Math.round(seconds))).replace('%d', String(p.maxSeconds))}>⚠ {Math.round(p.maxSeconds!)}s</span>}
                </label>
              )
            })}
          </div>
          {reshaped && (
            <label className="row"><span>{t('export.reframe')}</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as ReframeMode)}>
                {REFRAME_MODES.map((m) => <option key={m} value={m}>{t(`reframe.${m}`)}</option>)}
              </select>
            </label>
          )}
          <div className="buttons">
            <button onClick={close}>{t('common.cancel')}</button>
            <button className="primary" disabled={!picked.length} onClick={() => runExports(picked, mode)} data-testid="export-go">{t('tool.export')} ({picked.length})</button>
          </div>
        </div>
      </div>
    )
  }

  const running = st.phase === 'running'
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        <h2>{running ? t('desk.exporting') : t('export.done')}</h2>
        <ul className="jobs">
          {st.jobs.map((j) => (
            <li key={j.path}>
              <div className="jhead"><strong>{j.presetId === 'master' ? t('desk.projectSize') : j.name}</strong>{j.done && !j.error && <span className="ok">✓</span>}</div>
              <div className="path">{j.path}</div>
              {!j.done && <progress value={j.progress} max={1} />}
              {j.error && <p className="error">{j.error}</p>}
              {j.done && !j.error && (
                <div className="pair">
                  <button onClick={() => window.api.showInFolder(j.path)}>{t('desk.showFile')}</button>
                  <button onClick={() => window.api.openPath(j.path)}>{t('desk.openFile')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="buttons">
          {running && <button onClick={() => st.abort?.abort()}>{t('common.cancel')}</button>}
          {!running && <button className="primary" onClick={close} data-testid="export-close">{t('common.close')}</button>}
        </div>
      </div>
    </div>
  )
}
