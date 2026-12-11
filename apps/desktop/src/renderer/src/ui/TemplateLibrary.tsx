import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { FrameRenderer } from '@engine/render'
import { GRAPHIC_TEMPLATES, PROJECT_TEMPLATES, graphicClips } from '@engine/templateLibrary'
import { ASPECTS, canvasSize, contentKind, newProject, projectDuration, type Project, type ShapeLayer, type TextLayer } from '@engine/model'
import { addOverlayClip } from '@engine/edit'
import { openDraft } from '../actions'
import { useEditor } from '../store'
import type { MotionSettings } from '../../../assetTypes'
import { MotionLibrary, MotionPreview } from './MotionLibrary'
import './template-library.css'

const AudioAssetLibrary = lazy(() => import('./AudioAssetLibrary').then((module) => ({ default: module.AudioAssetLibrary })))
const ShowcaseLibrary = lazy(() => import('./ShowcaseLibrary').then((module) => ({ default: module.ShowcaseLibrary })))
const SkillLibrary = lazy(() => import('./SkillLibrary').then((module) => ({ default: module.SkillLibrary })))
const TABS = ['projects', 'graphics', 'motion', 'audio', 'showcase', 'skills'] as const
type CatalogTab = (typeof TABS)[number]

const FORMATS = ['all', 'portrait9x16', 'landscape16x9'] as const
const GROUPS = ['all', 'explainer', 'story', 'business', 'series'] as const

export type TemplatePreviewState = { title: string; animate: boolean } & ({ project: Project } | { motion: MotionSettings })

export function TemplatePreview(preview: TemplatePreviewState) {
  return 'motion' in preview ? <MotionPreview {...preview} /> : <ProjectTemplatePreview {...preview} />
}

type Template = (typeof PROJECT_TEMPLATES)[number] | (typeof GRAPHIC_TEMPLATES)[number]

function templateProject(entry: Template, lang: 'en' | 'bn', aspect: Project['aspect'], customSize: Project['customSize']) {
  if ('make' in entry) return entry.make(lang)
  const project = newProject()
  project.aspect = aspect
  project.customSize = customSize
  project.background = { r: 0.13, g: 0.16, b: 0.21, a: 1 }
  graphicClips(entry, project, 0, lang).forEach((clip) => addOverlayClip(project, clip))
  return project
}

const TemplateThumbnail = memo(function TemplateThumbnail({ entry, lang, aspect, customSize }: {
  entry: Template; lang: 'en' | 'bn'; aspect: Project['aspect']; customSize: Project['customSize']
}) {
  const project = useMemo(() => templateProject(entry, lang, aspect, customSize), [entry, lang, aspect, customSize])
  return <span className="asset-thumb asset-thumb-template" aria-hidden="true">
    <ProjectTemplatePreview project={project} title={entry.title[lang]} animate={false} thumbnail />
  </span>
})

function ProjectTemplatePreview({ project, title, animate, thumbnail = false }: Extract<TemplatePreviewState, { project: Project }> & { thumbnail?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const node = canvas.current
    if (!node) return
    const { width, height } = canvasSize(project)
    const scale = Math.min(1, (thumbnail ? 240 : 960) / Math.max(width, height))
    const preview = structuredClone(project)
    preview.customSize = { width: Math.round(width * scale), height: Math.round(height * scale) }
    for (const track of preview.tracks) {
      for (const clip of track.clips) {
        if ('text' in clip.content) {
          const text: TextLayer = clip.content.text._0
          text.fontSize *= scale
          text.strokeWidth *= scale
        }
        if ('shape' in clip.content) {
          const shape: ShapeLayer = clip.content.shape._0
          shape.size.width *= scale
          shape.size.height *= scale
          shape.strokeWidth *= scale
        }
      }
    }
    const renderer = new FrameRenderer(preview)
    node.width = renderer.width
    node.height = renderer.height
    const target = node.getContext('2d')!
    const started = performance.now()
    let timer = 0
    const draw = () => {
      const seconds = animate ? ((performance.now() - started) / 1000) % projectDuration(project) : 1.15
      renderer.render(target, seconds)
      // A single small preview is enough. Full rendering resumes after the template is inserted.
      if (animate) timer = window.setTimeout(draw, 1000 / 15)
    }
    draw()
    return () => clearTimeout(timer)
  }, [project, animate, thumbnail])
  return <canvas ref={canvas} role="img" aria-label={title} data-testid={thumbnail ? 'template-thumbnail-canvas' : 'template-preview-canvas'} />
}

export function TemplateLibrary({ onPreview, initialTab = 'projects' }: { onPreview: (preview: TemplatePreviewState | null) => void; initialTab?: CatalogTab }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const aspect = useEditor((s) => s.project.aspect), custom = useEditor((s) => s.project.customSize)
  const [tab, setTab] = useState<CatalogTab>(initialTab)
  const [initialMotion, setInitialMotion] = useState<string>()
  const [format, setFormat] = useState<(typeof FORMATS)[number]>('all')
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('all')
  const [id, setId] = useState('')
  const [hovered, setHovered] = useState('')
  const [animate, setAnimate] = useState(false)
  const selection = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const library = tab !== 'projects' && tab !== 'graphics' ? [] : tab === 'graphics' ? GRAPHIC_TEMPLATES : PROJECT_TEMPLATES.filter((entry) =>
    (format === 'all' || entry.aspect === format) && (group === 'all' || entry.group === group))
  const selected = id ? library.find((entry) => entry.id === id) : undefined
  const previewEntry = selected ?? library.find((entry) => entry.id === hovered)
  const preview = useMemo(() => previewEntry ? templateProject(previewEntry, lang, aspect, custom) : null,
    [previewEntry, lang, aspect, custom])
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const stopHover = () => {
    clearTimeout(hoverTimer.current)
    setHovered('')
  }
  const previewItem = (entryID: string) => {
    clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => {
      if (!useEditor.getState().playing) setHovered(entryID)
    }, 140)
  }

  useEffect(() => {
    if (!selected) return
    selection.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  useEffect(() => {
    onPreview(preview && previewEntry ? { project: preview, title: previewEntry.title[lang], animate: !!selected && animate } : null)
  }, [onPreview, preview, previewEntry, selected, lang, animate])
  useEffect(() => () => { clearTimeout(hoverTimer.current); onPreview(null) }, [onPreview])

  const useTemplate = async () => {
    if (!selected || busy) return
    if ('make' in selected) {
      setBusy(true)
      try {
        if (!await openDraft(selected.make(lang))) return
        const s = useEditor.getState()
        s.select(s.project.tracks[0]?.clips[0]?.id ?? null)
        s.setPanel(null)
      } finally { setBusy(false) }
      return
    }
    const s = useEditor.getState()
    const clips = graphicClips(selected, s.project, s.playhead, lang)
    s.edit((project) => clips.forEach((clip) => addOverlayClip(project, clip)))
    s.select(clips.find((clip) => contentKind(clip.content) === 'text')?.id ?? null)
    s.setPlaying(false)
    setAnimate(false)
  }

  return <div className="template-library" data-testid="template-library">
    <div className="template-tabs" role="group" aria-label={t('library.type')}>
      {TABS.map((name) => <button key={name} type="button" aria-pressed={tab === name}
        data-testid={`library-${name}`} onClick={() => { stopHover(); onPreview(null); setTab(name); setId(''); setAnimate(false); setInitialMotion(undefined) }}>{name === 'skills' ? (lang === 'bn' ? 'স্কিলস' : 'Skills') : t(`library.${name}`)}</button>)}
    </div>
    {tab === 'motion' && <MotionLibrary initial={initialMotion} onPreview={onPreview} />}
    {tab === 'audio' && <Suspense fallback={<p role="status">{t('common.working')}</p>}><AudioAssetLibrary /></Suspense>}
    {tab === 'skills' && <Suspense fallback={<p role="status">{t('common.working')}</p>}>
      <SkillLibrary useMotion={(motion) => { setInitialMotion(motion); setTab('motion') }} />
    </Suspense>}
    {tab === 'showcase' && <Suspense fallback={<p role="status">{t('common.working')}</p>}>
      <ShowcaseLibrary useMotion={(motion) => { setInitialMotion(motion); setTab('motion') }} />
    </Suspense>}
    {tab === 'projects' && <div className="template-filters">
      <label><span>{t('common.aspect')}</span><select value={format} onChange={(e) => { stopHover(); setFormat(e.target.value as typeof format); setId(''); setAnimate(false) }} data-testid="template-format">
        {FORMATS.map((name) => <option value={name} key={name}>{name === 'all' ? t('library.allFormats') : ASPECTS[name].label}</option>)}
      </select></label>
      <label><span>{t('library.purpose')}</span><select value={group} onChange={(e) => { stopHover(); setGroup(e.target.value as typeof group); setId(''); setAnimate(false) }} data-testid="template-group">
        {GROUPS.map((name) => <option value={name} key={name}>{t(`library.group.${name}`)}</option>)}
      </select></label>
    </div>}
    {selected && preview && <div className="template-selection" ref={selection}>
      <button className="link" type="button" onClick={() => { setAnimate(false); setId('') }}>{t('library.back')}</button>
      <section className="template-details" data-testid="template-details" aria-label={selected.title[lang]}>
        <div className="asset-thumb-detail">
          <TemplateThumbnail entry={selected} lang={lang} aspect={aspect} customSize={custom} />
        </div>
        <div className="template-copy">
          <strong>{selected.title[lang]}</strong>
          <p className="hint">{selected.description[lang]}</p>
          <div className="pair">
            <button type="button" onClick={() => setAnimate(!animate)} aria-pressed={animate} data-testid="template-play">{t(animate ? 'desk.pause' : 'desk.play')}</button>
            <button type="button" className="primary" disabled={busy} onClick={() => void useTemplate()} data-testid="template-use">
              {t('make' in selected ? 'library.useProject' : 'library.addGraphic')}
            </button>
          </div>
          {'make' in selected && <span className="hint">{t('library.sample')}</span>}
        </div>
      </section>
    </div>}
    {(tab === 'projects' || tab === 'graphics') && !selected && (library.length ? <ul className="template-catalog template-gallery">
      {library.map((entry) => <li key={entry.id}>
        <button type="button" onClick={() => { stopHover(); setId(entry.id); setAnimate(false) }}
          onMouseEnter={() => previewItem(entry.id)}
          onMouseLeave={(e) => { if (!e.currentTarget.matches(':focus-visible')) stopHover() }}
          onFocus={() => previewItem(entry.id)} onBlur={stopHover}
          data-testid={`template-${entry.id}`}>
          <TemplateThumbnail entry={entry} lang={lang} aspect={aspect} customSize={custom} />
          <span><strong>{entry.title[lang]}</strong>{'make' in entry && <small>{entry.aspect === 'portrait9x16' ? '9:16' : '16:9'} · {t(`library.group.${entry.group}`)}</small>}</span>
        </button>
      </li>)}
    </ul> : <p className="hint">{t('library.noMatches')}</p>)}
  </div>
}
