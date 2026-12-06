import { useEditor } from '../store'

export function ExportDialog() {
  const st = useEditor((s) => s.exportState)
  const t = useEditor((s) => s.t)
  if (!st) return null
  const close = () => useEditor.getState().setExportState(null)
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true">
        <h2>{st.done ? (st.error ? t('common.error') : t('desk.exported')) : t('desk.exporting')}</h2>
        <p className="path">{st.path}</p>
        {!st.done && <progress value={st.progress} max={1} />}
        {st.error && <p className="error">{st.error}</p>}
        <div className="buttons">
          {!st.done && <button onClick={() => st.abort?.abort()}>{t('common.cancel')}</button>}
          {st.done && !st.error && <button onClick={() => window.api.showInFolder(st.path)}>{t('desk.showFile')}</button>}
          {st.done && !st.error && <button onClick={() => window.api.openPath(st.path)}>{t('desk.openFile')}</button>}
          {st.done && <button className="primary" onClick={close}>{t('common.close')}</button>}
        </div>
      </div>
    </div>
  )
}
