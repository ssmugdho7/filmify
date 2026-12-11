// Settings › AI Providers: keys (stored encrypted by the system, never shown again), base URLs, models, and which
// provider handles voices, captions and writing.
import { useEffect, useState } from 'react'
import { isReady, listModels, modelFor, PROVIDERS, readyProviders, type AIState, type Capability, type ProviderID } from '@engine/ai'
import { useAI } from '../aiState'
import { useEditor } from '../store'
import { Modal } from './AIDialogs'
import { TokenSaverControl } from './TokenSaverControl'
import { ModulesPanel } from './ModulesPanel'

const CAPS: Capability[] = ['voice', 'transcription', 'text']

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const t = useEditor((s) => s.t)
  const ai = useAI((s) => s.state)
  const load = useAI((s) => s.load)
  const [showModules, setShowModules] = useState(false)
  const [open, setOpen] = useState<ProviderID | null>(null)
  useEffect(() => { void load() }, [])
  if (!ai) return null

  const save = async (next: AIState) => { await window.api.saveAISettings({ configs: next.configs, routing: next.routing }); await load() }
  const setRouting = (c: Capability, p: ProviderID | null) => save({ ...ai, routing: { ...ai.routing, [c]: p } })

  return (
    <Modal title={t('settings.ai')} onClose={onClose} wide>
      <p className="hint">{t('desk.keysPrivacy')}</p>
      {!ai.encryption && <p className="error">{t('desk.noEncryption')}</p>}
      <TokenSaverControl id="settings-token-saver" />
      <h3>{t('settings.defaults')}</h3>
      {CAPS.map((c) => (
        <label className="row" key={c}><span>{t(`ai.cap.${c}`)}</span>
          <select value={ai.routing[c] ?? ''} onChange={(e) => setRouting(c, (e.target.value || null) as ProviderID | null)} data-testid={`route-${c}`}>
            <option value="">{c === 'voice' ? t('ai.builtinVoices') : c === 'transcription' ? t('ai.onDeviceWhisper') : t('ai.none')}</option>
            {readyProviders(ai, c).map((p) => <option key={p} value={p}>{PROVIDERS.find((x) => x.id === p)!.name}</option>)}
          </select>
        </label>
      ))}
      <h3>{t('settings.providers')}</h3>
      <ul className="providers">
        {PROVIDERS.map((p) => (
          <li key={p.id}>
            <button className="provider-head" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id}>
              <span>{p.name}</span>
              <span className="caps">{p.capabilities.map((c) => t(`ai.cap.${c}`)).join(' · ')}</span>
              {isReady(ai, p.id) && <span className="ok">✓</span>}
            </button>
            {open === p.id && <ProviderEditor ai={ai} id={p.id} save={save} reload={load} />}
          </li>
        ))}
      </ul>
      <details className="export-settings" onToggle={(event) => setShowModules(event.currentTarget.open)}>
        <summary data-testid="settings-modules">{t('modules.title')}</summary>
        {showModules && <ModulesPanel />}
      </details>
      <div className="buttons"><button className="primary" onClick={onClose}>{t('common.close')}</button></div>
    </Modal>
  )
}

function ProviderEditor({ ai, id, save, reload }: { ai: AIState; id: ProviderID; save: (s: AIState) => Promise<void>; reload: () => Promise<unknown> }) {
  const t = useEditor((s) => s.t)
  const info = PROVIDERS.find((p) => p.id === id)!
  const cfg = ai.configs[id] ?? { baseURL: '', models: {} }
  const [key, setKey] = useState('')
  const [baseURL, setBaseURL] = useState(cfg.baseURL || info.baseURL)
  const [models, setModels] = useState<Record<string, string>>(Object.fromEntries(info.capabilities.map((c) => [c, modelFor(ai, id, c)])))
  const [available, setAvailable] = useState<string[]>([])
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const saveConfig = () => save({ ...ai, configs: { ...ai.configs, [id]: { baseURL: baseURL.trim() === info.baseURL ? '' : baseURL.trim(), models } } })
  const saveKey = async () => {
    try { await window.api.setAIKey(id, key); setKey(''); await reload(); setMsg({ ok: true, text: t('desk.keySaved') }) }
    catch (e) { setMsg({ ok: false, text: String((e as Error).message) }) }
  }
  const removeKey = async () => {
    await window.api.setAIKey(id, '')
    // Removing a key also stops routing jobs to that provider.
    const routing = Object.fromEntries(Object.entries(ai.routing).map(([c, p]) => [c, p === id ? null : p]))
    await save({ ...ai, routing }); setMsg(null)
  }
  const fetchModels = async () => {
    setMsg(null)
    try { await saveConfig(); const list = await listModels(id); setAvailable(list); setMsg({ ok: true, text: `${t('settings.keyWorks')} · ${list.length}` }) }
    catch (e) { setMsg({ ok: false, text: String((e as Error).message) }) }
  }

  return (
    <div className="provider-body">
      {info.keyRequired || id === 'openAICompatible' ? (
        <label className="row"><span>{t('settings.apiKey')}{!info.keyRequired && ` (${t('settings.optional')})`}</span>
          <span className="pair">
            <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)}
              placeholder={ai.hasKey[id] ? '••••••••  ' + t('desk.keyStored') : ''} data-testid={`key-${id}`} />
            <button disabled={!key.trim()} onClick={saveKey}>{t('settings.save')}</button>
            {ai.hasKey[id] && <button className="danger" onClick={removeKey}>{t('settings.remove')}</button>}
          </span>
        </label>
      ) : null}
      {info.keyURL && <p className="hint"><a href={info.keyURL} target="_blank" rel="noreferrer">{t('settings.getKey')} ↗</a></p>}
      <details open={id === 'openAICompatible'}>
        <summary>{t('settings.advanced')}</summary>
        <label className="row"><span>Base URL</span><input type="url" value={baseURL} onChange={(e) => setBaseURL(e.target.value)} /></label>
        {info.capabilities.map((c) => (
          <label className="row" key={c}><span>{t(`ai.cap.${c}`)}</span>
            <input type="text" list={`models-${id}`} value={models[c] ?? ''} onChange={(e) => setModels({ ...models, [c]: e.target.value })} />
          </label>
        ))}
        <datalist id={`models-${id}`}>{available.map((m) => <option key={m} value={m} />)}</datalist>
        <div className="pair">
          <button onClick={saveConfig}>{t('settings.save')}</button>
          <button disabled={!isReady(ai, id) && info.keyRequired} onClick={fetchModels}>{t('settings.fetchModels')}</button>
        </div>
      </details>
      {msg && <p className={msg.ok ? 'hint ok' : 'error'}>{msg.text}</p>}
    </div>
  )
}
