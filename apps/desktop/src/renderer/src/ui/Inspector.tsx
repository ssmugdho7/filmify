import type { ReactNode } from 'react'
import type { Clip, RGBA, ShapeLayer, TextLayer, Transform } from '@engine/model'
import { SHAPES, TEXT_ANIMATIONS, contentKind, contentValue } from '@engine/model'
import { FAMILIES } from '@engine/fonts'
import { findClip, useEditor } from '../store'
import { translateName } from '../i18n'
import { ProjectPanel } from './ProjectPanel'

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
  return (
    <input type="number" value={Number(value.toFixed(3))} step={step} min={min} max={max}
      onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) onChange(min !== undefined ? Math.max(min, max !== undefined ? Math.min(max, v) : v) : v) }} />
  )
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
  if (!found) return <aside className="panel inspector" data-testid="inspector"><p className="hint">{t('desk.noSelection')}</p><ProjectPanel /></aside>
  const clip = found.clip
  const kind = contentKind(clip.content)
  const update = (change: (c: Clip) => Clip) => s.updateClip(clip.id, change)
  const setTr = (patch: Partial<Transform>) => update((c) => ({ ...c, baseTransform: { ...c.baseTransform, ...patch } }))
  const media = kind === 'media' ? s.project.media.find((m) => m.id === contentValue(clip.content, 'media')) : undefined
  const visual = found.track.kind === 'visual'
  const audible = media && media.kind !== 'image'

  const text = contentValue(clip.content, 'text')
  const setText = (patch: Partial<TextLayer>) => update((c) => ({ ...c, content: { text: { _0: { ...text!, ...patch } } } }))
  const shape = contentValue(clip.content, 'shape')
  const setShape = (patch: Partial<ShapeLayer>) => update((c) => ({ ...c, content: { shape: { _0: { ...shape!, ...patch } } } }))
  const solid = contentValue(clip.content, 'solid')
  const gradient = contentValue(clip.content, 'gradient')

  return (
    <aside className="panel inspector" data-testid="inspector">
      <section>
        <h3>{t('desk.layerType')}</h3>
        <Row label={t('desk.start')}><Num value={clip.start} min={0} onChange={(v) => update((c) => ({ ...c, start: v }))} /></Row>
        <Row label={t('desk.duration')}><Num value={clip.duration} min={0.1} onChange={(v) => update((c) => ({ ...c, duration: v }))} /></Row>
        {(kind === 'carousel' || kind === 'visualizer' || kind === 'logo') && <p className="hint">{t('desk.notYet')}</p>}
      </section>

      {text && (
        <section>
          <h3>{t('insp.text')}</h3>
          <textarea value={text.text} rows={3} onChange={(e) => setText({ text: e.target.value })} data-testid="text-input" />
          <Row label={t('insp.font')}>
            <select value={text.fontName} onChange={(e) => setText({ fontName: e.target.value })}>
              {!FAMILIES.some((f) => text.fontName.startsWith(f)) && <option value={text.fontName}>{text.fontName}</option>}
              {FAMILIES.flatMap((f) => [f, `${f} Bold`]).map((f) => <option key={f} value={f}>{f}</option>)}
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

      {visual && kind !== 'logo' && (
        <section>
          <h3>{t('insp.position')}</h3>
          <Row label="X"><Slider value={clip.baseTransform.x} min={-0.5} max={1.5} onChange={(v) => setTr({ x: v })} /></Row>
          <Row label="Y"><Slider value={clip.baseTransform.y} min={-0.5} max={1.5} onChange={(v) => setTr({ y: v })} /></Row>
          <Row label={t('insp.scale')}><Slider value={clip.baseTransform.scale} min={0.05} max={4} onChange={(v) => setTr({ scale: v })} /></Row>
          <Row label={t('insp.rotation')}><Slider value={(clip.baseTransform.rotation * 180) / Math.PI} min={-180} max={180} step={1} onChange={(v) => setTr({ rotation: (v * Math.PI) / 180 })} /></Row>
          <Row label={t('insp.opacity')}><Slider value={clip.baseTransform.opacity} min={0} max={1} onChange={(v) => setTr({ opacity: v })} /></Row>
          {clip.keyframes.length > 0 && <p className="hint">{clip.keyframes.length} keyframes</p>}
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
    </aside>
  )
}
