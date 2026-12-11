import { useEffect, useMemo, useRef, useState } from 'react'
import type { VoiceOption } from '@engine/ai'
import { mediaURL } from '@engine/media'
import { localVoice, LOCAL_VOICES, previewLocal, releaseNarrator, speakLocal } from '@engine/narrator'
import type { DeliveryStyle } from '@engine/narrationPlan'
import { buildExplainer, EXPLAINER_ASPECTS, EXPLAINER_MAX_INPUT, EXPLAINER_MAX_SCENES, EXPLAINER_SAMPLE, explainerLanguage, planExplainer, type ExplainerAspect, type ExplainerScene } from '@engine/explainer'
import { EXPLAINER_ART } from '@engine/explainerArt'
import { ASPECTS } from '@engine/model'
import { buildAndOpenDraft } from '../actions'
import { useEditor } from '../store'
import { ExplainerPreview } from './ExplainerPreview'
import { NarrationDelivery } from './NarrationDelivery'
import { Icon } from './Icons'
import './explainer.css'

type SceneOverride = Partial<Pick<ExplainerScene, 'art' | 'imagePath'>>
const imageFile = /\.(png|apng|jpe?g|webp|gif)$/i
const audioFile = /\.(wav|mp3|m4a|aac|ogg|flac)$/i
const filename = (path: string) => path.split(/[\\/]/).at(-1)

let draft = {
  title: '', script: '', aspect: 'portrait9x16' as ExplainerAspect,
  narrationPath: '', voiceId: 'auto', delivery: 'story' as DeliveryStyle, overrides: {} as Record<number, SceneOverride>
}

export function ExplainerPage() {
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const [title, setTitle] = useState(draft.title)
  const [script, setScript] = useState(draft.script)
  const [aspect, setAspect] = useState(draft.aspect)
  const [narrationPath, setNarrationPath] = useState(draft.narrationPath)
  const [voiceId, setVoiceId] = useState(draft.voiceId)
  const [delivery, setDelivery] = useState(draft.delivery)
  const [preview, setPreview] = useState('')
  const [previewBusy, setPreviewBusy] = useState(false)
  const previewOperation = useRef<AbortController | null>(null)
  const [overrides, setOverrides] = useState(draft.overrides)
  const [voices, setVoices] = useState<VoiceOption[] | null>(null)
  const [active, setActive] = useState(0)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const operation = useRef<AbortController | null>(null)
  useEffect(() => { draft = { title, script, aspect, narrationPath, voiceId, delivery, overrides } }, [title, script, aspect, narrationPath, voiceId, delivery, overrides])
  useEffect(() => {
    let live = true
    window.api.systemVoices().then((list) => { if (live) setVoices(list) }).catch(() => { if (live) setVoices([]) })
    return () => { live = false; operation.current?.abort(); previewOperation.current?.abort() }
  }, [])

  const written = script.trim() || title.trim()
  const language = written ? explainerLanguage(written) : lang
  const opening = script.trim().split(/[.!?।\n]/, 1)[0].trim().split(/\s+/)
  const derivedTitle = opening.slice(0, 8).join(' ') + (opening.length > 8 ? '…' : '')
  const titleText = title.trim() || derivedTitle || t('explainer.untitled')
  const planned = useMemo(() => planExplainer(script, title), [script, title])
  const sample = EXPLAINER_SAMPLE[lang]
  const scenes = useMemo(() => planned.map((scene, i) => ({ ...scene, ...overrides[i], art: overrides[i]?.art ?? scene.art })), [planned, overrides])
  const index = Math.max(0, Math.min(active, scenes.length - 1))
  const current = scenes[index]
  const matching = [...LOCAL_VOICES, ...(voices ?? [])].filter((v) => v.languageCode.toLowerCase().startsWith(language))
  const voice = voiceId === 'none' ? undefined : matching.find((v) => v.id === voiceId) ?? matching[0]
  const profile = voice && localVoice(voice.id)
  useEffect(() => { setPreview('') }, [language, voice?.id, delivery, narrationPath, script])
  useEffect(() => () => { if (preview.startsWith('blob:')) URL.revokeObjectURL(preview) }, [preview])
  const working = progress !== null
  const tooMany = scenes.length > EXPLAINER_MAX_SCENES

  const changeScript = (text: string) => {
    // Keep assigned shots whose narration is still at the same position.
    const next = planExplainer(text, title)
    setOverrides((items) => Object.fromEntries(Object.entries(items)
      .filter(([i]) => planned[Number(i)]?.narration === next[Number(i)]?.narration)))
    if (!next[index]) setActive(0)
    setScript(text)
    setError('')
  }

  const updateScene = (patch: SceneOverride) => setOverrides((items) => ({ ...items, [index]: { ...items[index], ...patch } }))
  const pickFile = async (accept: RegExp, message: string) => {
    setError('')
    try {
      const paths = await window.api.openMedia()
      const valid = paths.filter((path) => accept.test(path))
      if (paths.length && !valid.length) setError(t(message))
      return valid
    } catch { setError(t(message)); return [] }
  }
  const chooseNarration = async () => {
    const [path] = await pickFile(audioFile, 'explainer.audioError')
    if (path) setNarrationPath(path)
  }
  const chooseImages = async (batch: boolean) => {
    const paths = await pickFile(imageFile, 'explainer.imageError')
    if (!paths.length) return
    if (!batch) { updateScene({ imagePath: paths[0] }); return }
    setOverrides((items) => ({
      ...items, ...Object.fromEntries(paths.slice(0, scenes.length).map((imagePath, i) => [i, { ...items[i], imagePath }]))
    }))
  }
  const listen = async () => {
    if (!current || !voice || previewOperation.current) return
    const ctrl = new AbortController()
    previewOperation.current = ctrl
    setPreviewBusy(true)
    setPreview('')
    setError('')
    try {
      const text = current.narration
      if (profile) {
        const audio = await previewLocal(text, profile.language, profile.speaker, delivery, ctrl.signal)
        setPreview(URL.createObjectURL(audio))
      } else {
        const result = await window.api.systemSpeak(text, voice.id, 1)
        if (!ctrl.signal.aborted) setPreview(mediaURL(result.path))
      }
    } catch (error) {
      if (!ctrl.signal.aborted) setError(error instanceof Error ? error.message : t('explainer.buildError'))
    } finally {
      previewOperation.current = null
      setPreviewBusy(false)
    }
  }

  const create = async () => {
    if (!scenes.length || tooMany || operation.current) return
    const ctrl = new AbortController()
    operation.current = ctrl
    useEditor.setState({ studioBusy: true })
    setError('')
    setProgress(0)
    try {
      const opened = await buildAndOpenDraft(async () => {
        try {
          return await buildExplainer({
            title: titleText, scenes, aspect, narrationPath: narrationPath || undefined,
            speak: narrationPath || !voice ? undefined : (text) => profile
              ? speakLocal(text, profile.language, profile.speaker, delivery, 1, ctrl.signal)
              : window.api.systemSpeak(text, voice.id, 1).then((take) => take.path),
            signal: ctrl.signal, onProgress: setProgress
          })
        } catch (e) {
          if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : t('explainer.buildError'))
          return null
        }
      })
      if (profile && !narrationPath) releaseNarrator()
      if (opened) useEditor.getState().setPage('editor')
    } finally {
      operation.current = null
      useEditor.setState({ studioBusy: false })
      setProgress(null)
    }
  }

  return (
    <div className="page explainer" data-testid="explainer">
      <header className="explainer-head">
        <h1>{t('explainer.title')}</h1>
        <p>{t('explainer.intro')}</p>
      </header>
      <div className="explainer-layout">
        <section className="explainer-card explainer-form" aria-label={t('explainer.inputs')}>
          <fieldset disabled={working || previewBusy}>
            <label>{t('explainer.headline')}
              <input type="text" maxLength={76} value={title} onChange={(event) => setTitle(event.target.value)}
                placeholder={t('explainer.optionalHeadline')} data-testid="explainer-title" />
            </label>
            <div className="explainer-script-bar">
              <label htmlFor="explainer-script">{t('explainer.script')}</label>
              <div className="pair">
                <label className="explainer-file">
                  <span>{t('explainer.importText')}</span>
                  <input type="file" accept=".txt,text/plain" aria-label={t('explainer.importText')} data-testid="explainer-import-script"
                    onChange={async (event) => {
                      const input = event.currentTarget
                      const file = input.files?.[0]
                      if (!file) return
                      input.value = ''
                      if (file.size > EXPLAINER_MAX_INPUT * 4) { setError(t('explainer.textTooLong')); return }
                      try {
                        const text = await file.text()
                        if (text.length > EXPLAINER_MAX_INPUT) setError(t('explainer.textTooLong'))
                        else changeScript(text.replace(/^\uFEFF/, ''))
                      } catch { setError(t('explainer.textError')) }
                    }} />
                </label>
                <button type="button" onClick={() => {
                  setTitle(sample.title); setScript(sample.script); setActive(0); setOverrides({}); setError('')
                }} data-testid="explainer-sample">{t('explainer.sample')}</button>
              </div>
            </div>
            <textarea id="explainer-script" data-testid="explainer-script" rows={7} value={script} maxLength={EXPLAINER_MAX_INPUT}
              onChange={(event) => changeScript(event.target.value)} placeholder={t('explainer.placeholder')} />
            <p className="hint">{t('explainer.splitHint')}</p>

            <div className="explainer-options">
              <label>{t('common.aspect')}
                <select value={aspect} onChange={(event) => setAspect(event.target.value as ExplainerAspect)} data-testid="explainer-aspect">
                  {EXPLAINER_ASPECTS.map((option) => <option value={option} key={option}>{ASPECTS[option].label}</option>)}
                </select>
              </label>
              <label>{t('explainer.narration')}
                <select value={narrationPath ? 'file' : voiceId === 'none' ? 'none' : matching.some((v) => v.id === voiceId) ? voiceId : 'auto'} data-testid="explainer-voice"
                  onChange={(event) => { setNarrationPath(''); setVoiceId(event.target.value) }}>
                  {narrationPath && <option value="file">{filename(narrationPath)}</option>}
                  <option value="auto">{t('narration.auto')} · {t(`narration.voice.${matching[0].id}`)}</option>
                  <option value="none">{t('explainer.noNarration')}</option>
                  {matching.map((v) => <option key={v.id} value={v.id}>{localVoice(v.id) ? t(`narration.voice.${v.id}`) : v.name}</option>)}
                </select>
              </label>
            </div>
            {profile && !narrationPath && <><NarrationDelivery value={delivery} onChange={setDelivery} />
              <p className="hint">{t('narration.downloadHint')}</p></>}
            <div className="pair explainer-voice-file">
              {voice && !narrationPath && <button type="button" disabled={!current} onClick={() => void listen()} data-testid="narration-preview">
                {t(previewBusy ? 'narration.preparing' : 'narration.preview')}
              </button>}
              <button type="button" onClick={() => void chooseNarration()} data-testid="explainer-narration-file">{t(narrationPath ? 'explainer.replaceVoice' : 'explainer.addVoice')}</button>
              {narrationPath && <button type="button" className="link" onClick={() => setNarrationPath('')}>{t('desk.remove')}</button>}
            </div>
            {narrationPath && <p className="hint">{t('explainer.recordedVoiceHint')}</p>}
            {preview && <audio controls autoPlay src={preview} data-testid="narration-audio" aria-label={t('narration.preview')} />}
          </fieldset>

          {tooMany && <p className="error" role="alert">{t('explainer.tooMany').replace('%d', String(EXPLAINER_MAX_SCENES))}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="explainer-footer">
            {working ? <>
              <span role="status">{t('explainer.building').replace('%s', `${progress}/${scenes.length}`)}</span>
              <progress value={progress} max={scenes.length} aria-label={t('explainer.buildProgress')} />
              <button type="button" onClick={() => operation.current?.abort()}>{t('common.cancel')}</button>
            </> : <>
              <span className="hint">{t('explainer.local')}</span>
              <button type="button" className="primary" disabled={!scenes.length || tooMany || previewBusy}
                onClick={() => void create()} data-testid="explainer-create">{t('explainer.create')}</button>
            </>}
          </div>
        </section>

        <section className="explainer-card explainer-review" aria-label={t('explainer.preview')}>
          <div className="explainer-preview-top">
            <h2>{t('explainer.preview')}</h2>
            <span>{ASPECTS[aspect].label}</span>
          </div>
          <div className={`explainer-stage aspect-${aspect}`}>
            {current ? <ExplainerPreview key={index} scene={current} title={titleText} index={index} aspect={aspect} />
              : <div className="explainer-empty-preview" data-testid="explainer-empty-preview">
                <Icon name="canvas" size={28} />
                <p>{t('explainer.previewEmpty')}</p>
              </div>}
          </div>
          {current && <fieldset disabled={working} className="explainer-scene">
            <div className="explainer-step">
              <button type="button" disabled={index === 0} onClick={() => setActive(index - 1)} aria-label={t('ux.back')}><Icon name="back" size={16} /></button>
              <strong>{t('explainer.sceneOf').replace('%s', `${index + 1}/${scenes.length}`)}</strong>
              <button type="button" disabled={index === scenes.length - 1} onClick={() => setActive(index + 1)} aria-label={t('ux.next')} data-testid="explainer-next"><Icon name="next" size={16} /></button>
            </div>
            <p>{current.narration}</p>
            <label>{t('explainer.illustration')}
              <select value={overrides[index]?.art ?? ''} onChange={(event) => updateScene({ art: EXPLAINER_ART.find((art) => art === event.target.value) })}
                data-testid="explainer-art">
                <option value="">{t('explainer.autoArt')} · {t(`explainer.art.${planned[index].art}`)}</option>
                {EXPLAINER_ART.map((art) => <option value={art} key={art}>{t(`explainer.art.${art}`)}</option>)}
              </select>
            </label>
            <div className="pair">
              <button type="button" onClick={() => void chooseImages(false)} data-testid="explainer-shot-image">{t('explainer.useImage')}</button>
              {scenes.length > 1 && <button type="button" onClick={() => void chooseImages(true)}>{t('explainer.addImages')}</button>}
            </div>
            {current.imagePath && <div className="pair hint"><span>{filename(current.imagePath)}</span>
              <button className="link" type="button" onClick={() => updateScene({ imagePath: undefined })}>{t('desk.remove')}</button>
            </div>}
          </fieldset>}
        </section>
      </div>
    </div>
  )
}
