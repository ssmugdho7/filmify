import type { ReactNode } from 'react'
import type { CarouselLayer, Clip, LogoLayer, RGBA, ShapeLayer, TextLayer, Transform, VisualizerLayer } from '@engine/model'
import { SHAPES, TEXT_ANIMATIONS, clampStretch, clipEnd, contentKind, contentValue, uuid } from '@engine/model'
import { patchTransform, transformAt } from '@engine/timing'
import { FAMILIES } from '@engine/fonts'
import { clipLabel, findClip, useEditor } from '../store'
import { translateName } from '../i18n'
import { InkTools } from './InkTools'
import { CaptionProperties } from './CaptionProperties'

const FONT_CHOICES = FAMILIES.flatMap((family) => [family, `${family} Bold`])

const LOOKS: [string, string | undefined][] = [
  ['none', undefined], ['chrome', 'CIPhotoEffectChrome'], ['fade', 'CIPhotoEffectFade'], ['instant', 'CIPhotoEffectInstant'],
  ['mono', 'CIPhotoEffectMono'], ['noir', 'CIPhotoEffectNoir'], ['process', 'CIPhotoEffectProcess'], ['transfer', 'CIPhotoEffectTransfer'], ['sepia', 'CISepiaTone']
]

const toHex = (c: RGBA) => '#' + [c.r, c.g, c.b].map((v) => Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, '0')).join('')
const fromHex = (hex: string, a = 1): RGBA => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255, a })

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <label className="row"><span>{label}</span>{children}</label>
}

function Num({ value, onChange, step = 0.1, min, max }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number }) {
  const shown = Number(value.toFixed(3))
  return <input key={shown} type="number" defaultValue={shown} step={step} min={min} max={max}
    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
    onBlur={(event) => {
      const input = event.currentTarget
      const number = input.valueAsNumber
      const next = Number.isFinite(number) ? Math.max(min ?? -Infinity, Math.min(max ?? Infinity, number)) : shown
      input.value = String(next)
      if (next !== shown) onChange(next)
    }} />
}

function Slider({ value, onChange, min, max, step = 0.01 }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return (
    <span className="slider">
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
      <output>{Number(value.toFixed(2))}</output>
    </span>
  )
}

function Color({ value, onChange }: { value: RGBA; onChange: (c: RGBA) => void }) {
  return <input type="color" value={toHex(value)} onChange={(e) => onChange(fromHex(e.target.value, value.a))} />
}

export function Inspector() {
  const s = useEditor()
  const { t, lang } = s
  const found = findClip(s.project, s.selectedId)
  const cue = !found && s.project.captions.find((item) => item.id === s.selectedCaptionId)
  if (s.selectedClipIds.length > 1) return <aside className="panel inspector" data-testid="inspector">
    <p>{t('ux.clipsSelected').replace('%d', String(s.selectedClipIds.length))}</p>
    <p className="hint">{t('ux.editMultipleClips')}</p>
  </aside>
  if (cue) return <aside className="panel inspector" data-testid="inspector"><CaptionProperties key={cue.id} cue={cue} /></aside>
  if (!found) return <aside className="panel inspector" data-testid="inspector"><p className="hint">{t('desk.noSelection')}</p></aside>
  const clip = found.clip
  const kind = contentKind(clip.content)
  const update = (change: (c: Clip) => Clip) => s.updateClip(clip.id, change)
  const media = kind === 'media' ? s.project.media.find((m) => m.id === contentValue(clip.content, 'media')) : undefined
  const visual = found.track.kind === 'visual'
  const resizable = visual && media && media.kind !== 'audio'
  const localTime = s.playhead - clip.start
  const transform = transformAt(clip, localTime, false)
  const withinClip = localTime >= 0 && localTime < clip.duration
  const currentKey = clip.keyframes.find((key) => Math.abs(key.time - localTime) < 0.02)
  const overlaps = s.project.tracks.filter((track) => track.kind === 'visual').flatMap((track) =>
    track.clips.filter((item) => item.id !== clip.id && item.start < clipEnd(clip) && clip.start < clipEnd(item))
  )
  const order = (front: boolean) => {
    const layers = overlaps.map((item) => item.z ?? 0)
    const z = front ? Math.max(...layers) + 1 : Math.min(...layers) - 1
    update((c) => ({ ...c, z }))
  }
  const addKey = () => update((c) => ({
    ...c,
    keyframes: [...c.keyframes, { id: uuid(), time: localTime, transform, easing: 'easeInOut' }]
  }))
  const resize = (patch: Partial<Transform>) => update((c) => patchTransform(c, localTime, patch))
  const audible = media && media.kind !== 'image'

  const text = contentValue(clip.content, 'text')
  const setText = (patch: Partial<TextLayer>) => update((c) => ({ ...c, content: { text: { _0: { ...text!, ...patch } } } }))
  const shape = clip.annotation ? undefined : contentValue(clip.content, 'shape')
  const setShape = (patch: Partial<ShapeLayer>) => update((c) => ({ ...c, content: { shape: { _0: { ...shape!, ...patch } } } }))
  const logo = contentValue(clip.content, 'logo')
  const setLogo = (patch: Partial<LogoLayer>) => update((c) => ({ ...c, content: { logo: { _0: { ...logo!, ...patch } } } }))
  const viz = contentValue(clip.content, 'visualizer')
  const setViz = (patch: Partial<VisualizerLayer>) => update((c) => ({ ...c, content: { visualizer: { _0: { ...viz!, ...patch } } } }))
  const carousel = contentValue(clip.content, 'carousel')
  const setCarousel = (patch: Partial<CarouselLayer>) => update((c) => ({ ...c, content: { carousel: { _0: { ...carousel!, ...patch } } } }))
  const solid = contentValue(clip.content, 'solid')
  const gradient = contentValue(clip.content, 'gradient')

  return (
    <aside key={clip.id} className="panel inspector" data-testid="inspector">
      <h2 className="inspector-item" title={clipLabel(s.project, clip, t)}>{clipLabel(s.project, clip, t)}</h2>
      {found.track.isLocked && <p className="hint">{t('studio.lockedTrack')}</p>}
      <fieldset className="property-fields" disabled={!!found.track.isLocked}>
      {resizable && <section>
        <h3>{t('ux.mediaSize')}</h3>
        <Row label={t('ux.mediaWidth')}><Stretch value={transform.stretchX ?? 1} change={(v) => resize({ stretchX: v })} /></Row>
        <Row label={t('ux.mediaHeight')}><Stretch value={transform.stretchY ?? 1} change={(v) => resize({ stretchY: v })} /></Row>
        <button className="link" onClick={() => resize({ stretchX: 1, stretchY: 1 })}>{t('ux.resetStretch')}</button>
      </section>}
      {visual && !!overlaps.length && <section>
        <h3>{lang === 'bn' ? 'লেয়ারের ক্রম' : 'Layer order'}</h3>
        <div className="pair">
          <button onClick={() => order(true)} data-testid="layer-front">{lang === 'bn' ? 'সামনে আনুন' : 'Bring to front'}</button>
          <button onClick={() => order(false)} data-testid="layer-back">{lang === 'bn' ? 'পেছনে পাঠান' : 'Send to back'}</button>
        </div>
      </section>}
      {text && (
        <section>
          <h3>{t('insp.text')}</h3>
          <textarea aria-label={t('insp.text')} data-primary-edit="" value={text.text} rows={3} onChange={(e) => setText({ text: e.target.value })} data-testid="text-input" />
          <Row label={t('insp.font')}>
            <select value={text.fontName} onChange={(e) => setText({ fontName: e.target.value })}>
              {!FONT_CHOICES.includes(text.fontName) && <option value={text.fontName}>{text.fontName}</option>}
              {FONT_CHOICES.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </Row>
          <Row label={t('insp.size')}><Num value={text.fontSize} step={2} min={8} max={600} onChange={(v) => setText({ fontSize: v })} /></Row>
          <Row label={t('insp.textColor')}><Color value={text.color} onChange={(c) => setText({ color: c })} /></Row>
          <Row label={t('insp.outline')}>
            <span className="pair">
              <Color value={text.stroke ?? { r: 0, g: 0, b: 0, a: 1 }} onChange={(c) => setText({ stroke: c, strokeWidth: text.strokeWidth || 4 })} />
              <Num value={text.strokeWidth} step={1} min={0} max={60} onChange={(v) => setText({ strokeWidth: v, stroke: text.stroke ?? { r: 0, g: 0, b: 0, a: 1 } })} />
            </span>
          </Row>
          <Row label={t('insp.box')}>
            <span className="pair">
              <input type="checkbox" checked={!!text.background} onChange={(e) => setText({ background: e.target.checked ? { r: 0, g: 0, b: 0, a: 0.6 } : undefined })} />
              {text.background && <Color value={text.background} onChange={(c) => setText({ background: c })} />}
            </span>
          </Row>
          <Row label={t('desk.wrap')}><Slider value={text.wrap ?? 0.9} min={0.2} max={1} onChange={(v) => setText({ wrap: v })} /></Row>
          <Row label={t('insp.animation')}>
            <select value={text.animation} onChange={(e) => setText({ animation: e.target.value as TextLayer['animation'] })}>
              {TEXT_ANIMATIONS.map((a) => <option key={a} value={a}>{translateName(lang, 'anim', a)}</option>)}
            </select>
          </Row>
        </section>
      )}

      {clip.annotation && <section>
        <h3>{t('ink.title')}</h3>
        <InkTools style={clip.annotation} change={(style) => update((c) => c.annotation ? { ...c, annotation: { ...c.annotation, ...style } } : c)} />
      </section>}
      {shape && (
        <section>
          <h3>{t('tool.shapes')}</h3>
          <Row label={t('common.style')}>
            <select value={shape.kind} onChange={(e) => setShape({ kind: e.target.value as ShapeLayer['kind'] })}>
              {SHAPES.map((k) => <option key={k} value={k}>{t(`shape.${k}`)}</option>)}
            </select>
          </Row>
          <Row label={t('canvas.width')}><Num value={shape.size.width} step={10} min={2} max={4000} onChange={(v) => setShape({ size: { ...shape.size, width: v } })} /></Row>
          <Row label={t('canvas.height')}><Num value={shape.size.height} step={10} min={2} max={4000} onChange={(v) => setShape({ size: { ...shape.size, height: v } })} /></Row>
          <Row label={t('desk.fill')}><Color value={shape.fill ?? { r: 1, g: 0.8, b: 0, a: 1 }} onChange={(c) => setShape({ fill: c })} /></Row>
          <Row label={t('insp.outline')}>
            <span className="pair">
              <Color value={shape.stroke ?? { r: 1, g: 1, b: 1, a: 1 }} onChange={(c) => setShape({ stroke: c, strokeWidth: shape.strokeWidth || 4 })} />
              <Num value={shape.strokeWidth} step={1} min={0} max={100} onChange={(v) => setShape({ strokeWidth: v, stroke: shape.stroke ?? { r: 1, g: 1, b: 1, a: 1 } })} />
            </span>
          </Row>
        </section>
      )}

      {logo && (
        <section>
          <h3>{t('tool.logo')}</h3>
          <Row label={t('logo.corner')}>
            <select value={logo.corner} onChange={(e) => setLogo({ corner: e.target.value as LogoLayer['corner'] })} data-testid="logo-corner">
              {(['topLeft', 'topRight', 'bottomLeft', 'bottomRight', 'center'] as const).map((c) => <option key={c} value={c}>{t(`corner.${c}`)}</option>)}
            </select>
          </Row>
          <Row label={t('insp.size')}><Slider value={logo.size} min={0.04} max={0.6} onChange={(v) => setLogo({ size: v })} /></Row>
          <Row label={t('logo.margin')}><Slider value={logo.margin} min={0} max={0.2} onChange={(v) => setLogo({ margin: v })} /></Row>
          <Row label={t('insp.opacity')}><Slider value={logo.opacity} min={0.05} max={1} onChange={(v) => setLogo({ opacity: v })} /></Row>
          {(['intro', 'outro'] as const).map((k) => (
            <Row key={k} label={t(`logo.${k}`)}>
              <select value={logo[k]} onChange={(e) => setLogo({ [k]: e.target.value as LogoLayer['intro'] })}>
                {(['none', 'fade', 'pop', 'slide', 'spin'] as const).map((m) => <option key={m} value={m}>{t(`motion.${m}`)}</option>)}
              </select>
            </Row>
          ))}
        </section>
      )}
      {viz && (
        <section>
          <h3>{t('clip.visualizer')}</h3>
          <Row label={t('common.style')}>
            <select value={viz.style} onChange={(e) => setViz({ style: e.target.value as VisualizerLayer['style'] })}>
              {(['bars', 'wave', 'circle'] as const).map((v) => <option key={v} value={v}>{t(`viz.${v}`)}</option>)}
            </select>
          </Row>
          <Row label={t('insp.color')}><Color value={viz.color} onChange={(c) => setViz({ color: c })} /></Row>
          <Row label={t('music.pickAudio')}>
            <select value={viz.audioID} onChange={(e) => setViz({ audioID: e.target.value })}>
              {s.project.media.filter((m) => m.kind !== 'image').map((m) => <option key={m.id} value={m.id}>{decodeURIComponent(m.url.split('/').pop() ?? '')}</option>)}
            </select>
          </Row>
        </section>
      )}
      {carousel && (
        <section>
          <h3>{t('tool.carousel')}</h3>
          <Row label={t('desk.layout')}>
            <select value={carousel.layout} onChange={(e) => setCarousel({ layout: e.target.value as CarouselLayer['layout'] })}>
              <option value="ring">{t('desk.ring')}</option><option value="coverFlow">{t('desk.coverFlow')}</option>
            </select>
          </Row>
          <Row label={t('desk.turnSeconds')}><Num value={carousel.secondsPerTurn} min={1} max={60} step={1} onChange={(v) => setCarousel({ secondsPerTurn: v })} /></Row>
          <p className="hint">{carousel.imageIDs.length} 🖼</p>
        </section>
      )}

      {visual && media && media.kind !== 'audio' && (
        <section>
          <h3>{t('insp.greenScreen')}</h3>
          <Row label={t('insp.greenScreen')}>
            <input type="checkbox" checked={!!clip.chromaKey} data-testid="chroma-toggle"
              onChange={(e) => update((c) => ({ ...c, chromaKey: e.target.checked ? { keyColor: { r: 0, g: 1, b: 0, a: 1 }, tolerance: 0.25, softness: 0.1 } : undefined }))} />
          </Row>
          {clip.chromaKey && (
            <>
              <Row label={t('insp.keyColor')}><Color value={clip.chromaKey.keyColor} onChange={(c) => update((x) => ({ ...x, chromaKey: { ...x.chromaKey!, keyColor: c } }))} /></Row>
              <Row label={t('insp.tolerance')}><Slider value={clip.chromaKey.tolerance} min={0.02} max={0.6} onChange={(v) => update((x) => ({ ...x, chromaKey: { ...x.chromaKey!, tolerance: v } }))} /></Row>
              <Row label={t('insp.softness')}><Slider value={clip.chromaKey.softness} min={0} max={0.4} onChange={(v) => update((x) => ({ ...x, chromaKey: { ...x.chromaKey!, softness: v } }))} /></Row>
            </>
          )}
        </section>
      )}
      {media?.cursor && (
        <section>
          <h3>{t('insp.cursor')}</h3>
          <Row label={t('insp.cursor')}>
            <input type="checkbox" checked={!!clip.cursorFX} onChange={(e) => update((c) => ({ ...c, cursorFX: e.target.checked ? { highlight: 'ring', highlightColor: { r: 1, g: 0.85, b: 0.1, a: 0.85 }, click: 'ripple', autoZoom: true, zoomAmount: 1.8 } : undefined }))} />
          </Row>
          {clip.cursorFX && (() => {
            const fx = clip.cursorFX
            const setFX = (patch: Partial<typeof fx>) => update((c) => ({ ...c, cursorFX: { ...c.cursorFX!, ...patch } }))
            return (
              <>
                <Row label={t('cursor.highlight')}>
                  <select value={fx.highlight} onChange={(e) => setFX({ highlight: e.target.value as typeof fx.highlight })}>
                    {(['none', 'ring', 'glow'] as const).map((k) => <option key={k} value={k}>{t(`cursor.${k}`)}</option>)}
                  </select>
                </Row>
                {fx.highlight !== 'none' && <Row label={t('insp.color')}><Color value={fx.highlightColor} onChange={(c) => setFX({ highlightColor: c })} /></Row>}
                <Row label={t('cursor.click')}>
                  <select value={fx.click} onChange={(e) => setFX({ click: e.target.value as typeof fx.click })}>
                    {(['none', 'ripple', 'pulse', 'spotlight'] as const).map((k) => <option key={k} value={k}>{t(`cursor.${k}`)}</option>)}
                  </select>
                </Row>
                <Row label={t('cursor.autoZoom')}><input type="checkbox" checked={fx.autoZoom} onChange={(e) => setFX({ autoZoom: e.target.checked })} /></Row>
                {fx.autoZoom && <Row label={t('insp.scale')}><Slider value={fx.zoomAmount} min={1.1} max={3} onChange={(v) => setFX({ zoomAmount: v })} /></Row>}
                <p className="hint">{media.cursor!.clicks.length} × {t('cursor.click')}</p>
              </>
            )
          })()}
        </section>
      )}
      {solid && <section><h3>{t('insp.color')}</h3><Row label={t('desk.fill')}><Color value={solid} onChange={(c) => update((x) => ({ ...x, content: { solid: { _0: c } } }))} /></Row></section>}
      {gradient && (
        <section>
          <h3>{t('desk.gradient')}</h3>
          {gradient.colors.map((col, i) => (
            <Row key={i} label={`${t('insp.color')} ${i + 1}`}>
              <Color value={col} onChange={(c) => update((x) => ({ ...x, content: { gradient: { _0: { ...gradient, colors: gradient.colors.map((cc, j) => (j === i ? c : cc)) } } } }))} />
            </Row>
          ))}
        </section>
      )}

      <section>
        <h3>{t('ux.clipTiming')}</h3>
        <Row label={t('desk.start')}><Num value={clip.start} min={0} onChange={(v) => update((c) => ({ ...c, start: v }))} /></Row>
        <Row label={t('desk.duration')}><Num value={clip.duration} min={0.1} onChange={(v) => update((c) => ({ ...c, duration: v }))} /></Row>
      </section>

      {visual && kind !== 'logo' && (
        <section>
          <h3>{t('insp.position')}</h3>
          <Row label="X"><Slider value={transform.x} min={-0.5} max={1.5} onChange={(v) => resize({ x: v })} /></Row>
          <Row label="Y"><Slider value={transform.y} min={-0.5} max={1.5} onChange={(v) => resize({ y: v })} /></Row>
          <Row label={t('insp.scale')}><Slider value={transform.scale} min={0.05} max={4} onChange={(v) => resize({ scale: v })} /></Row>
          <Row label={t('insp.rotation')}><Slider value={(transform.rotation * 180) / Math.PI} min={-180} max={180} step={1} onChange={(v) => resize({ rotation: (v * Math.PI) / 180 })} /></Row>
          <Row label={t('insp.opacity')}><Slider value={transform.opacity} min={0} max={1} onChange={(v) => resize({ opacity: v })} /></Row>
          <h3>{lang === 'bn' ? 'কিফ্রেম' : 'Keyframes'}</h3>
          <div className="chips wrap">
            {[...clip.keyframes].sort((a, b) => a.time - b.time).map((key) =>
              <button key={key.id} aria-pressed={currentKey?.id === key.id}
                onClick={() => { s.setPlaying(false); s.seek(clip.start + key.time) }}>{key.time.toFixed(2)} s</button>)}
          </div>
          <div className="pair">
            <button disabled={!withinClip || !!currentKey} data-testid="add-keyframe" onClick={addKey}>
              {lang === 'bn' ? 'কিফ্রেম যোগ করুন' : 'Add keyframe'}
            </button>
            <button disabled={!currentKey} data-testid="remove-keyframe" onClick={() => update((c) => ({
              ...c, keyframes: c.keyframes.filter((key) => key.id !== currentKey?.id),
              baseTransform: c.keyframes.length === 1 ? transform : c.baseTransform
            }))}>{lang === 'bn' ? 'কিফ্রেম মুছুন' : 'Remove keyframe'}</button>
          </div>
        </section>
      )}

      <section>
        <h3>{t('insp.fadeIn')} / {t('insp.fadeOut')}</h3>
        <Row label={t('insp.fadeIn')}><Num value={clip.fadeIn} min={0} step={0.1} onChange={(v) => update((c) => ({ ...c, fadeIn: v }))} /></Row>
        <Row label={t('insp.fadeOut')}><Num value={clip.fadeOut} min={0} step={0.1} onChange={(v) => update((c) => ({ ...c, fadeOut: v }))} /></Row>
        {audible && <Row label={t('insp.volume')}><Slider value={clip.volume} min={0} max={2} onChange={(v) => update((c) => ({ ...c, volume: v }))} /></Row>}
        {media && media.kind !== 'image' && !clip.speedRamp && (
          <Row label={t('insp.speed')}>
            <Num value={clip.speed} min={0.1} max={8} step={0.25} onChange={(v) => update((c) => ({ ...c, duration: (c.duration * c.speed) / v, speed: v }))} />
          </Row>
        )}
      </section>

      {visual && (kind === 'media' || kind === 'solid' || kind === 'gradient') && (
        <section>
          <h3>{t('insp.color')}</h3>
          <Row label={t('insp.filter')}>
            <select value={clip.color.filter ?? ''} onChange={(e) => update((c) => ({ ...c, color: { ...c.color, filter: e.target.value || undefined } }))}>
              {LOOKS.map(([k, f]) => <option key={k} value={f ?? ''}>{t(`color.${k}`)}</option>)}
            </select>
          </Row>
          <Row label={t('insp.brightness')}><Slider value={clip.color.brightness} min={-1} max={1} onChange={(v) => update((c) => ({ ...c, color: { ...c.color, brightness: v } }))} /></Row>
          <Row label={t('insp.contrast')}><Slider value={clip.color.contrast} min={0} max={2} onChange={(v) => update((c) => ({ ...c, color: { ...c.color, contrast: v } }))} /></Row>
          <Row label={t('insp.saturation')}><Slider value={clip.color.saturation} min={0} max={2} onChange={(v) => update((c) => ({ ...c, color: { ...c.color, saturation: v } }))} /></Row>
        </section>
      )}

      <section className="actions">
        <button onClick={s.splitAtPlayhead}>{t('menu.split')}</button>
        <button className="danger" onClick={s.deleteSelected}>{t('menu.delete')}</button>
      </section>
      </fieldset>
    </aside>
  )
}

/** Percentage of the layer's fitted size at its current uniform scale. */
function Stretch({ value, change }: { value: number; change: (value: number) => void }) {
  const shown = Number((value * 100).toFixed(1))
  return <input key={shown} type="number" min={5} max={800} step="any" defaultValue={shown}
    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
    onBlur={(event) => {
      const input = event.currentTarget
      const next = input.valueAsNumber
      const clamped = Number.isFinite(next) ? clampStretch(next / 100) : value
      input.value = String(Number((clamped * 100).toFixed(1)))
      if (Number((clamped * 100).toFixed(1)) !== shown) change(clamped)
    }} />
}
