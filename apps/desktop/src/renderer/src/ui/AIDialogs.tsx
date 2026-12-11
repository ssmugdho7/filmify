// AI Voice (text → voice-over at the playhead) and Script to Video (script → scenes, voice-over and captions).
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { aiWriter, synthesize, textModel, TONES, WritingBudgetError, type Tone, type VoiceEngine, type VoiceOption } from '@engine/ai'
import { CAPTION_STYLE_LIST, captionStyle, chunkCues } from '@engine/captions'
import { ASPECTS, mediaContent, newClip, pathToFileURL, uuid, type AspectPreset, type CaptionStyleID } from '@engine/model'
import { probeMedia } from '@engine/media'
import { buildScriptVideo, estimateWordTimings, voiceTrack } from '@engine/scriptToVideo'
import { useAI } from '../aiState'
import { openDraft } from '../actions'
import { useEditor } from '../store'
import { VoicePicker } from './VoicePicker'
import { localVoice } from '@engine/narrator'
import type { DeliveryStyle } from '@engine/narrationPlan'
import { NarrationDelivery } from './NarrationDelivery'

const hasBangla = (s: string) => /[ঀ-৿]/.test(s)

/** Page forms share the markup of their dialog counterparts. */
export const AsPage = createContext(false)

export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const page = useContext(AsPage)
  useEffect(() => {
    if (page) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose, page])
  if (page) return <section className={`page-card ${wide ? 'wide' : ''}`} aria-label={title}><h1>{title}</h1>{children}</section>
  return (
    <div className="modal-backdrop">
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function useAIState() {
  const ai = useAI((s) => s.state)
  const load = useAI((s) => s.load)
  useEffect(() => { void load() }, [])
  return ai
}

export function VoiceDialog({ onClose, initialText = '' }: { onClose: () => void; initialText?: string }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const ai = useAIState()
  const [text, setText] = useState(initialText)
  const [engine, setEngine] = useState<VoiceEngine>(null)
  const [voice, setVoice] = useState<VoiceOption | null>(null)
  const [delivery, setDelivery] = useState<DeliveryStyle>('natural')
  const [rate, setRate] = useState(1)
  const [alsoCaption, setAlsoCaption] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (ai) setEngine(ai.routing.voice ?? null) }, [ai !== null])

  const generate = async () => {
    if (!ai || !voice || !text.trim()) return
    setBusy(true); setError(null)
    try {
      const path = await synthesize(ai, engine, text, voice, rate, delivery)
      const dur = (await probeMedia(path))?.duration
      if (!dur) throw new Error('The voice-over file could not be read.')
      const start = useEditor.getState().playhead
      useEditor.getState().edit((p) => {
        const item = { id: uuid(), url: pathToFileURL(path), kind: 'audio' as const, duration: dur }
        p.media.push(item)
        voiceTrack(p).clips.push(newClip(mediaContent(item.id), start, dur))
        if (alsoCaption) {
          const cues = chunkCues(estimateWordTimings(text, start, dur), captionStyle(p.captionStyle).maxWordsPerLine)
          p.captions = [...p.captions, ...cues].sort((a, b) => a.words[0].start - b.words[0].start)
        }
      })
      onClose()
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  return (
    <Modal title={t('tool.voice')} onClose={onClose}>
      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('desk.voicePlaceholder')} data-testid="voice-text" />
      {ai && <VoicePicker ai={ai} engine={engine} setEngine={setEngine} voice={voice} setVoice={setVoice} preferBangla={hasBangla(text) || (!text.trim() && lang === 'bn')} />}
      {!engine && voice && localVoice(voice.id) && <><NarrationDelivery value={delivery} onChange={setDelivery} /><p className="hint">{t('narration.downloadHint')}</p></>}
      <label className="row"><span>{t('insp.speed')}</span>
        <span className="slider"><input type="range" min={0.7} max={1.3} step={0.05} value={rate} onChange={(e) => setRate(parseFloat(e.target.value))} /><output>{rate.toFixed(2)}</output></span>
      </label>
      <label className="row"><span>{t('voice.alsoCaption')}</span><input type="checkbox" checked={alsoCaption} onChange={(e) => setAlsoCaption(e.target.checked)} /></label>
      {busy && <progress />}
      {error && <p className="error">{error}</p>}
      <div className="buttons">
        <button onClick={onClose}>{t('common.cancel')}</button>
        <button className="primary" disabled={busy || !voice || !text.trim()} onClick={generate} data-testid="voice-generate">{busy ? t('common.working') : t('voice.generate')}</button>
      </div>
    </Modal>
  )
}

export function ScriptDialog({ onClose }: { onClose: () => void }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const ai = useAIState()
  const [script, setScript] = useState('')
  const [engine, setEngine] = useState<VoiceEngine>(null)
  const [voice, setVoice] = useState<VoiceOption | null>(null)
  const [delivery, setDelivery] = useState<DeliveryStyle>('natural')
  const [aspect, setAspect] = useState<AspectPreset>('portrait9x16')
  const [style, setStyle] = useState<CaptionStyleID>('boldPop')
  const [useMedia, setUseMedia] = useState(true)
  const [topic, setTopic] = useState('')
  const [seconds, setSeconds] = useState(45)
  const [tone, setTone] = useState<Tone>('promotional')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (ai) setEngine(ai.routing.voice ?? null) }, [ai !== null])
  const writer = ai ? textModel(ai) : null
  const media = useEditor((s) => s.project.media)
  const visuals = useMemo(() => media.filter((m) => m.kind !== 'audio'), [media])
  const bangla = hasBangla(script) || (!script.trim() && lang === 'bn')

  const write = async () => {
    if (!writer) return
    setBusy(t('common.working')); setError(null)
    try {
      const platform = aspect === 'portrait9x16' ? 'short vertical (Reels/Shorts/TikTok)' : 'YouTube'
      setScript(await aiWriter.script(writer, topic, lang === 'bn' || hasBangla(topic), seconds, platform, tone))
    } catch (e) { setError(e instanceof WritingBudgetError ? t('ai.tokenBudgetExceeded') : String((e as Error).message ?? e)) } finally { setBusy(null) }
  }

  const create = async () => {
    if (!ai || !voice || !script.trim()) return
    setError(null); setBusy(t('common.working'))
    try {
      const project = await buildScriptVideo({
        script, aspect, captionStyle: style, visuals: useMedia ? visuals : [],
        speak: (text) => synthesize(ai, engine, text, voice, 1, delivery),
        onProgress: (d, n) => setBusy(`${t('common.working')} ${d}/${n}`)
      })
      setBusy(t('common.working'))
      if (await openDraft(project)) onClose()
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(null) }
  }

  return (
    <Modal title={t('tool.script')} onClose={onClose} wide>
      {writer && (
        <fieldset className="group">
          <legend>{t('ai.writeScript')} · {writer.name}</legend>
          {writer.tokenSaver && <p className="hint">{t('ai.tokenSaver')}</p>}
          <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t('ai.topic')} />
          <div className="pair">
            <label>{seconds}s <input type="range" min={15} max={300} step={15} value={seconds} onChange={(e) => setSeconds(+e.target.value)} /></label>
            <select value={tone} onChange={(e) => setTone(e.target.value as Tone)}>{TONES.map((x) => <option key={x} value={x}>{t(`tone.${x}`)}</option>)}</select>
            <button disabled={!topic.trim() || !!busy} onClick={write}>{t('ai.write')}</button>
          </div>
        </fieldset>
      )}
      {!writer && <p className="hint">{t('desk.aiWriterHint')}</p>}
      <textarea rows={9} value={script} onChange={(e) => setScript(e.target.value)} placeholder={t('script.placeholder')} data-testid="script-text" />
      {ai && <VoicePicker ai={ai} engine={engine} setEngine={setEngine} voice={voice} setVoice={setVoice} preferBangla={bangla} />}
      {!engine && voice && localVoice(voice.id) && <><NarrationDelivery value={delivery} onChange={setDelivery} /><p className="hint">{t('narration.downloadHint')}</p></>}
      <label className="row"><span>{t('common.aspect')}</span>
        <select value={aspect} onChange={(e) => setAspect(e.target.value as AspectPreset)}>
          {(Object.keys(ASPECTS) as AspectPreset[]).map((a) => <option key={a} value={a}>{ASPECTS[a].label}</option>)}
        </select>
      </label>
      <label className="row"><span>{t('common.style')}</span>
        <select value={style} onChange={(e) => setStyle(e.target.value as CaptionStyleID)}>
          {CAPTION_STYLE_LIST.map((s) => <option key={s.id} value={s.id}>{t(s.titleKey)}</option>)}
        </select>
      </label>
      <label className="row"><span>{t('script.useMedia')} ({visuals.length})</span><input type="checkbox" checked={useMedia} onChange={(e) => setUseMedia(e.target.checked)} /></label>
      {busy && <div><div className="hint">{busy}</div><progress /></div>}
      {error && <p className="error">{error}</p>}
      <p className="hint">{t('desk.replacesProject')}</p>
      <div className="buttons">
        <button onClick={onClose}>{t('common.cancel')}</button>
        <button className="primary" disabled={!!busy || !voice || !script.trim()} onClick={create} data-testid="script-create">{t('common.create')}</button>
      </div>
    </Modal>
  )
}
