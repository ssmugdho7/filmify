// Make an ad: pick a template, describe the product (or paste a script), pick photos, let AI (or the built-in writer)
// write the storyboard, tweak the lines, choose a voice and press Make. The result is an ordinary, editable project.
import { useEffect, useMemo, useState } from 'react'
import { AD_CATEGORIES, AD_TEMPLATES, adTemplate, aiStoryboard, buildAd, defaultBrandKit, ruleBasedStoryboard, sampleStoryboard, type AdBrief, type AdCategory, type AdStoryboard, type BrandKit } from '@engine/ads'
import { synthesize, textModel, TONES, type Tone, type VoiceEngine, type VoiceOption } from '@engine/ai'
import { probeMedia } from '@engine/media'
import { ASPECTS, mediaName, pathToFileURL, uuid, type AspectPreset, type MediaItem } from '@engine/model'
import { adSources, pictureSizes } from '../adSources'
import { useAI } from '../aiState'
import { useEditor } from '../store'
import { importMedia } from '../actions'
import { Modal } from './AIDialogs'
import { VoicePicker } from './VoicePicker'

type VoiceMode = 'generated' | 'mine' | 'none'
const hasBangla = (s: string) => /[ঀ-৿]/.test(s)

export function AdDialog({ onClose, onBrand }: { onClose: () => void; onBrand: () => void }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const ai = useAI((s) => s.state), loadAI = useAI((s) => s.load)
  useEffect(() => { void loadAI() }, [])
  const [brand, setBrand] = useState<BrandKit>(defaultBrandKit())
  useEffect(() => { window.api.brand().then(setBrand).catch(() => {}) }, [])

  const [category, setCategory] = useState<AdCategory>('sell')
  const [templateId, setTemplateId] = useState('product-ad')
  const tpl = adTemplate(templateId)
  const [brief, setBrief] = useState<Omit<AdBrief, 'imageCount'>>({
    product: '', context: '', script: '', price: '', oldPrice: '', cta: '', bangla: lang === 'bn', tone: 'promotional', seconds: 30
  })
  const set = (c: Partial<typeof brief>) => setBrief({ ...brief, ...c })
  const [aspect, setAspect] = useState<AspectPreset>('portrait9x16')

  const media = useEditor((s) => s.project.media)
  const pictures = useMemo(() => media.filter((m) => m.kind === 'image'), [media])
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => { setPicked((p) => p.length ? p.filter((id) => pictures.some((m) => m.id === id)) : pictures.slice(0, 6).map((m) => m.id)) }, [pictures])
  const images = picked.map((id) => pictures.find((m) => m.id === id)).filter(Boolean) as MediaItem[]

  const writer = ai ? textModel(ai) : null
  const [useAIWriter, setUseAIWriter] = useState(true)
  const [storyboard, setStoryboard] = useState<AdStoryboard | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const [voiceMode, setVoiceMode] = useState<VoiceMode>('generated')
  const [engine, setEngine] = useState<VoiceEngine>(null)
  const [voice, setVoice] = useState<VoiceOption | null>(null)
  useEffect(() => { if (ai) setEngine(ai.routing.voice ?? null) }, [ai !== null])
  const [recording, setRecording] = useState<string | null>(null)
  const [useMusic, setUseMusic] = useState(true)
  const [music, setMusic] = useState<string | null>(null)
  const [captions, setCaptions] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fullBrief = (): AdBrief => ({ ...brief, imageCount: images.length })
  const write = async (): Promise<AdStoryboard> => {
    setNote(null)
    if (writer && useAIWriter) {
      setBusy(`${t('common.working')} ${writer.name}`)
      try { return await aiStoryboard(writer, fullBrief()) } catch (e) {
        setNote(`${t('desk.aiFallback')} (${String((e as Error).message ?? e)})`)
      } finally { setBusy(null) }
    }
    return ruleBasedStoryboard(fullBrief())
  }
  const writeClicked = async () => { setError(null); setStoryboard(await write()) }
  const scene = (i: number, change: Partial<AdStoryboard['scenes'][number]>) => {
    if (!storyboard) return
    const scenes = storyboard.scenes.slice(); scenes[i] = { ...scenes[i], ...change }
    setStoryboard({ ...storyboard, scenes })
  }

  const pickOne = async (): Promise<string | null> => (await window.api.openMedia())[0] ?? null
  const fileItem = async (path: string): Promise<MediaItem> => {
    const d = (await probeMedia(path))?.duration
    if (!d) throw new Error(t('desk.unreadableAudio'))
    return { id: uuid(), url: pathToFileURL(path), kind: 'audio', duration: d }
  }

  const make = async () => {
    setError(null)
    try {
      const sb = storyboard ?? (brief.product.trim() || brief.script.trim() || brief.context.trim() ? await write() : sampleStoryboard(tpl, brief.bangla))
      setStoryboard(sb)
      setBusy(t('common.working'))
      const info = await window.api.info()
      const project = await buildAd({
        storyboard: sb, template: tpl, brand, aspect, images, sizes: await pictureSizes(images),
        speak: voiceMode === 'generated' && ai && voice ? (text) => synthesize(ai, engine, text, voice) : null,
        recordedVoice: voiceMode === 'mine' && recording ? await fileItem(recording) : null,
        music: useMusic && music ? await fileItem(music) : null, useMusic, captions: captionsOn,
        ...adSources(info.sharedPath),
        onProgress: (f) => setBusy(`${t('common.working')} ${Math.round(f * 100)}%`)
      })
      useEditor.getState().edit(() => project)
      onClose()
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(null) }
  }

  const captionsOn = captions ?? (tpl.captions || voiceMode !== 'none')
  const bangla = brief.bangla || hasBangla(brief.product + brief.script)
  return (
    <Modal title={t('ad.title')} onClose={onClose} wide>
      <div className="ad-dialog">
        <div className="tabs" role="tablist">
          {AD_CATEGORIES.map((c) => <button key={c} role="tab" className={c === category ? 'on' : ''} onClick={() => setCategory(c)}>{t(`tplcat.${c}`)}</button>)}
        </div>
        <div className="tpl-grid">
          {AD_TEMPLATES.filter((x) => x.category === category).map((x) => (
            <button key={x.id} className={x.id === templateId ? 'on' : ''} onClick={() => setTemplateId(x.id)} data-testid={`adtpl-${x.id}`}>{t(x.titleKey)}</button>
          ))}
        </div>

        <fieldset className="group">
          <legend>{t('ad.product')}</legend>
          <input type="text" value={brief.product} onChange={(e) => set({ product: e.target.value })} placeholder={t('ad.product')} data-testid="ad-product" />
          <textarea rows={3} value={brief.context} onChange={(e) => set({ context: e.target.value })} placeholder={t('ad.details')} data-testid="ad-details" />
          <div className="pair">
            <input type="text" value={brief.price} onChange={(e) => set({ price: e.target.value })} placeholder={t('ad.price')} />
            <input type="text" value={brief.oldPrice} onChange={(e) => set({ oldPrice: e.target.value })} placeholder={t('ad.oldPrice')} />
            <input type="text" value={brief.cta} onChange={(e) => set({ cta: e.target.value })} placeholder={t('brand.cta')} />
          </div>
          <textarea rows={3} value={brief.script} onChange={(e) => set({ script: e.target.value })} placeholder={t('ad.script')} data-testid="ad-script" />
          <div className="pair">
            <select value={brief.bangla ? 'bn' : 'en'} onChange={(e) => set({ bangla: e.target.value === 'bn' })} aria-label={t('common.language')}>
              <option value="en">English</option><option value="bn">বাংলা</option>
            </select>
            <select value={brief.tone} onChange={(e) => set({ tone: e.target.value as Tone })}>{TONES.map((x) => <option key={x} value={x}>{t(`tone.${x}`)}</option>)}</select>
            <label>{t('ad.length')} {brief.seconds}s <input type="range" min={15} max={60} step={5} value={brief.seconds} onChange={(e) => set({ seconds: +e.target.value })} /></label>
            <select value={aspect} onChange={(e) => setAspect(e.target.value as AspectPreset)} aria-label={t('common.aspect')}>
              {(Object.keys(ASPECTS) as AspectPreset[]).map((a) => <option key={a} value={a}>{ASPECTS[a].label}</option>)}
            </select>
          </div>
        </fieldset>

        <fieldset className="group">
          <legend>{t('desk.pictures')} ({images.length})</legend>
          <div className="ad-pictures">
            {pictures.length === 0 && <span className="hint">{t('ad.noImages')}</span>}
            {pictures.map((m) => (
              <label key={m.id} title={mediaName(m)}>
                <input type="checkbox" checked={picked.includes(m.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, m.id] : picked.filter((x) => x !== m.id))} />
                {mediaName(m)}
              </label>
            ))}
            <button className="link" onClick={() => importMedia()}>{t('ad.addImages')}</button>
          </div>
        </fieldset>

        <fieldset className="group">
          <legend>{t('desk.storyboard')}</legend>
          {writer ? <label className="inline"><input type="checkbox" checked={useAIWriter} onChange={(e) => setUseAIWriter(e.target.checked)} /> {t('ad.useAI')} · {writer.name}</label>
            : <p className="hint">{t('ad.noAIHint')}</p>}
          <div className="pair">
            <button disabled={!!busy || !(brief.product.trim() || brief.script.trim() || brief.context.trim())} onClick={writeClicked} data-testid="ad-write">{t('desk.writeStoryboard')}</button>
            <button disabled={!!busy} onClick={() => { setNote(null); setStoryboard(sampleStoryboard(tpl, brief.bangla)) }}>{t('ad.useSample')}</button>
          </div>
          {note && <p className="hint">{note}</p>}
          {storyboard && (
            <ol className="scenes" data-testid="ad-scenes">
              {storyboard.scenes.map((s, i) => (
                <li key={i}>
                  <span className="kind">{t(`scene.${s.kind}`)}</span>
                  <input type="text" value={s.headline} onChange={(e) => scene(i, { headline: e.target.value })} aria-label={t('desk.headline')} />
                  {s.price != null && <input type="text" className="short" value={s.price ?? ''} onChange={(e) => scene(i, { price: e.target.value })} aria-label={t('ad.price')} />}
                  <input type="text" className="voice" value={s.voice ?? ''} onChange={(e) => scene(i, { voice: e.target.value })} placeholder={t('desk.voiceLine')} />
                  <button className="link" onClick={() => setStoryboard({ ...storyboard, scenes: storyboard.scenes.filter((_, k) => k !== i) })} aria-label={t('desk.remove')}>×</button>
                </li>
              ))}
            </ol>
          )}
        </fieldset>

        <fieldset className="group">
          <legend>{t('common.voice')}</legend>
          <div className="pair">
            {(['generated', 'mine', 'none'] as VoiceMode[]).map((m) => (
              <label key={m} className="inline"><input type="radio" name="voicemode" checked={voiceMode === m} onChange={() => setVoiceMode(m)} /> {t(m === 'generated' ? 'ad.voiceGenerated' : m === 'mine' ? 'ad.voiceMine' : 'ai.none')}</label>
            ))}
          </div>
          {voiceMode === 'generated' && ai && <VoicePicker ai={ai} engine={engine} setEngine={setEngine} voice={voice} setVoice={setVoice} preferBangla={bangla} />}
          {voiceMode === 'mine' && <div className="pair"><button onClick={async () => setRecording(await pickOne())}>{t('ad.pickRecording')}</button><span className="hint">{recording?.split(/[\\/]/).pop()}</span></div>}
        </fieldset>

        <div className="pair">
          <label className="inline"><input type="checkbox" checked={useMusic} onChange={(e) => setUseMusic(e.target.checked)} /> {music ? music.split(/[\\/]/).pop() : t('ad.musicAuto')}</label>
          {useMusic && <button className="link" onClick={async () => setMusic(await pickOne())}>{t('ad.pickMusic')}</button>}
          <label className="inline"><input type="checkbox" checked={captionsOn} onChange={(e) => setCaptions(e.target.checked)} /> {t('desk.captions')}</label>
          <span className="spacer" />
          <button className="link" onClick={onBrand}>{t('brand.title')}…</button>
        </div>

        {busy && <div><div className="hint">{busy}</div><progress /></div>}
        {error && <p className="error">{error}</p>}
        <p className="hint">{t('desk.replacesProject')}</p>
        <div className="buttons">
          <button onClick={onClose}>{t('common.cancel')}</button>
          <button className="primary" disabled={!!busy || (voiceMode === 'generated' && !voice) || (voiceMode === 'mine' && !recording)} onClick={make} data-testid="ad-make">{t('ad.make')}</button>
        </div>
      </div>
    </Modal>
  )
}
