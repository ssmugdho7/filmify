import { useEffect, useState } from 'react'
import { listVoices, provider, readyProviders, type AIState, type VoiceEngine, type VoiceOption } from '@engine/ai'
import { useEditor } from '../store'
import { LicenseBadge } from './LicenseBadge'
import { useModules } from '../modules'
import { localVoice } from '@engine/narrator'
import type { CloneEngine } from '@engine/clones'

/** Picks an engine (the computer's free voices or any provider with a key) and one of its voices. */
export function VoicePicker({ ai, engine, setEngine, voice, setVoice, preferBangla }: {
  ai: AIState; engine: VoiceEngine; setEngine: (e: VoiceEngine) => void; voice: VoiceOption | null; setVoice: (v: VoiceOption | null) => void; preferBangla: boolean
}) {
  const t = useEditor((s) => s.t)
  const [voices, setVoices] = useState<VoiceOption[]>([])
  const [error, setError] = useState<string | null>(null)
  const cloneEnabled = useModules((s) => !s.disabled.includes('myVoices'))
  const ready = readyProviders(ai, 'voice')
  const [mine, setMine] = useState(0)
  useEffect(() => { if (cloneEnabled) void window.api.voices().then((v) => setMine(v.length)).catch(() => undefined) }, [cloneEnabled])

  useEffect(() => {
    if (!cloneEnabled && engine === 'myVoices') { setEngine(null); return }
    let live = true
    setError(null); setVoices([]); setVoice(null)
    listVoices(ai, engine).then((list) => {
      if (!live) return
      setVoices(list)
      setVoice(list.find((v) => v.languageCode.toLowerCase().startsWith(preferBangla ? 'bn' : 'en')) ?? list[0] ?? null)
    }).catch((e) => live && setError(String(e.message ?? e)))
    return () => { live = false }
  }, [engine, cloneEnabled, preferBangla])

  return (
    <>
      <label className="row"><span>{t('ai.engine')}</span>
        <select value={engine ?? ''} onChange={(e) => setEngine((e.target.value || null) as VoiceEngine)} data-testid="voice-engine">
          <option value="">{t('ai.builtinVoices')}</option>
          {cloneEnabled && (mine > 0 || engine === 'myVoices') && <option value="myVoices">{t('ai.myVoices')}</option>}
          {ready.map((p) => <option key={p} value={p}>{provider(p).name}</option>)}
        </select>
      </label>
      <label className="row"><span>{t('common.voice')}</span>
        <select value={voice?.id ?? ''} onChange={(e) => setVoice(voices.find((v) => v.id === e.target.value) ?? null)} data-testid="voice-select">
          {voices.map((v) => <option key={v.id} value={v.id}>{localVoice(v.id) ? t(`narration.voice.${v.id}`) : `${v.name} (${v.languageCode})`}</option>)}
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      {!engine && preferBangla && voices.length > 0 && !voices.some((v) => v.languageCode.toLowerCase().startsWith('bn')) && <p className="hint">{t('desk.noBanglaVoice')}</p>}
      {ready.length === 0 && mine === 0 && <p className="hint">{t('ai.addKeysHint')}</p>}
      {engine === 'myVoices' && voice && <MyVoiceLicense id={voice.id} />}
    </>
  )
}

/** The licence badge of the chosen cloned voice, so "personal use only" is visible where the voice-over is made. */
function MyVoiceLicense({ id }: { id: string }) {
  const [engine, setEngine] = useState<CloneEngine | null>(null)
  useEffect(() => { void window.api.voices().then((v) => setEngine((v.find((x) => x.id === id)?.engine as CloneEngine) ?? null)) }, [id])
  return engine ? <p className="hint"><LicenseBadge engine={engine} /></p> : null
}
