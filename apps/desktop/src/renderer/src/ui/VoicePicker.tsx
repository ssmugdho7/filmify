import { useEffect, useState } from 'react'
import { listVoices, provider, readyProviders, type AIState, type VoiceEngine, type VoiceOption } from '@engine/ai'
import { useEditor } from '../store'

/** Picks an engine (the computer's free voices or any provider with a key) and one of its voices. */
export function VoicePicker({ ai, engine, setEngine, voice, setVoice, preferBangla }: {
  ai: AIState; engine: VoiceEngine; setEngine: (e: VoiceEngine) => void; voice: VoiceOption | null; setVoice: (v: VoiceOption | null) => void; preferBangla: boolean
}) {
  const t = useEditor((s) => s.t)
  const [voices, setVoices] = useState<VoiceOption[]>([])
  const [error, setError] = useState<string | null>(null)
  const ready = readyProviders(ai, 'voice')

  useEffect(() => {
    let live = true
    setError(null); setVoices([]); setVoice(null)
    listVoices(ai, engine).then((list) => {
      if (!live) return
      setVoices(list)
      setVoice(list.find((v) => v.languageCode.toLowerCase().startsWith(preferBangla ? 'bn' : 'en')) ?? list[0] ?? null)
    }).catch((e) => live && setError(String(e.message ?? e)))
    return () => { live = false }
  }, [engine])

  return (
    <>
      <label className="row"><span>{t('ai.engine')}</span>
        <select value={engine ?? ''} onChange={(e) => setEngine((e.target.value || null) as VoiceEngine)} data-testid="voice-engine">
          <option value="">{t('ai.builtinVoices')}</option>
          {ready.map((p) => <option key={p} value={p}>{provider(p).name}</option>)}
        </select>
      </label>
      <label className="row"><span>{t('common.voice')}</span>
        <select value={voice?.id ?? ''} onChange={(e) => setVoice(voices.find((v) => v.id === e.target.value) ?? null)} data-testid="voice-select">
          {voices.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.languageCode})</option>)}
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      {!engine && preferBangla && voices.length > 0 && !voices.some((v) => v.languageCode.toLowerCase().startsWith('bn')) && <p className="hint">{t('desk.noBanglaVoice')}</p>}
      {ready.length === 0 && <p className="hint">{t('ai.addKeysHint')}</p>}
    </>
  )
}
