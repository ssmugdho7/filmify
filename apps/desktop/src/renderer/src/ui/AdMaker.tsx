// Ad Maker, a page of five steps: 1 product and photos (with background removal), 2 template with live thumbnails
// made from your own photos, 3 hook and storyboard, 4 voice, music and captions, 5 preview and export. "Open in
// Editor" works at every step: the ad is built from what is filled in so far and opened for editing.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AD_CATEGORIES, AD_TEMPLATES, adTemplate, aiStoryboard, buildAd, defaultBrandKit, ruleBasedStoryboard, sampleStoryboard, type AdBrief, type AdCategory, type AdStoryboard, type AdTemplate, type BrandKit } from '@engine/ads'
import { synthesize, textModel, TONES, type Tone, type VoiceEngine, type VoiceOption } from '@engine/ai'
import { loadImage, mediaURL, probeMedia } from '@engine/media'
import { ASPECTS, mediaName, pathToFileURL, uuid, type AspectPreset, type MediaItem, type Size } from '@engine/model'
import { FrameRenderer, type FrameSources } from '@engine/render'
import { getHooks } from '@engine/hooks'
import { removeBackground } from '@engine/bgremove'
import { CAPTION_STYLE_LIST } from '@engine/captions'
import { adSources, pictureSizes } from '../adSources'
import { useAI } from '../aiState'
import { useEditor } from '../store'
import { exportVideo, openDraft } from '../actions'
import { VoicePicker } from './VoicePicker'
import { PreviewPanel } from './PreviewPanel'
import { Icon } from './Icons'

type VoiceMode = 'generated' | 'mine' | 'none'
const hasBangla = (s: string) => /[ঀ-৿]/.test(s)
const STEPS = ['ux.ad.step1', 'ux.ad.step2', 'ux.ad.step3', 'ux.ad.step4', 'ux.ad.step5']
const PLATFORMS: { aspect: AspectPreset; key: string }[] = [
  { aspect: 'portrait9x16', key: 'ux.ad.reels' }, { aspect: 'square1x1', key: 'ux.ad.feed' },
  { aspect: 'portrait4x5', key: 'ux.ad.portrait' }, { aspect: 'landscape16x9', key: 'ux.ad.youtube' }
]

export function AdMaker() {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const ai = useAI((s) => s.state), loadAI = useAI((s) => s.load)
  useEffect(() => { void loadAI() }, [])
  const [brand, setBrand] = useState<BrandKit>(defaultBrandKit())
  useEffect(() => { window.api.brand().then(setBrand).catch(() => {}) }, [])
  const [step, setStep] = useState(0)

  const [brief, setBrief] = useState<Omit<AdBrief, 'imageCount'>>({
    product: '', context: '', script: '', price: '', oldPrice: '', cta: '', bangla: lang === 'bn', tone: 'promotional', seconds: 30
  })
  const set = (c: Partial<typeof brief>) => setBrief({ ...brief, ...c })
  const [photos, setPhotos] = useState<MediaItem[]>([])
  const [sizes, setSizes] = useState<Map<string, Size>>(new Map())
  useEffect(() => { void pictureSizes(photos).then(setSizes) }, [photos])

  const [aspect, setAspect] = useState<AspectPreset>('portrait9x16')
  const [category, setCategory] = useState<AdCategory>('sell')
  const [templateId, setTemplateId] = useState('product-ad')
  const tpl = adTemplate(templateId)

  const writer = ai ? textModel(ai) : null
  const [writerChoice, setWriterChoice] = useState<boolean | null>(null)
  const useAIWriter = writerChoice ?? !writer?.tokenSaver
  const automaticHookWriter = writer?.tokenSaver ? null : writer
  const [storyboard, setStoryboard] = useState<AdStoryboard | null>(null)
  const [hooks, setHooks] = useState<string[]>([])
  const [note, setNote] = useState<string | null>(null)

  const [voiceMode, setVoiceMode] = useState<VoiceMode>('generated')
  const [engine, setEngine] = useState<VoiceEngine>(null)
  const [voice, setVoice] = useState<VoiceOption | null>(null)
  useEffect(() => { if (ai) setEngine(ai.routing.voice ?? null) }, [ai !== null])
  const [recording, setRecording] = useState<string | null>(null)
  const [useMusic, setUseMusic] = useState(true)
  const [music, setMusic] = useState<string | null>(null)
  const [captions, setCaptions] = useState<boolean | null>(null)
  const [captionStyle, setCaptionStyle] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [built, setBuilt] = useState(false)

  const fullBrief = (): AdBrief => ({ ...brief, imageCount: photos.length })
  const hasBrief = !!(brief.product.trim() || brief.script.trim() || brief.context.trim())
  const bangla = brief.bangla || hasBangla(brief.product + brief.script)

  const write = async (): Promise<AdStoryboard> => {
    setNote(null)
    if (writer && useAIWriter && hasBrief) {
      setBusy(`${t('common.working')} ${writer.name}`)
      try { return await aiStoryboard(writer, fullBrief()) } catch (e) {
        setNote(`${t('desk.aiFallback')} (${String((e as Error).message ?? e)})`)
      } finally { setBusy(null) }
    }
    return hasBrief ? ruleBasedStoryboard(fullBrief()) : sampleStoryboard(tpl, bangla)
  }
  const scene = (i: number, change: Partial<AdStoryboard['scenes'][number]>) => {
    if (!storyboard) return
    const scenes = storyboard.scenes.slice(); scenes[i] = { ...scenes[i], ...change }
    setStoryboard({ ...storyboard, scenes })
  }

  // Step 3 starts with a storyboard written for the product and five hooks to choose from.
  useEffect(() => {
    if (step !== 2) return
    if (!storyboard) void write().then(setStoryboard)
    if (!hooks.length) void getHooks(automaticHookWriter, brief.product || brief.context || t(tpl.titleKey), bangla ? 'bn' : 'en').then((r) => setHooks(r.hooks))
  }, [step])

  const addPhotos = async () => {
    const files = (await window.api.openMedia()).filter((f) => /\.(png|jpe?g|webp|gif|heic|avif|bmp|mp4|mov|m4v|webm)$/i.test(f))
    if (!files.length) return
    const items = await useEditor.getState().importFiles(files)
    setPhotos([...photos, ...items.filter((m) => m.kind !== 'audio')].slice(0, 8))
  }
  const cutOut = async (m: MediaItem) => {
    setBusy(t('common.working'))
    try {
      const bmp = await loadImage(mediaURL(m))
      const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d')!
      g.drawImage(bmp, 0, 0); bmp.close()
      const img = g.getImageData(0, 0, cv.width, cv.height)
      if (!removeBackground(img.data, cv.width, cv.height).ok) { setNote(t('ux.bgBusy')); return }
      g.putImageData(img, 0, 0)
      const path = await window.api.generatedPath('png')
      await window.api.writeBytes(path, new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer()))
      const item: MediaItem = { id: uuid(), url: pathToFileURL(path), kind: 'image', duration: 5, derivedFrom: m.id }
      setPhotos(photos.map((x) => (x.id === m.id ? item : x)))
      setNote(t('ux.bgDone'))
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(null) }
  }

  const pickOne = async (): Promise<string | null> => (await window.api.openMedia())[0] ?? null
  const fileItem = async (path: string): Promise<MediaItem> => {
    const d = (await probeMedia(path))?.duration
    if (!d) throw new Error(t('desk.unreadableAudio'))
    return { id: uuid(), url: pathToFileURL(path), kind: 'audio', duration: d }
  }
  const captionsOn = captions ?? (tpl.captions || voiceMode !== 'none')

  /** Builds the ad into the open project. */
  const make = async (): Promise<boolean> => {
    setError(null)
    try {
      const sb = storyboard ?? await write()
      setStoryboard(sb)
      setBusy(t('common.working'))
      const info = await window.api.info()
      const template = captionStyle ? { ...tpl, captionStyle: captionStyle as AdTemplate['captionStyle'] } : tpl
      const project = await buildAd({
        storyboard: sb, template, brand, aspect, images: photos, sizes,
        speak: voiceMode === 'generated' && ai && voice ? (text) => synthesize(ai, engine, text, voice) : null,
        recordedVoice: voiceMode === 'mine' && recording ? await fileItem(recording) : null,
        music: useMusic && music ? await fileItem(music) : null, useMusic, captions: captionsOn,
        ...adSources(info.sharedPath),
        onProgress: (f) => setBusy(`${t('common.working')} ${Math.round(f * 100)}%`)
      })
      if (!await openDraft(project)) return false
      setBuilt(true)
      return true
    } catch (e) { setError(String((e as Error).message ?? e)); return false } finally { setBusy(null) }
  }
  const openInEditor = async () => { if (built || await make()) { useEditor.getState().setGuide('ad'); useEditor.getState().setPage('editor') } }
  const next = async () => {
    if (step === 3) { if (await make()) setStep(4) } else setStep(step + 1)
  }
  const voiceReady = !(voiceMode === 'generated' && !voice) && !(voiceMode === 'mine' && !recording)

  return (
    <div className="page ad-maker" data-testid="ad-maker">
      <header className="page-head">
        <h1><Icon name="megaphone" size={26} /> {t('ux.nav.ad')}</h1>
        <ol className="stepper" aria-label={t('ux.steps')}>
          {STEPS.map((k, i) => (
            <li key={k} className={i === step ? 'on' : i < step ? 'done' : ''}>
              <button onClick={() => (i < 4 || built ? setStep(i) : undefined)} disabled={i === 4 && !built} aria-current={i === step ? 'step' : undefined} data-testid={`ad-step-${i + 1}`}>
                <span className="n">{i < step ? '✓' : i + 1}</span> {t(k)}
              </button>
            </li>
          ))}
        </ol>
        <button onClick={() => void openInEditor()} disabled={!!busy} data-testid="ad-open-editor">{t('ux.openInEditor')}</button>
      </header>

      <div className="ad-body">
        {step === 0 && (
          <div className="ad-step two-col">
            <fieldset className="group">
              <legend>{t('ad.product')}</legend>
              <input type="text" value={brief.product} onChange={(e) => set({ product: e.target.value })} placeholder={t('ux.ad.productPh')} data-testid="ad-product" autoFocus />
              <textarea rows={3} value={brief.context} onChange={(e) => set({ context: e.target.value })} placeholder={t('ad.details')} data-testid="ad-details" />
              <div className="pair">
                <input type="text" value={brief.price} onChange={(e) => set({ price: e.target.value })} placeholder={t('ad.price')} data-testid="ad-price" />
                <input type="text" value={brief.oldPrice} onChange={(e) => set({ oldPrice: e.target.value })} placeholder={t('ad.oldPrice')} />
                <input type="text" value={brief.cta} onChange={(e) => set({ cta: e.target.value })} placeholder={t('brand.cta')} />
              </div>
              <div className="pair">
                <select value={brief.bangla ? 'bn' : 'en'} onChange={(e) => set({ bangla: e.target.value === 'bn' })} aria-label={t('common.language')}>
                  <option value="en">English</option><option value="bn">বাংলা</option>
                </select>
                <select value={brief.tone} onChange={(e) => set({ tone: e.target.value as Tone })} aria-label={t('ux.ad.tone')}>{TONES.map((x) => <option key={x} value={x}>{t(`tone.${x}`)}</option>)}</select>
              </div>
              <details><summary>{t('ux.ad.haveScript')}</summary>
                <textarea rows={4} value={brief.script} onChange={(e) => set({ script: e.target.value })} placeholder={t('ad.script')} data-testid="ad-script" />
              </details>
            </fieldset>
            <fieldset className="group">
              <legend>{t('desk.pictures')} ({photos.length})</legend>
              <div className="photo-grid">
                {photos.map((m) => (
                  <figure key={m.id} title={mediaName(m)}>
                    {m.kind === 'image' ? <img src={mediaURL(m)} alt="" /> : <video src={`${mediaURL(m)}#t=0.5`} muted preload="metadata" />}
                    <figcaption>
                      {m.kind === 'image' && <button className="mini" onClick={() => void cutOut(m)} disabled={!!busy} title={t('ux.removeBg')} data-testid="ad-cutout">✂ {t('ux.ad.cutout')}</button>}
                      <button className="mini" onClick={() => setPhotos(photos.filter((x) => x.id !== m.id))} aria-label={t('desk.remove')}>×</button>
                    </figcaption>
                  </figure>
                ))}
                <button className="add-photo" onClick={() => void addPhotos()} data-testid="ad-add-photos"><Icon name="plus" size={28} />{t('ad.addImages')}</button>
              </div>
              <p className="hint">{t('ux.ad.photoHint')}</p>
              {!!useEditor.getState().project.media.filter((m) => m.kind === 'image' && !photos.some((p) => p.id === m.id)).length && (
                <button className="link" onClick={() => setPhotos([...photos, ...useEditor.getState().project.media.filter((m) => m.kind === 'image' && !photos.some((p) => p.id === m.id))].slice(0, 8))}>{t('ux.ad.useProjectPhotos')}</button>
              )}
            </fieldset>
          </div>
        )}

        {step === 1 && (
          <div className="ad-step">
            <div className="chips" role="radiogroup" aria-label={t('ux.ad.platform')}>
              {PLATFORMS.map((p) => (
                <button key={p.aspect} role="radio" aria-checked={aspect === p.aspect} className={aspect === p.aspect ? 'on' : ''} onClick={() => setAspect(p.aspect)} data-testid={`ad-aspect-${p.aspect}`}>
                  {ASPECTS[p.aspect].label} · {t(p.key)}
                </button>
              ))}
              <label className="inline">{t('ad.length')} {brief.seconds}s <input type="range" min={15} max={60} step={5} value={brief.seconds} onChange={(e) => set({ seconds: +e.target.value })} /></label>
            </div>
            <div className="tabs" role="tablist">
              {AD_CATEGORIES.map((c) => <button key={c} role="tab" aria-selected={c === category} className={c === category ? 'on' : ''} onClick={() => setCategory(c)}>{t(`tplcat.${c}`)}</button>)}
            </div>
            <div className="tpl-thumbs">
              {AD_TEMPLATES.filter((x) => x.category === category).map((x) => (
                <button key={x.id} className={x.id === templateId ? 'on' : ''} onClick={() => { setTemplateId(x.id); setStoryboard(null) }} data-testid={`adtpl-${x.id}`}>
                  <TemplateThumb tpl={x} aspect={aspect} photos={photos} sizes={sizes} brand={brand} brief={hasBrief ? fullBrief() : null} bangla={bangla} />
                  <span>{t(x.titleKey)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="ad-step two-col">
            <fieldset className="group">
              <legend>{t('ux.ad.hooks')}</legend>
              <p className="hint">{t('ux.ad.hooksHint')}</p>
              <ul className="hook-list" data-testid="ad-hooks">
                {hooks.map((h) => (
                  <li key={h}><button className={storyboard?.scenes[0]?.headline === h ? 'on' : ''} onClick={() => storyboard && scene(0, { headline: h })} data-testid="ad-hook">{h}</button></li>
                ))}
                {!hooks.length && <li><progress /></li>}
              </ul>
              {writer && <button className="link" onClick={() => void getHooks(writer, brief.product || brief.context || t(tpl.titleKey), bangla ? 'bn' : 'en').then((r) => setHooks(r.hooks))}>
                {writer?.tokenSaver ? t('ux.ad.aiHooks') : t('ux.ad.moreHooks')}
              </button>}
            </fieldset>
            <fieldset className="group">
              <legend>{t('desk.storyboard')}</legend>
              {writer ? <label className="inline"><input type="checkbox" checked={useAIWriter} onChange={(e) => setWriterChoice(e.target.checked)} /> {t('ad.useAI')} · {writer.tokenSaver ? t('ai.tokenSaver') : writer.name}</label>
                : <p className="hint">{t('ad.noAIHint')}</p>}
              <div className="pair">
                <button disabled={!!busy} onClick={async () => setStoryboard(await write())} data-testid="ad-write">{t('ux.ad.rewrite')}</button>
                <button disabled={!!busy} onClick={() => { setNote(null); setStoryboard(sampleStoryboard(tpl, bangla)) }}>{t('ad.useSample')}</button>
              </div>
              {note && <p className="hint">{note}</p>}
              {storyboard ? (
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
              ) : <progress />}
            </fieldset>
          </div>
        )}

        {step === 3 && (
          <div className="ad-step two-col">
            <fieldset className="group">
              <legend>{t('common.voice')}</legend>
              <div className="chips">
                {(['generated', 'mine', 'none'] as VoiceMode[]).map((m) => (
                  <button key={m} className={voiceMode === m ? 'on' : ''} onClick={() => setVoiceMode(m)} data-testid={`ad-voice-${m}`}>{t(m === 'generated' ? 'ad.voiceGenerated' : m === 'mine' ? 'ad.voiceMine' : 'ai.none')}</button>
                ))}
              </div>
              {voiceMode === 'generated' && ai && <VoicePicker ai={ai} engine={engine} setEngine={setEngine} voice={voice} setVoice={setVoice} preferBangla={bangla} />}
              {voiceMode === 'mine' && <div className="pair"><button onClick={async () => setRecording(await pickOne())}>{t('ad.pickRecording')}</button><span className="hint">{recording?.split(/[\\/]/).pop()}</span></div>}
            </fieldset>
            <fieldset className="group">
              <legend>{t('ux.ad.musicCaptions')}</legend>
              <label className="inline"><input type="checkbox" checked={useMusic} onChange={(e) => setUseMusic(e.target.checked)} /> {music ? music.split(/[\\/]/).pop() : t('ad.musicAuto')}</label>
              {useMusic && <button className="link" onClick={async () => setMusic(await pickOne())}>{t('ad.pickMusic')}</button>}
              <label className="inline"><input type="checkbox" checked={captionsOn} onChange={(e) => setCaptions(e.target.checked)} data-testid="ad-captions" /> {t('desk.captions')}</label>
              {captionsOn && (
                <div className="chips wrap">
                  {CAPTION_STYLE_LIST.map((s) => <button key={s.id} className={(captionStyle ?? tpl.captionStyle) === s.id ? 'on' : ''} onClick={() => setCaptionStyle(s.id)}>{t(`caption.style.${s.id}`)}</button>)}
                </div>
              )}
              <button className="link" onClick={() => useEditor.getState().setPage('brand')}>{t('brand.title')}…</button>
            </fieldset>
          </div>
        )}

        {step === 4 && (
          <div className="ad-step preview-step">
            <PreviewPanel />
            <div className="buttons">
              <button onClick={() => setStep(2)}>{t('ux.ad.changeWords')}</button>
              <button onClick={() => void openInEditor()} data-testid="ad-edit">{t('ux.openInEditor')}</button>
              <button className="primary big" onClick={() => exportVideo()} data-testid="ad-export">{t('tool.export')}</button>
            </div>
          </div>
        )}

        {busy && <div className="busy"><div className="hint">{busy}</div><progress /></div>}
        {error && <p className="error">{error}</p>}
      </div>

      {step < 4 && (
        <footer className="page-foot">
          {step > 0 && <button onClick={() => setStep(step - 1)}>← {t('ux.back')}</button>}
          <span className="spacer" />
          {step === 3 && <span className="hint">{t('desk.replacesProject')}</span>}
          <button className="primary big" disabled={!!busy || (step === 3 && !voiceReady)} onClick={() => void next()} data-testid="ad-next">
            {step === 3 ? t('ad.make') : `${t('ux.next')} →`}
          </button>
        </footer>
      )}
    </div>
  )
}

/** A frame of the template built from the user's own photos and words (animates while hovered). */
function TemplateThumb({ tpl, aspect, photos, sizes, brand, brief, bangla }: { tpl: AdTemplate; aspect: AspectPreset; photos: MediaItem[]; sizes: Map<string, Size>; brand: BrandKit; brief: AdBrief | null; bangla: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const key = useMemo(() => JSON.stringify([tpl.id, aspect, photos.map((p) => p.id), brief?.product, brief?.price, bangla, brand.colors]), [tpl.id, aspect, photos, brief, bangla, brand])
  useEffect(() => {
    let cancelled = false, raf = 0, hover = false, t0 = 0
    const bitmaps = new Map<string, ImageBitmap>()
    const canvas = ref.current!
    const el = canvas.parentElement!
    let r: FrameRenderer | null = null
    let off: OffscreenCanvas | undefined
    const sources: FrameSources = { videoFrame: () => undefined, image: (m) => bitmaps.get(m.id) }
    const draw = () => {
      if (!r) return
      const g = canvas.getContext('2d')!
      // Full size (the renderer resets transforms, and a smaller project would shrink the canvas but not the text).
      off ??= new OffscreenCanvas(r.width, r.height)
      r.render(off.getContext('2d')!, hover ? 0.3 + ((performance.now() - t0) / 1000) % 4 : 1.4, sources)
      g.clearRect(0, 0, canvas.width, canvas.height)
      g.drawImage(off, 0, 0, canvas.width, canvas.height)
      if (hover) raf = requestAnimationFrame(draw)
    }
    ;(async () => {
      const sb = brief ? ruleBasedStoryboard(brief) : sampleStoryboard(tpl, bangla)
      const p = await buildAd({ storyboard: sb, template: tpl, brand, aspect, images: photos.filter((m) => m.kind === 'image'), sizes, speak: null, useMusic: false, captions: false, musicBed: () => null, sfx: () => null, durationOf: async () => undefined })
      await Promise.all(photos.filter((m) => m.kind === 'image').map(async (m) => { try { bitmaps.set(m.id, await loadImage(mediaURL(m))) } catch { /* skip */ } }))
      if (cancelled) return
      const { width, height } = ASPECTS[aspect]
      const scale = Math.min(200 / width, 200 / height)
      canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale)
      r = new FrameRenderer(p)
      draw()
    })().catch(() => undefined)
    const on = () => { hover = true; t0 = performance.now(); cancelAnimationFrame(raf); draw() }
    const leave = () => { hover = false; cancelAnimationFrame(raf); draw() }
    el.addEventListener('pointerenter', on); el.addEventListener('pointerleave', leave)
    return () => { cancelled = true; cancelAnimationFrame(raf); el.removeEventListener('pointerenter', on); el.removeEventListener('pointerleave', leave); for (const b of bitmaps.values()) b.close() }
  }, [key])
  return <canvas ref={ref} width={112} height={200} aria-hidden="true" />
}
