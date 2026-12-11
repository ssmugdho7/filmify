import { useEffect, useMemo, useRef, useState } from 'react'
import type { MotionAspect, MotionAsset, MotionKind, MotionSettings } from '../../../assetTypes'
import { addOverlayClip } from '@engine/edit'
import { MOTION_ASSETS, MOTION_GROUPS, motionDefaults, motionRows, motionTitle, renderMotionAsset, usesRows } from '@engine/motionAssets'
import { ASPECTS, mediaContent, newClip, pathToFileURL, uuid } from '@engine/model'
import { useEditor } from '../store'
import { CatalogResults, FavoriteButton, MotionThumbnail, useAssetFavorites } from './AssetCatalog'
import type { TemplatePreviewState } from './TemplateLibrary'

export function MotionPreview({ motion, title, animate }: Extract<TemplatePreviewState, { motion: MotionSettings }>) {
  const t = useEditor((s) => s.t)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true, objectUrl: string | undefined, timeout: ReturnType<typeof setTimeout> | undefined
    let token: string | undefined
    setError('')
    setUrl('')
    const render = async () => {
      try {
        const active = await window.api.motionOpen(motion, true)
        token = active.token
        if (!live) return
        const start = performance.now()
        const draw = async () => {
          const stillTime = motion.id.startsWith('scene.') || motion.id.startsWith('transition.') ? motion.seconds * .48 : 1.3
          const seconds = animate ? (performance.now() - start) / 1000 % motion.seconds : stillTime
          const bytes = await window.api.motionFrame(active.token, seconds)
          if (!live) return
          if (objectUrl) URL.revokeObjectURL(objectUrl)
          objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }))
          setUrl(objectUrl)
          if (animate) timeout = setTimeout(() => { void draw().catch(fail) }, 80)
        }
        await draw()
      } catch (error) { fail(error) }
      finally { if (!animate || !live) await close() }
    }
    const close = async () => {
      const closing = token
      token = undefined
      if (closing) await window.api.motionClose(closing).catch(() => undefined)
    }
    const fail = (error: unknown) => {
      if (live) setError(String((error as Error).message ?? error))
      void close()
    }
    void render()
    return () => {
      live = false
      clearTimeout(timeout)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      void close()
    }
  }, [motion, animate])
  if (error) return <p className="error" role="alert">{error}</p>
  return url ? <img className="motion-preview-image" src={url} alt={title} data-testid="motion-preview-image" />
    : <p className="hint" role="status">{t('asset.preparing')}</p>
}

export function MotionLibrary({ onPreview, initial }: { onPreview: (p: TemplatePreviewState | null) => void; initial?: string }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const aspect = useEditor((s) => s.project.aspect)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<'all' | MotionKind>('all')
  const [only, setOnly] = useState(false)
  const [entry, setEntry] = useState(() => MOTION_ASSETS.find((item) => item.id === initial))
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [rows, setRows] = useState('')
  const [accent, setAccent] = useState('#ed9a55')
  const [motionAspect, setMotionAspect] = useState<MotionAspect>(() => aspect === 'portrait9x16' || aspect === 'square1x1' ? aspect : 'landscape16x9')
  const [transparent, setTransparent] = useState(() => entry ? motionDefaults(entry).transparent : false)
  const [seconds, setSeconds] = useState(() => entry ? motionDefaults(entry).seconds : 5)
  const [animate, setAnimate] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const render = useRef<AbortController | null>(null)
  const { saved, toggle } = useAssetFavorites()

  const items = useMemo(() => {
    const term = query.trim().toLowerCase()
    return MOTION_ASSETS.filter((item) => (group === 'all' || item.cat === group) && (!only || saved.includes(item.id))
      && (!term || [item.id, item.name, motionTitle(item), t(`asset.motion.${item.cat}`), ...(item.tags ?? [])].join(' ').toLowerCase().includes(term)))
  }, [group, query, only, saved, t, lang])

  const settings = useMemo<MotionSettings | null>(() => entry ? {
    ...motionDefaults(entry), id: entry.id, lang, title: title.trim(), detail: detail.trim(),
    rows: motionRows(rows), transparent, aspect: motionAspect, accent, seconds
  } : null, [entry, lang, title, detail, rows, transparent, motionAspect, accent, seconds])

  useEffect(() => {
    if (!settings || !entry || progress !== null) { onPreview(null); return }
    const delay = setTimeout(() => onPreview({ motion: settings, title: motionTitle(entry), animate }), 120)
    return () => clearTimeout(delay)
  }, [onPreview, settings, entry, animate, progress === null])
  useEffect(() => () => { onPreview(null); render.current?.abort() }, [onPreview])

  const select = (item: MotionAsset) => {
    setEntry(item); setError(''); setAnimate(false)
    setTitle(''); setDetail(''); setRows('')
    const defaults = motionDefaults(item)
    setTransparent(defaults.transparent); setSeconds(defaults.seconds)
  }

  const insert = async () => {
    if (!settings || !entry || render.current) return
    const { project, playhead } = useEditor.getState()
    const operation = new AbortController()
    render.current = operation
    setError(''); setAnimate(false); setProgress(0)
    try {
      const path = await renderMotionAsset(settings, operation.signal, setProgress)
      const s = useEditor.getState()
      if (s.project !== project) throw new Error(t('asset.projectChanged'))
      const media = { id: uuid(), kind: 'video' as const, url: pathToFileURL(path), duration: settings.seconds, label: motionTitle(entry) }
      const clip = newClip(mediaContent(media.id), playhead, media.duration)
      s.edit((draft) => { draft.media.push(media); addOverlayClip(draft, clip) })
      s.select(clip.id); s.setPlaying(false); s.setPanel(null)
    } catch (value) {
      if (!operation.signal.aborted) setError(String((value as Error).message ?? value))
    } finally { render.current = null; setProgress(null) }
  }

  return <section className="asset-catalog" aria-label={t('asset.motion')}>
    {entry && settings ? <>
      <div className="asset-bar"><button className="link" disabled={progress !== null} onClick={() => { setEntry(undefined); onPreview(null) }}>{t('library.back')}</button>
        <FavoriteButton checked={saved.includes(entry.id)} change={() => toggle(entry.id)} /></div>
      <h3>{motionTitle(entry)}</h3>
      <div className="asset-thumb-detail"><MotionThumbnail id={entry.id} /></div>
      <fieldset className="asset-inputs" disabled={progress !== null}>
        <label>{t('explainer.headline')}<input maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} data-testid="motion-title" /></label>
        <label>{t('asset.detail')}<input maxLength={160} value={detail} onChange={(e) => setDetail(e.target.value)} /></label>
        {usesRows(entry.cat) && <label>{t('asset.rows')}<textarea rows={3} value={rows} maxLength={500} placeholder={'Draft,28\nReview,45\nLaunch,64'}
          onChange={(e) => setRows(e.target.value)} data-testid="motion-rows" /></label>}
        <div className="asset-bar">
          <label>{t('asset.aspect')}<select value={motionAspect} onChange={(e) => setMotionAspect(e.target.value as MotionAspect)}>
            {(['landscape16x9', 'portrait9x16', 'square1x1'] as const).map((ratio) => <option key={ratio} value={ratio}>{ASPECTS[ratio].label}</option>)}
          </select></label>
          <label>{t('asset.accent')}<input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} /></label>
        </div>
        <label>{t('asset.duration')}<select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
          {[2, 3, 4, 5, 6, 7, 8].map((value) => <option key={value} value={value}>{value}s</option>)}
        </select></label>
        <label className="inline"><input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> {t('asset.transparent')}</label>
      </fieldset>
      <p className="hint">{t('asset.motionHelp')}</p>
      {progress === null ? <div className="asset-bar">
        <button onClick={() => setAnimate(!animate)} aria-pressed={animate}>{t(animate ? 'desk.pause' : 'desk.play')}</button>
        <button className="primary" onClick={() => void insert()} data-testid="motion-insert">{t('desk.addToTimeline')}</button>
      </div> : <div className="asset-bar"><progress aria-label={t('asset.preparing')} value={progress} max={1} />
        <button onClick={() => render.current?.abort()}>{t('asset.cancel')}</button></div>}
      {error && <p className="error" role="alert">{error}</p>}
    </> : <>
      <input type="search" aria-label={t('asset.search')} placeholder={t('asset.search')} value={query}
        onChange={(e) => setQuery(e.target.value)} data-testid="motion-search" />
      <div className="asset-bar">
        <select aria-label={t('library.type')} value={group} onChange={(e) => setGroup(e.target.value as 'all' | MotionKind)}>
          <option value="all">{t('asset.all')}</option>
          {MOTION_GROUPS.map((id) => <option key={id} value={id}>{t(`asset.motion.${id}`)}</option>)}
        </select>
        <button type="button" aria-pressed={only} onClick={() => setOnly(!only)}>{t('asset.favorites')}</button>
      </div>
      <CatalogResults entries={items} reset={`${group}:${only}:${query}`} render={(item) => <li key={item.id} className="asset-result">
        <button className="asset-entry" onClick={() => select(item)} data-testid={`motion-${item.id}`}>
          <MotionThumbnail id={item.id} />
          <span><strong>{motionTitle(item)}</strong><small>{t(`asset.motion.${item.cat}`)}</small></span>
        </button>
        <FavoriteButton checked={saved.includes(item.id)} change={() => toggle(item.id)} />
      </li>} />
    </>}
  </section>
}
