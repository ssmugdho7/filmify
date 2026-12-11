import { useEffect, useState } from 'react'
import { releaseNarrator } from '@engine/narrator'
import { cancelTranscription } from '@engine/transcribe'
import { moduleEnabled, moduleTitle, useModules } from '../modules'
import { useEditor } from '../store'

const EDITOR_MODULES = ['aiEdit', 'myVoices'] as const

export function ModulesPanel() {
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const disabled = useModules((s) => s.disabled)
  const setEnabled = useModules((s) => s.setEnabled)
  const [bytes, setBytes] = useState<number>()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  const refresh = async () => {
    const info = await window.api.modelsInfo()
    setBytes(info.bytes)
  }
  useEffect(() => { void refresh().catch((e) => setError(String(e))) }, [])
  const action = async (remove: boolean) => {
    setBusy(true); setError(''); setStatus('')
    try {
      cancelTranscription()
      releaseNarrator()
      if (remove) { await window.api.deleteModels(); await refresh(); setConfirm(false) }
      else await window.api.unloadVoiceEngines()
      setStatus(t(remove ? 'modules.cleared' : 'modules.released'))
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }

  const size = bytes === undefined ? '…' : new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en', { maximumFractionDigits: 1 })
    .format(bytes / (1024 * 1024)) + ' MB'
  return <section className="module-panel" data-testid="modules-panel">
    <div className="module-list">
      {EDITOR_MODULES.map((id) => <label key={id} className="inline">
        <input type="checkbox" checked={moduleEnabled(id, disabled)} data-testid={`module-${id}`}
          onChange={(e) => setEnabled(id, e.target.checked)} /> {t(moduleTitle(id))}
      </label>)}
    </div>
    <h2>{t('modules.storage')}</h2>
    <div className="module-cache">
      <div><strong>{t('modules.speechCache')}</strong><span data-testid="modules-model-size">{size}</span></div>
      <p className="hint">{t('modules.speechHint')}</p>
      {confirm ? <div className="module-confirm">
        <p>{t('modules.confirm')}</p>
        <div className="pair"><button disabled={busy} onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
          <button className="danger" disabled={busy} data-testid="modules-clear-confirm" onClick={() => void action(true)}>{t('modules.clear')}</button></div>
      </div> : <button disabled={busy || !bytes} onClick={() => setConfirm(true)} data-testid="modules-clear">{t('modules.clear')}</button>}
    </div>
    <button disabled={busy} onClick={() => void action(false)} data-testid="modules-release">{t('modules.release')}</button>
    {status && <p className="hint" role="status">{status}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>
}
