// The editor's tool panels (right side): one per button in the tool row. Each does the common job in one or two
// clicks — presets first, a slider or two after — and works on the selected clip, or on the clip under the playhead
// when nothing is selected.
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import rampsJson from '@shared/styles/speed-ramps.json'
import type { Clip, Project, TextAnimation, TransitionKind } from '@engine/model'
import { ASPECTS, SHAPES, TEXT_ANIMATIONS, TRANSITIONS, clipEnd, contentKind, contentValue, cueStart, newProject, newTextLayer, newClip, pathToFileURL, rgba, textContent, uuid, type AspectPreset } from '@engine/model'
import { applyZoom, cutPoints, detachAudio, isMainTrack, setSpeed, setSpeedRamp, toggleClipMute, transitionToAll, type ZoomPreset } from '@engine/edit'
import { EMOJI_STICKERS, MOTIONS, addClips, emojiClip, motionClips } from '@engine/stickers'
import { VOICE_EFFECTS, type VoiceEffect } from '@engine/voicefx'
import { removeBackground } from '@engine/bgremove'
import { CAPTION_STYLE_LIST, captionEdits, toSRT } from '@engine/captions'
import type { InspectItem } from './EditorPage'
import { FrameRenderer } from '@engine/render'
import { drawWithTransition } from '@engine/transitions'
import { loadImage, mediaURL } from '@engine/media'
import { findClip, useEditor, type ToolPanel } from '../store'
import { applyVoiceFX, importNarration } from '../actions'
import { HookLibrary } from './HookLibrary'
import { TemplateLibrary, type TemplatePreviewState } from './TemplateLibrary'
import { ProjectPanel } from './ProjectPanel'
import { SoundList, TextPresets } from './MediaPanel'
import { VoiceRecorder } from './Pages'
import { CaptionDialog } from './CaptionDialog'
import { VoiceDialog } from './AIDialogs'
import { Icon } from './Icons'
import { localKV, markTip, tipFor } from '@engine/tour'

const RAMPS = rampsJson as { id: string; speeds: number[] }[]
const LOOKS: [string, string | undefined][] = [
  ['none', undefined], ['chrome', 'CIPhotoEffectChrome'], ['fade', 'CIPhotoEffectFade'], ['instant', 'CIPhotoEffectInstant'],
  ['mono', 'CIPhotoEffectMono'], ['noir', 'CIPhotoEffectNoir'], ['process', 'CIPhotoEffectProcess'], ['transfer', 'CIPhotoEffectTransfer'], ['sepia', 'CISepiaTone']
]
const LOOK_CSS: Record<string, string> = {
  none: 'none', chrome: 'saturate(1.35) contrast(1.1)', fade: 'saturate(0.65) contrast(0.9) brightness(1.06)', instant: 'sepia(0.25) saturate(1.15) contrast(0.95)',
  mono: 'grayscale(1)', noir: 'grayscale(1) contrast(1.45)', process: 'hue-rotate(-12deg) saturate(1.2) contrast(1.05)', transfer: 'sepia(0.35) saturate(1.3)', sepia: 'sepia(1)'
}

/** The clip a tool acts on: the selected one, or the main-track clip under the playhead. */
const AIEditPanel = lazy(() => import('./AIEditPanel').then((module) => ({ default: module.AIEditPanel })))

export function targetClip(p: Project, selectedId: string | null, playhead: number): Clip | null {
  const sel = findClip(p, selectedId)
  if (sel) return sel.clip
  const main = p.tracks.find((_, i) => isMainTrack(p, i))
  return main?.clips.find((c) => playhead >= c.start && playhead < clipEnd(c)) ?? null
}
function useTarget() {
  const project = useEditor((s) => s.project), selectedId = useEditor((s) => s.selectedId), playhead = useEditor((s) => s.playhead)
  return targetClip(project, selectedId, playhead)
}
const mediaOf = (p: Project, c: Clip | null) => (c && contentKind(c.content) === 'media' ? p.media.find((m) => m.id === contentValue(c.content, 'media')) : undefined)

function NeedClip({ what }: { what: string }) {
  const t = useEditor((s) => s.t)
  return <p className="hint need-clip">{t(what)}</p>
}

const TITLES: Record<ToolPanel, string> = {
  speed: 'ux.tool.speed', zoom: 'ux.tool.zoom', transitions: 'ux.tool.transitions', text: 'ux.tool.text', stickers: 'ux.tool.stickers', effects: 'ux.tool.effects',
  audio: 'ux.tool.audio', voice: 'ux.tool.voice', captions: 'ux.tool.captions', filters: 'ux.tool.filters', canvas: 'ux.tool.canvas', background: 'ux.tool.background',
  hooks: 'ux.tool.hooks', volume: 'ux.tool.audio', project: 'ux.projectSettings', aiEdit: 'aiEdit.title', annotate: 'ink.title', templates: 'library.title', skills: 'library.title'
}

export function ToolPanelView({ panel, onTemplatePreview, inspect, dockActions }: { panel: ToolPanel; onTemplatePreview: (preview: TemplatePreviewState | null) => void; inspect: InspectItem; dockActions: ReactNode }) {
  const t = useEditor((s) => s.t)
  return (
    <section className="tool-panel" data-testid={`panel-${panel}`}>
      <header>
        <h2>{t(TITLES[panel])}</h2>
        {dockActions}
      </header>
      <FirstUseTip feature={panel === 'volume' ? 'audio' : panel} />
      <div className="tool-panel-body">
        {panel === 'speed' && <SpeedPanel />}
        {panel === 'zoom' && <ZoomPanel />}
        {panel === 'transitions' && <TransitionsPanel />}
        {panel === 'text' && <TextPanel inspect={inspect} />}
        {panel === 'stickers' && <StickersPanel />}
        {panel === 'effects' && <EffectsPanel />}
        {(panel === 'audio' || panel === 'volume') && <AudioPanel />}
        {panel === 'voice' && <VoicePanel />}
        {panel === 'captions' && <CaptionsPanel inspect={inspect} />}
        {panel === 'filters' && <FiltersPanel />}
        {panel === 'canvas' && <CanvasPanel />}
        {panel === 'project' && <ProjectPanel />}
        {panel === 'aiEdit' && <Suspense fallback={<p role="status">{t('common.working')}</p>}><AIEditPanel /></Suspense>}
        {panel === 'background' && <BackgroundPanel />}
        {panel === 'hooks' && <HookLibrary />}
        {(panel === 'templates' || panel === 'skills') && <TemplateLibrary key={panel} onPreview={onTemplatePreview} initialTab={panel === 'skills' ? 'skills' : 'projects'} />}
      </div>
    </section>
  )
}

/** A feature's tip, the first time its panel opens (once, dismissible). */
function FirstUseTip({ feature }: { feature: string }) {
  const lang = useEditor((s) => s.lang), t = useEditor((s) => s.t)
  const [tip, setTip] = useState(() => tipFor(localKV(), feature))
  useEffect(() => setTip(tipFor(localKV(), feature)), [feature])
  if (!tip) return null
  return (
    <div className="first-tip" role="note" data-testid="first-tip">
      <span>💡 {tip[lang]}</span>
      <button className="link" onClick={() => { markTip(localKV(), feature); setTip(null) }}>{t('ux.gotIt')}</button>
    </div>
  )
}

// MARK: - Speed

function SpeedPanel() {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project)
  const c = useTarget()
  const m = mediaOf(project, c)
  if (!c || !m || m.kind === 'image') return <NeedClip what="ux.needVideo" />
  const set = (v: number) => useEditor.getState().edit((p) => setSpeed(p, c.id, v))
  return (
    <>
      <div className="chips" role="group" aria-label={t('ux.tool.speed')}>
        {[0.25, 0.5, 1, 1.5, 2, 3, 4].map((v) => (
          <button key={v} className={!c.speedRamp && Math.abs(c.speed - v) < 0.01 ? 'on' : ''} onClick={() => set(v)} data-testid={`speed-${v}`}>{v}×</button>
        ))}
      </div>
      <label className="row"><span>{t('insp.speed')}</span>
        <span className="slider"><input type="range" min={0.1} max={8} step={0.05} value={c.speedRamp ? 1 : c.speed} onChange={(e) => set(parseFloat(e.target.value))} /><output>{(c.speedRamp ? 1 : c.speed).toFixed(2)}×</output></span>
      </label>
      <p className="hint">{t('ux.speedPartHint')}</p>
      <h3>{t('ux.speedCurves')}</h3>
      <div className="chips wrap">
        <button className={!c.speedRamp ? 'on' : ''} onClick={() => useEditor.getState().edit((p) => setSpeedRamp(p, c.id, undefined))}>{t('ramp.none')}</button>
        {RAMPS.map((r) => (
          <button key={r.id} className={JSON.stringify(c.speedRamp) === JSON.stringify(r.speeds) ? 'on' : ''} onClick={() => useEditor.getState().edit((p) => setSpeedRamp(p, c.id, r.speeds))} title={r.speeds.map((x) => `${+x.toFixed(2)}×`).join(' → ')}>
            <RampGlyph speeds={r.speeds} /> {t(r.id)}
          </button>
        ))}
      </div>
      <p className="hint">{t('ux.speedLength')}: {c.duration.toFixed(1)} s</p>
    </>
  )
}

function RampGlyph({ speeds }: { speeds: number[] }) {
  const max = Math.max(...speeds)
  const pts = speeds.map((v, i) => `${(i / (speeds.length - 1)) * 28},${12 - (v / max) * 10}`).join(' ')
  return <svg width="28" height="14" aria-hidden="true"><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
}

// MARK: - Zoom

function ZoomPanel() {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project), pick = useEditor((s) => s.pickPoint)
  const c = useTarget()
  const [amount, setAmount] = useState(1.4)
  const [hold, setHold] = useState(1.5)
  const visual = c && mediaOf(project, c)?.kind !== 'audio' && ['media', 'solid', 'gradient', 'text', 'shape'].includes(contentKind(c.content))
  if (!c || !visual) return <NeedClip what="ux.needClip" />
  const at = () => Math.max(0, useEditor.getState().playhead - c.start)
  const zoom = (preset: ZoomPreset, focus?: { x: number; y: number }) => useEditor.getState().edit((p) => applyZoom(p, c.id, preset, amount, at(), focus, hold))
  const hasZoom = c.keyframes.length > 0
  return (
    <>
      <div className="big-choices">
        <button onClick={() => zoom('zoomIn')} data-testid="zoom-in"><ZoomGlyph from={1} to={1.6} /> {t('ux.zoomIn')}</button>
        <button onClick={() => zoom('zoomOut')} data-testid="zoom-out"><ZoomGlyph from={1.6} to={1} /> {t('ux.zoomOut')}</button>
        <button onClick={() => zoom('kenBurns')}><ZoomGlyph from={1} to={1.2} pan /> {t('ux.kenBurns')}</button>
        <button onClick={() => zoom('punchIn')} data-testid="zoom-punch"><ZoomGlyph from={1} to={1.8} quick /> {t('ux.punchIn')}</button>
      </div>
      <button className={`wide-btn ${pick ? 'on' : ''}`} data-testid="zoom-here"
        onClick={() => {
          const s = useEditor.getState()
          s.setPlaying(false)
          s.setPickPoint(pick ? null : (x, y) => { zoom('punchIn', { x, y }); s.setPickPoint(null) })
        }}>
        <Icon name="zoom" /> {pick ? t('ux.zoomHereNow') : t('ux.zoomHere')}
      </button>
      <label className="row"><span>{t('ux.zoomAmount')}</span>
        <span className="slider"><input type="range" min={1.1} max={3} step={0.05} value={amount} onChange={(e) => setAmount(parseFloat(e.target.value))} /><output>{Math.round(amount * 100)}%</output></span>
      </label>
      <label className="row"><span>{t('ux.zoomHold')}</span>
        <input type="number" min={0.5} max={8} step={0.5} defaultValue={hold} data-testid="zoom-hold"
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
          onBlur={(e) => {
            const input = e.currentTarget
            const value = input.valueAsNumber
            const next = Number.isFinite(value) ? Math.min(8, Math.max(0.5, value)) : hold
            input.value = String(next)
            setHold(next)
          }} />
      </label>
      <p className="hint">{t('ux.zoomHint')}</p>
      {hasZoom && <button className="link danger" onClick={() => zoom('none')}>{t('ux.removeZoom')}</button>}
    </>
  )
}

function ZoomGlyph({ from, to, pan = false, quick = false }: { from: number; to: number; pan?: boolean; quick?: boolean }) {
  return (
    <span className="zoom-glyph" aria-hidden="true">
      <span className="frame" />
      <span className={`box ${pan ? 'pan' : ''} ${quick ? 'quick' : ''}`} style={{ ['--from' as string]: 1 / from, ['--to' as string]: 1 / to }} />
    </span>
  )
}

// MARK: - Transitions

function TransitionsPanel() {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project), selectedId = useEditor((s) => s.selectedId), playhead = useEditor((s) => s.playhead)
  const [preferredDuration, setPreferredDuration] = useState(0.5)
  const cuts = cutPoints(project)
  if (!cuts.length) return <NeedClip what="ux.needTwoClips" />
  // The cut into the selected clip, otherwise the cut nearest the playhead.
  const cut = cuts.find((c) => c.rightId === selectedId) ?? cuts.reduce((a, b) => (Math.abs(b.time - playhead) < Math.abs(a.time - playhead) ? b : a))
  const incoming = findClip(project, cut.rightId)?.clip
  const maxDuration = Math.max(0.05, Math.min(1.5, (incoming?.duration ?? 3) / 2))
  const dur = Math.min(maxDuration, cut.kind === 'none' ? preferredDuration : incoming?.transitionDuration ?? 0.5)
  const set = (kind: TransitionKind, duration = dur) => useEditor.getState().edit((p) => {
    const f = findClip(p, cut.rightId)
    if (f) { f.clip.transitionIn = kind; f.clip.transitionDuration = Math.min(duration, f.clip.duration / 2) }
  })
  return (
    <>
      <p className="hint">{t('ux.transitionAt')} {cut.time.toFixed(1)} s · {cuts.length} {t('ux.cuts')}</p>
      <div className="thumb-grid">
        {TRANSITIONS.map((k) => (
          <button key={k} className={cut.kind === k ? 'on' : ''} onClick={() => set(k)} data-testid={`transition-${k}`} title={t(`transition.${k}`)}>
            <TransitionThumb kind={k} />
            <span>{t(`transition.${k}`)}</span>
          </button>
        ))}
      </div>
      <label className="row"><span>{t('ux.duration')}</span>
        <span className="slider"><input type="range" min={0.05} max={maxDuration} step={0.05} value={dur} data-testid="transition-duration" onChange={(e) => {
          const time = Number(e.target.value)
          setPreferredDuration(time)
          if (cut.kind !== 'none') set(cut.kind, time)
        }} /><output>{dur.toFixed(1)} s</output></span>
      </label>
      <button className="primary wide-btn" onClick={() => useEditor.getState().edit((p) => transitionToAll(p, cut.kind === 'none' ? 'crossfade' : cut.kind, dur))} data-testid="transition-all">
        {t('ux.applyAll')} ({t(`transition.${cut.kind === 'none' ? 'crossfade' : cut.kind}`)})
      </button>
    </>
  )
}

/** A tiny looping preview: card A, then card B coming in with the transition. Animates while hovered. */
function TransitionThumb({ kind }: { kind: TransitionKind }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const hover = useRef(false)
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!
    const W = c.width, H = c.height
    let raf = 0, t0 = performance.now()
    const card = (ctx: CanvasRenderingContext2D, color: string, label: string) => {
      ctx.fillStyle = color; ctx.fillRect(-W / 2, -H / 2, W, H)
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = 'bold 20px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 0, 0)
    }
    const draw = (p: number) => {
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none'
      g.translate(W / 2, H / 2)
      card(g, '#3b4bd8', 'A')
      g.save()
      drawWithTransition(g as unknown as OffscreenCanvasRenderingContext2D, kind, p, W, H, W, H, (ctx) => card(ctx as CanvasRenderingContext2D, '#e0436b', 'B'))
      g.restore()
    }
    const loop = () => {
      const u = ((performance.now() - t0) / 1400) % 1
      draw(hover.current ? Math.min(1, Math.max(0, (u - 0.2) / 0.6)) : 0.5)
      if (hover.current) raf = requestAnimationFrame(loop)
    }
    loop()
    const el = c.parentElement!
    const on = () => { hover.current = true; t0 = performance.now(); cancelAnimationFrame(raf); loop() }
    const off = () => { hover.current = false; cancelAnimationFrame(raf); loop() }
    el.addEventListener('pointerenter', on); el.addEventListener('pointerleave', off)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointerenter', on); el.removeEventListener('pointerleave', off) }
  }, [kind])
  return <canvas ref={ref} width={112} height={64} aria-hidden="true" />
}

// MARK: - Text

function TextPanel({ inspect }: { inspect: InspectItem }) {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project), selectedId = useEditor((s) => s.selectedId)
  const sel = findClip(project, selectedId)
  const isText = sel && contentKind(sel.clip.content) === 'text'
  const animate = (a: TextAnimation) => {
    const s = useEditor.getState()
    if (isText) s.updateClip(sel.clip.id, (c) => ({ ...c, content: textContent({ ...contentValue(c.content, 'text')!, animation: a }) }))
    else s.addLayer(newClip(textContent(newTextLayer(s.lang === 'bn' ? 'আপনার লেখা' : 'Your text', { fontName: 'Hind Siliguri Bold', animation: a })), s.playhead, 4))
  }
  return (
    <>
      <button className="primary wide-btn" onClick={() => {
        useEditor.getState().addText()
        const id = useEditor.getState().selectedId
        if (id) inspect(id, 'clip', true)
      }} data-testid="add-text"><Icon name="plus" /> {t('ux.addText')}</button>
      <h3>{isText ? t('ux.animateSelected') : t('ux.animatedText')}</h3>
      <div className="thumb-grid">
        {TEXT_ANIMATIONS.filter((a) => a !== 'none').map((a) => (
          <button key={a} onClick={() => animate(a)} title={t(`anim.${a}`)} data-testid={`anim-${a}`}
            className={isText && contentValue(sel.clip.content, 'text')!.animation === a ? 'on' : ''}>
            <TextAnimThumb anim={a} />
            <span>{t(`anim.${a}`)}</span>
          </button>
        ))}
      </div>
      <h3>{t('ux.textStyles')}</h3>
      <TextPresets />
    </>
  )
}

/** The animation on a word, drawn by the same renderer as the preview; plays while hovered. */
function TextAnimThumb({ anim }: { anim: TextAnimation }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const lang = useEditor((s) => s.lang)
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!
    const p = newProject()
    p.customSize = { width: 320, height: 180 }
    p.background = rgba(0.13, 0.14, 0.2)
    p.tracks[0].clips = [newClip(textContent(newTextLayer(lang === 'bn' ? 'হ্যালো' : 'Hello', { fontName: 'Hind Siliguri Bold', fontSize: 64, animation: anim })), 0, 3)]
    const r = new FrameRenderer(p)
    let raf = 0, t0 = 0, hover = false
    const loop = () => {
      r.render(g, hover ? ((performance.now() - t0) / 1000) % 2 : 1.5)
      if (hover) raf = requestAnimationFrame(loop)
    }
    loop()
    const el = c.parentElement!
    const on = () => { hover = true; t0 = performance.now(); loop() }
    const off = () => { hover = false; cancelAnimationFrame(raf); loop() }
    el.addEventListener('pointerenter', on); el.addEventListener('pointerleave', off)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('pointerenter', on); el.removeEventListener('pointerleave', off) }
  }, [anim, lang])
  return <canvas ref={ref} width={320} height={180} aria-hidden="true" />
}

// MARK: - Stickers, GIFs and motion graphics

function StickersPanel() {
  const t = useEditor((s) => s.t)
  const add = (emoji: string) => {
    const s = useEditor.getState()
    const c = emojiClip(emoji, s.playhead, s.project)
    s.edit((p) => { addClips(p, [c]) })
    useEditor.setState({ selectedId: c.id })
  }
  const importSticker = async () => {
    const s = useEditor.getState()
    const files = (await window.api.openMedia()).filter((f) => /\.(gif|webp|png|apng)$/i.test(f))
    if (!files.length) return
    const items = await s.importFiles(files)
    for (const item of items) {
      // Stickers sit on top at 40 % size, for 3 seconds from the playhead.
      const c = newClip({ media: { _0: item.id } }, s.playhead, 3)
      c.baseTransform = { ...c.baseTransform, scale: 0.4 }
      s.addLayer(c)
    }
  }
  return (
    <>
      <div className="emoji-grid">
        {EMOJI_STICKERS.map((e) => <button key={e} onClick={() => add(e)} data-testid={`emoji-${e}`} aria-label={e}>{e}</button>)}
      </div>
      <button className="wide-btn" onClick={() => void importSticker()} data-testid="import-gif"><Icon name="image" /> {t('ux.importGif')}</button>
      <p className="hint">{t('ux.gifHint')}</p>
    </>
  )
}

function EffectsPanel() {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const add = (id: (typeof MOTIONS)[number]['id']) => {
    const s = useEditor.getState()
    const clips = motionClips(id, s.project, s.playhead, lang)
    s.edit((p) => { addClips(p, clips) })
    useEditor.setState({ selectedId: clips[clips.length - 1].id })
  }
  return (
    <>
      <h3>{t('tool.shapes')}</h3>
      <div className="chips wrap">
        {SHAPES.map((shape) => <button key={shape} onClick={() => useEditor.getState().addShape(shape)}
          data-testid={`graphic-${shape}`}>{t(`shape.${shape}`)}</button>)}
      </div>
      <h3>{t('ux.tool.effects')}</h3>
      <div className="motion-list">
        {MOTIONS.map((m) => (
          <button key={m.id} onClick={() => add(m.id)} data-testid={`motion-${m.id}`}><Icon name="sparkle" /> {m[lang]}</button>
        ))}
      </div>
    </>
  )
}

// MARK: - Audio and voice

function AudioPanel() {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project)
  const c = useTarget()
  const m = mediaOf(project, c)
  const audible = c && m && m.kind !== 'image'
  const upd = (f: (x: Clip) => Clip) => c && useEditor.getState().updateClip(c.id, f)
  return (
    <>
      {audible ? (
        <div className="clip-audio">
          <h3>{t('ux.thisClip')}</h3>
          <button onClick={() => upd(toggleClipMute)} aria-pressed={c.volume === 0} data-testid="clip-mute">
            <Icon name={c.volume === 0 ? 'mute' : 'volume'} size={16} /> {t(c.volume === 0 ? 'ux.clipUnmute' : 'ux.clipMute')}
          </button>
          <label className="row"><span>{t('insp.volume')}</span>
            <span className="slider"><input type="range" min={0} max={2} step={0.05} value={c.volume} onChange={(e) => upd((x) => ({ ...x, volume: parseFloat(e.target.value) }))} data-testid="clip-volume" /><output>{Math.round(c.volume * 100)}%</output></span>
          </label>
          <label className="row"><span>{t('insp.fadeIn')}</span>
            <span className="slider"><input type="range" min={0} max={Math.min(5, c.duration / 2)} step={0.1} value={c.fadeIn} onChange={(e) => upd((x) => ({ ...x, fadeIn: parseFloat(e.target.value) }))} /><output>{c.fadeIn.toFixed(1)} s</output></span>
          </label>
          <label className="row"><span>{t('insp.fadeOut')}</span>
            <span className="slider"><input type="range" min={0} max={Math.min(5, c.duration / 2)} step={0.1} value={c.fadeOut} onChange={(e) => upd((x) => ({ ...x, fadeOut: parseFloat(e.target.value) }))} /><output>{c.fadeOut.toFixed(1)} s</output></span>
          </label>
          {m.kind === 'video' && findClip(project, c.id)?.track.kind === 'visual' && (
            <button className="wide-btn" onClick={() => { let id: string | null = null; useEditor.getState().edit((p) => { id = detachAudio(p, c.id) }); if (id) useEditor.setState({ selectedId: id }) }} data-testid="detach-audio">
              <Icon name="detach" /> {t('ux.detachAudio')}
            </button>
          )}
        </div>
      ) : null}
      <label className="row"><span>{t('ux.autoDuck')}</span>
        <input type="checkbox" checked={project.duckLevel !== undefined} onChange={(e) => useEditor.getState().edit((p) => { p.duckLevel = e.target.checked ? 0.25 : undefined })} data-testid="auto-duck" />
      </label>
      {project.duckLevel !== undefined && (
        <label className="row"><span>{t('ux.duckLevel')}</span>
          <span className="slider"><input type="range" min={0} max={0.8} step={0.05} value={project.duckLevel} onChange={(e) => useEditor.getState().edit((p) => { p.duckLevel = parseFloat(e.target.value) })} /><output>{Math.round(project.duckLevel * 100)}%</output></span>
        </label>
      )}
      <p className="hint">{t('ux.duckHint')}</p>
      <SoundList />
    </>
  )
}

function VoicePanel() {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project), selectedId = useEditor((s) => s.selectedId)
  const sel = findClip(project, selectedId)
  const m = mediaOf(project, sel?.clip ?? null)
  const isSound = sel && m && sel.track.kind === 'audio'
  const derived = m?.derivedFrom !== undefined
  const [clean, setClean] = useState(true)
  const [normalize, setNormalize] = useState(true)
  const [effect, setEffect] = useState<VoiceEffect>('none')
  const [busy, setBusy] = useState(false)
  const [tts, setTTS] = useState(false)
  const apply = async (fx = { clean, normalize, effect }) => {
    if (!sel) return
    setBusy(true)
    try { await applyVoiceFX(sel.clip.id, fx) } catch (e) { useEditor.getState().setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }
  const selectedText = sel && contentKind(sel.clip.content) === 'text' ? contentValue(sel.clip.content, 'text')!.text : ''
  return (
    <>
      <VoiceRecorder />
      <button className="wide-btn" onClick={() => void importNarration()} data-testid="voice-import">
        <Icon name="folder" size={16} /> {t('ux.importNarration')}
      </button>
      <h3>{t('ux.voiceFx')}</h3>
      {isSound ? (
        <>
          <label className="inline"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} data-testid="fx-clean" /> {t('ux.reduceNoise')}</label>
          <label className="inline"><input type="checkbox" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} /> {t('ux.normalize')}</label>
          <div className="chips wrap" role="radiogroup" aria-label={t('ux.voiceFx')}>
            {VOICE_EFFECTS.map((x) => <button key={x} role="radio" aria-checked={effect === x} className={effect === x ? 'on' : ''} onClick={() => setEffect(x)} data-testid={`fx-${x}`}>{t(`ux.fx.${x}`)}</button>)}
          </div>
          <div className="pair">
            <button className="primary" disabled={busy} onClick={() => void apply()} data-testid="fx-apply">{busy ? t('common.working') : t('ux.applyVoice')}</button>
            {derived && <button disabled={busy} onClick={() => void apply({ clean: false, normalize: false, effect: 'none' })} data-testid="fx-original">{t('ux.original')}</button>}
          </div>
          <p className="hint">{t('ux.voiceFxHint')}</p>
        </>
      ) : <NeedClip what="ux.needVoice" />}
      <h3>{t('ux.ttsTitle')}</h3>
      <button className="wide-btn" onClick={() => setTTS(true)}><Icon name="mic" /> {selectedText ? t('ux.ttsFromText') : t('ux.tts')}</button>
      {tts && <VoiceDialog onClose={() => setTTS(false)} initialText={selectedText} />}
    </>
  )
}

function CaptionsPanel({ inspect }: { inspect: InspectItem }) {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="primary wide-btn" onClick={() => setOpen(true)} data-testid="auto-captions"><Icon name="cc" /> {t('tool.caption')}</button>
      <button onClick={() => {
        const s = useEditor.getState()
        const captions = captionEdits.add(s.project.captions, s.playhead, t('caption.newText'))
        const cue = captions.find((c) => !s.project.captions.some((prior) => prior.id === c.id))
        if (cue && s.edit((p) => { p.captions = captions })) {
          s.setPlaying(false)
          s.seek(cueStart(cue))
          inspect(cue.id, 'caption', true)
        }
      }} disabled={project.tracks.some((track) => track.kind === 'caption' && track.isLocked)}>{t('caption.addAtPlayhead')}</button>
      <p className="hint">{project.captions.length ? `${project.captions.length} ${t('ux.captionLines')}` : t('ux.captionHint')}</p>
      <h3>{t('ux.captionStyle')}</h3>
      <div className="chips wrap">
        {CAPTION_STYLE_LIST.map((s) => (
          <button key={s.id} className={project.captionStyle === s.id ? 'on' : ''} onClick={() => useEditor.getState().edit((p) => { p.captionStyle = s.id })} data-testid={`capstyle-${s.id}`}>{t(`caption.style.${s.id}`)}</button>
        ))}
      </div>
      {project.captions.length > 0 && <button onClick={async () => {
        try {
          const path = await window.api.saveDialog(`${project.name}.srt`, 'subtitles')
          if (path) await window.api.writeText(path, toSRT(project.captions))
        } catch (error) { useEditor.getState().setError(String(error)) }
      }}>{t('caption.exportSRT')}</button>}
      {open && <CaptionDialog onClose={() => setOpen(false)} />}
    </>
  )
}

// MARK: - Look

function FiltersPanel() {
  const t = useEditor((s) => s.t)
  const c = useTarget()
  if (!c || !['media', 'solid', 'gradient'].includes(contentKind(c.content))) return <NeedClip what="ux.needClip" />
  const upd = (f: (x: Clip) => Clip) => useEditor.getState().updateClip(c.id, f)
  return (
    <>
      <div className="look-grid">
        {LOOKS.map(([k, f]) => (
          <button key={k} className={(c.color.filter ?? undefined) === f ? 'on' : ''} onClick={() => upd((x) => ({ ...x, color: { ...x.color, filter: f } }))} data-testid={`look-${k}`}>
            <span className="swatch" style={{ filter: LOOK_CSS[k] }} />
            {t(`color.${k}`)}
          </button>
        ))}
      </div>
      {([['insp.brightness', 'brightness', -1, 1], ['insp.contrast', 'contrast', 0, 2], ['insp.saturation', 'saturation', 0, 2]] as const).map(([key, prop, min, max]) => (
        <label className="row" key={prop}><span>{t(key)}</span>
          <span className="slider"><input type="range" min={min} max={max} step={0.01} value={c.color[prop]} onChange={(e) => upd((x) => ({ ...x, color: { ...x.color, [prop]: parseFloat(e.target.value) } }))} /><output>{c.color[prop].toFixed(2)}</output></span>
        </label>
      ))}
      <button className="link" onClick={() => upd((x) => ({ ...x, color: { brightness: 0, contrast: 1, saturation: 1 } }))}>{t('ux.reset')}</button>
    </>
  )
}

function CanvasPanel() {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project)
  const c = useTarget()
  const shapes: AspectPreset[] = ['portrait9x16', 'landscape16x9', 'square1x1', 'portrait4x5']
  const hex = '#' + [project.background.r, project.background.g, project.background.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')
  return (
    <>
      <div className="aspect-choices">
        {shapes.map((a) => {
          const { width, height } = ASPECTS[a]
          return (
            <button key={a} className={!project.customSize && project.aspect === a ? 'on' : ''} onClick={() => useEditor.getState().setAspect(a)} data-testid={`aspect-${a}`}>
              <span className="aspect-box" style={{ width: (width / Math.max(width, height)) * 34, height: (height / Math.max(width, height)) * 34 }} />
              {ASPECTS[a].label}
              <small>{t(`ux.aspect.${a}`)}</small>
            </button>
          )
        })}
      </div>
      {c && (
        <>
          <h3>{t('ux.thisClip')}</h3>
          <label className="row"><span>{t('insp.scale')}</span>
            <span className="slider"><input type="range" min={0.2} max={3} step={0.01} value={c.baseTransform.scale} onChange={(e) => useEditor.getState().updateClip(c.id, (x) => ({ ...x, baseTransform: { ...x.baseTransform, scale: parseFloat(e.target.value) } }))} /><output>{Math.round(c.baseTransform.scale * 100)}%</output></span>
          </label>
          <label className="row"><span>{t('insp.rotation')}</span>
            <span className="slider"><input type="range" min={-180} max={180} step={1} value={c.baseTransform.rotation} onChange={(e) => useEditor.getState().updateClip(c.id, (x) => ({ ...x, baseTransform: { ...x.baseTransform, rotation: parseFloat(e.target.value) } }))} /><output>{Math.round(c.baseTransform.rotation)}°</output></span>
          </label>
          <button className="link" onClick={() => useEditor.getState().updateClip(c.id, (x) => ({ ...x, baseTransform: { x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 } }))}>{t('ux.reset')}</button>
        </>
      )}
      <label className="row"><span>{t('ux.canvasColor')}</span>
        <input type="color" value={hex} onChange={(e) => { const v = e.target.value; useEditor.getState().edit((p) => { p.background = rgba(parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255) }) }} />
      </label>
    </>
  )
}

function BackgroundPanel() {
  const t = useEditor((s) => s.t), project = useEditor((s) => s.project)
  const c = useTarget()
  const m = mediaOf(project, c)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const removeBg = async () => {
    if (!c || !m) return
    setBusy(true); setNote(null)
    try {
      const bmp = await loadImage(mediaURL(m))
      const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d')!
      g.drawImage(bmp, 0, 0); bmp.close()
      const img = g.getImageData(0, 0, cv.width, cv.height)
      const r = removeBackground(img.data, cv.width, cv.height)
      if (!r.ok) { setNote(t('ux.bgBusy')); return }
      g.putImageData(img, 0, 0)
      const path = await window.api.generatedPath('png')
      await window.api.writeBytes(path, new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer()))
      const item = { id: uuid(), url: pathToFileURL(path), kind: 'image' as const, duration: m.duration, derivedFrom: m.id }
      useEditor.getState().edit((p) => {
        p.media.push(item)
        const f = findClip(p, c.id)
        if (f) f.clip.content = { media: { _0: item.id } }
      })
      setNote(t('ux.bgDone'))
    } catch (e) { setNote(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }
  return (
    <>
      <div className="big-choices">
        <button onClick={() => useEditor.getState().addBackground('solid')}><span className="swatch solid" /> {t('desk.solid')}</button>
        <button onClick={() => useEditor.getState().addBackground('gradient')}><span className="swatch gradient" /> {t('desk.gradient')}</button>
      </div>
      {m?.kind === 'image' && (
        <button className="wide-btn" disabled={busy} onClick={() => void removeBg()} data-testid="remove-bg"><Icon name="image" /> {busy ? t('common.working') : t('ux.removeBg')}</button>
      )}
      {m && m.kind !== 'audio' && (
        <label className="row"><span>{t('insp.greenScreen')}</span>
          <input type="checkbox" checked={!!c!.chromaKey} onChange={(e) => useEditor.getState().updateClip(c!.id, (x) => ({ ...x, chromaKey: e.target.checked ? { keyColor: rgba(0, 1, 0), tolerance: 0.25, softness: 0.1 } : undefined }))} />
        </label>
      )}
      {note && <p className="hint">{note}</p>}
      <p className="hint">{t('ux.bgHint')}</p>
    </>
  )
}
