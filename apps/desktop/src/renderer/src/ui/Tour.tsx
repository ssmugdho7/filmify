// The guided tour: a spotlight on one control at a time with a one-line explanation, Back / Next, progress dots,
// "Skip tour" on every step and, where it makes sense, "Try it" on a sample project. Steps come from
// shared/tours/tours.json; finishing or skipping is remembered.
import { useEffect, useState } from 'react'
import { applyZoom, setSpeed, transitionToAll } from '@engine/edit'
import { ruleHooks, insertHook } from '@engine/hooks'
import { addClips, emojiClip, motionClips } from '@engine/stickers'
import { MUSIC_BEDS, soundItem } from '@engine/templates'
import { type TourStep, finishTour, localKV, sampleProject, stepsOf, titleOf } from '@engine/tour'
import { isMainTrack } from '@engine/edit'
import { moduleEnabled, useModules } from '../modules'
import { isWorkspacePage, useEditor, type ToolPanel } from '../store'
import { targetClip } from './EditorPanels'

let sharedPath = ''
void window.api?.info().then((i) => { sharedPath = i.sharedPath }).catch(() => undefined)

/** Starts a tour (or one feature's steps) from anywhere. */
const availableStep = (step: TourStep, disabled: ReturnType<typeof useModules.getState>['disabled']) =>
  isWorkspacePage(step.page) && (step.panel !== 'aiEdit' || moduleEnabled('aiEdit', disabled))

export function startTour(id: string): void {
  const total = stepsOf(id).filter((step) => availableStep(step, useModules.getState().disabled)).length
  if (total) useEditor.setState({ tour: { id, index: 0, total } })
}

/** Editor practice uses a separate project and restores the working session when the tour ends. */
type PracticeSnapshot = Pick<ReturnType<typeof useEditor.getState>,
  'project' | 'path' | 'dirty' | 'undoStack' | 'redoStack' | 'selectedId' | 'selectedClipIds' | 'selectedCaptionId' | 'playhead' | 'panel' | 'pickPoint' | 'pxPerSecond'>
let beforeSample: PracticeSnapshot | null = null

function ensureSample(select: boolean): void {
  const s = useEditor.getState()
  if (!beforeSample) {
    const { project, path, dirty, undoStack, redoStack, selectedId, selectedClipIds, selectedCaptionId, playhead, panel, pickPoint, pxPerSecond } = s
    beforeSample = { project, path, dirty, undoStack, redoStack, selectedId, selectedClipIds, selectedCaptionId, playhead, panel, pickPoint, pxPerSecond }
    const bed = MUSIC_BEDS[0]
    const music = sharedPath && bed ? soundItem(bed, sharedPath, bed.seconds ?? 64) : undefined
    useEditor.setState({
      project: sampleProject(s.lang === 'bn', music), path: null, dirty: false,
      undoStack: [], redoStack: [], selectedId: null, selectedClipIds: [], selectedCaptionId: null, playhead: 1, playing: false, pxPerSecond: 80
    })
  }
  if (select && !useEditor.getState().selectedId) {
    const p = useEditor.getState().project
    const main = p.tracks.find((_, i) => isMainTrack(p, i))
    if (main?.clips[0]) useEditor.getState().select(main.clips[0].id)
  }
}

/** The "Try it" actions, all on the sample project, all undoable. */
const TRY: Record<string, () => void> = {
  play: () => {
    const snapshot = beforeSample
    useEditor.getState().setPlaying(true)
    setTimeout(() => { if (beforeSample === snapshot) useEditor.getState().setPlaying(false) }, 1500)
  },
  split: () => { ensureSample(false); const s = useEditor.getState(); s.seek(2); s.select(null); s.splitAtPlayhead() },
  speed2x: () => { ensureSample(true); const s = useEditor.getState(); const c = targetClip(s.project, s.selectedId, s.playhead); if (c) s.edit((p) => setSpeed(p, c.id, 2)) },
  zoomIn: () => { ensureSample(true); const s = useEditor.getState(); const c = targetClip(s.project, s.selectedId, s.playhead); if (c) s.edit((p) => applyZoom(p, c.id, 'zoomIn', 1.4)) },
  addText: () => useEditor.getState().addText(),
  hook: () => { const s = useEditor.getState(); let id = ''; s.edit((p) => { id = insertHook(p, ruleHooks(s.lang === 'bn' ? 'ভিডিও এডিটিং' : 'video editing', s.lang)[0]) }); s.select(id); s.seek(0.8) },
  emoji: () => { const s = useEditor.getState(); const c = emojiClip('🔥', s.playhead, s.project, 0.7, 0.3); s.edit((p) => { addClips(p, [c]) }) },
  transitionAll: () => { ensureSample(false); useEditor.getState().edit((p) => transitionToAll(p, 'crossfade', 0.5)) },
  motion: () => { const s = useEditor.getState(); const clips = motionClips('subscribe', s.project, s.playhead, s.lang); s.edit((p) => { addClips(p, clips) }) },
  filter: () => { ensureSample(true); const s = useEditor.getState(); const c = targetClip(s.project, s.selectedId, s.playhead); if (c) s.updateClip(c.id, (x) => ({ ...x, color: { ...x.color, filter: 'CIPhotoEffectChrome' } })) },
  aspect: () => { const s = useEditor.getState(); s.setAspect(s.project.aspect === 'portrait9x16' ? 'square1x1' : 'portrait9x16') },
  undo: () => useEditor.getState().undo()
}

export function TourOverlay() {
  const tour = useEditor((s) => s.tour), lang = useEditor((s) => s.lang), t = useEditor((s) => s.t)
  const [box, setBox] = useState<DOMRect | null>(null)
  const [tried, setTried] = useState(false)
  const disabled = useModules((s) => s.disabled)
  const steps = tour ? stepsOf(tour.id).filter((step) => availableStep(step, disabled)) : []
  const step = tour ? steps[tour.index] : undefined
  const end = (result: 'done' | 'skipped') => {
    const cur = useEditor.getState().tour
    if (cur) finishTour(localKV(), cur.id, result)
    const restore = beforeSample
    beforeSample = null
    useEditor.setState({ ...restore, tour: null, playing: false })
  }

  // Get the page ready for the step, then follow the target as the layout changes.
  useEffect(() => {
    if (!step) return
    setTried(false); setBox(null)
    const s = useEditor.getState()
    if (s.page !== step.page) s.setPage(step.page)
    if (step.prepare) ensureSample(step.prepare === 'selectClip')
    if (step.panel) useEditor.getState().setPanel(step.panel as ToolPanel)
    let previous: Element | null = null
    const find = () => {
      const el = document.querySelector(step.target)
      if (el) {
        if (el !== previous) {
          el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
        const next = el.getBoundingClientRect()
        setBox((current) => current && current.x === next.x && current.y === next.y &&
          current.width === next.width && current.height === next.height ? current : next)
      } else {
        setBox(null)
      }
      previous = el
    }
    const timer = setInterval(find, 250)
    const initial = requestAnimationFrame(find)
    return () => { clearInterval(timer); cancelAnimationFrame(initial) }
  }, [tour?.id, tour?.index])

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (useEditor.getState().tour && e.key === 'Escape') { e.stopPropagation(); end('skipped') } }
    window.addEventListener('keydown', k, true)
    return () => window.removeEventListener('keydown', k, true)
  }, [])

  if (!tour || !step) return null
  const go = (i: number) => useEditor.setState({ tour: { ...tour, index: i } })
  const last = tour.index === tour.total - 1
  const W = window.innerWidth, H = window.innerHeight
  const bubbleW = 340
  const place = box ? (box.bottom + 210 < H ? { top: box.bottom + 14 } : box.top > 230 ? { bottom: H - box.top + 14 } : { top: Math.max(12, box.top + 12) }) : { top: H / 2 - 100 }
  const left = box ? Math.min(Math.max(box.left + box.width / 2 - bubbleW / 2, 12), W - bubbleW - 12) : W / 2 - bubbleW / 2
  const title = titleOf(tour.id)

  return (
    <div className="tour" role="dialog" aria-modal="false" aria-label={title ? title[lang] : t('ux.tour')} data-testid="tour">
      {box && <div className="tour-spot" style={{ left: box.left - 6, top: box.top - 6, width: box.width + 12, height: box.height + 12 }} />}
      <div className="tour-bubble" style={{ left, width: bubbleW, ...place }}>
        <div className="tour-head">
          <span className="tour-kicker">{title?.[lang]} · {tour.index + 1}/{tour.total}</span>
          <button className="link" onClick={() => end('skipped')} data-testid="tour-skip">{t('ux.skipTour')}</button>
        </div>
        <h3>{step.title[lang]}</h3>
        <p>{step.text[lang]}</p>
        {step.tryIt && TRY[step.tryIt] && (
          <button className={`try ${tried ? 'done' : ''}`} onClick={() => { ensureSample(false); TRY[step.tryIt!](); setTried(true) }} data-testid="tour-try">
            {tried ? `✓ ${t('ux.tried')}` : `▶ ${t('ux.tryIt')}`}
          </button>
        )}
        <div className="tour-foot">
          <div className="dots" aria-hidden="true">
            {tour.total <= 30 ? Array.from({ length: tour.total }, (_, i) => <span key={i} className={i === tour.index ? 'on' : i < tour.index ? 'past' : ''} />)
              : <progress value={tour.index + 1} max={tour.total} />}
          </div>
          <button disabled={tour.index === 0} onClick={() => go(tour.index - 1)} data-testid="tour-back">{t('ux.back')}</button>
          <button className="primary" autoFocus onClick={() => (last ? end('done') : go(tour.index + 1))} data-testid="tour-next">{last ? t('ux.finish') : t('ux.next')}</button>
        </div>
      </div>
    </div>
  )
}
