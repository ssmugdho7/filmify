import { useEffect, useMemo, useRef, useState } from 'react'
import { mediaName, type MediaItem, type RGBA } from '@engine/model'
import { mediaURL } from '@engine/media'
import { selectedRange } from '@engine/selection'
import { cssFont } from '@engine/fonts'
import { MUSIC_BEDS, REELS_TEMPLATES, SOUND_EFFECTS, TEXT_PRESETS, presetClip, soundItem, type Sound } from '@engine/templates'
import { useEditor } from '../store'
import { importMedia, openDraft } from '../actions'
import { MediaArtwork } from './MediaArtwork'
import { Icon } from './Icons'

export const formatTime = (s: number) => {
  const m = Math.floor(s / 60), sec = s - m * 60
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`
}

export function MediaPanel() {
  const lang = useEditor((s) => s.lang), t = useEditor((s) => s.t), panel = useEditor((s) => s.panel)
  const open = (next: 'templates' | 'skills') => {
    const s = useEditor.getState()
    s.setPlaying(false)
    s.setPanel(panel === next ? null : next)
  }
  return (
    <aside className="panel media-panel" aria-label={t('desk.media')}>
      <div className="media-panel-actions">
        <button onClick={() => void importMedia()} data-testid="media-import"><Icon name="plus" size={15} /> {t('desk.import')}</button>
        <button onClick={() => open('templates')} aria-pressed={panel === 'templates'} data-testid="media-open-templates"><Icon name="canvas" size={15} /> {lang === 'bn' ? 'অ্যাসেট' : 'Assets'}</button>
        <button onClick={() => open('skills')} aria-pressed={panel === 'skills'} data-testid="media-open-skills"><Icon name="sparkle" size={15} /> {lang === 'bn' ? 'স্কিলস' : 'Skills'}</button>
      </div>
      <MediaList />
    </aside>
  )
}

function MediaList() {
  const media = useEditor((s) => s.project.media)
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const { addBinMedia, removeBinMedia, importFiles } = useEditor.getState()
  const projectPath = useEditor((s) => s.path)
  const [selection, setSelection] = useState<string[]>([])
  const anchor = useRef<string>(undefined)
  const [source, setSource] = useState<MediaItem>()
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('all')
  const [sort, setSort] = useState('recent')
  const [limit, setLimit] = useState(36)
  useEffect(() => { setSelection([]); anchor.current = undefined }, [projectPath])
  const available = useMemo(() => media.filter((item) => !item.hiddenFromBin), [media])
  const term = query.trim().toLocaleLowerCase()
  const items = useMemo(() => {
    const matches = [...new Map(available.map((item) => [item.id, item])).values()]
      .filter((item) => (kind === 'all' || item.kind === kind) && mediaName(item).toLocaleLowerCase().includes(term))
    return sort === 'name' ? matches.sort((a, b) => mediaName(a).localeCompare(mediaName(b), undefined, { numeric: true })) : matches.reverse()
  }, [available, kind, term, sort])
  const visible = items.slice(0, limit)
  const selected = selection.filter((id) => visible.some((item) => item.id === id))
  const active = selected.length === 1 ? items.find((item) => item.id === selected[0]) : undefined
  const select = (id: string, event: React.MouseEvent) => {
    if (event.shiftKey) setSelection(selectedRange(visible.map((item) => item.id), anchor.current, id))
    else {
      anchor.current = id
      const toggle = event.ctrlKey || event.metaKey
      setSelection(!toggle ? [id] : selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])
    }
  }
  const preview = (item: MediaItem) => { useEditor.getState().setPlaying(false); setSource(item) }
  return (
    <div
      className="tab-body"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
      onDrop={(e) => {
        e.preventDefault()
        const paths = [...e.dataTransfer.files].map((f) => window.api.pathForFile(f)).filter(Boolean)
        if (paths.length) importFiles(paths)
      }}
    >
      <div className="media-filters">
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(36) }}
          aria-label={t('studio.searchMedia')} placeholder={t('studio.searchMedia')} data-testid="media-search" />
        <select value={kind} onChange={(e) => { setKind(e.target.value); setLimit(36) }} aria-label={t('studio.mediaType')} data-testid="media-kind">
          {['all', 'video', 'image', 'audio'].map((value) => <option key={value} value={value}>{t(`studio.media.${value}`)}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={t('studio.sortMedia')}>
          <option value="recent">{t('studio.recent')}</option><option value="name">{t('studio.name')}</option>
        </select>
      </div>
      {items.length === 0 && <p className="hint">{t(available.length ? 'studio.noMediaMatches' : 'desk.noMedia')}</p>}
      {selected.length > 0 && <div className="media-selection" role="group" aria-label={t('desk.media')} data-testid="media-actions">
        <p className="media-selection-label" role="status" title={active && mediaName(active)}>
          {active ? mediaName(active) : t('ux.mediaSelected').replace('%d', String(selected.length))}
        </p>
        <button className="primary" onClick={() => addBinMedia(selected)} data-testid="media-add">
          <Icon name="plus" size={14} /> {t('desk.addToTimeline')}
        </button>
        {active && <button type="button" onClick={() => preview(active)} data-testid="media-preview">
          <Icon name={active.kind === 'image' ? 'image' : 'scissors'} size={14} /> {t(active.kind === 'image' ? 'ux.previewMedia' : 'ux.previewTrim')}
        </button>}
        <button type="button" title={t('ux.removeBinMediaHint')} data-testid="media-remove" onClick={() => {
          if (removeBinMedia(selected)) setSelection([])
        }}><Icon name="trash" size={14} /> {t('ux.removeBinMedia')}</button>
      </div>}
      <ul className="media-grid">
        {visible.map((m) => (
          <li key={m.id} draggable onDragStart={(e) => e.dataTransfer.setData('application/x-chalchitra-media', m.id)}>
            <button className="media-card" aria-label={mediaName(m)} title={mediaName(m)} aria-pressed={selected.includes(m.id)}
              onClick={(event) => select(m.id, event)}
              onContextMenu={(event) => { event.preventDefault(); event.currentTarget.focus(); setSelection([m.id]); anchor.current = m.id }}
              data-testid="media-card">
              <span className="media-card-preview">
                <MediaArtwork media={m} />
                {m.kind !== 'image' && <span className="media-card-time">{formatTime(m.duration)}</span>}
              </span>
              <span className="media-card-title">{mediaName(m)}</span>
            </button>
            {m.kind !== 'image' && <button className="open-source icon-btn" data-testid="media-source"
              aria-label={`${lang === 'bn' ? 'সোর্স ট্রিম' : 'Trim source'} · ${mediaName(m)}`}
              title={lang === 'bn' ? 'সোর্স ট্রিম' : 'Trim source'}
              onClick={() => preview(m)}><Icon name="scissors" size={14} /></button>}
          </li>
        ))}
      </ul>
      {items.length > limit && <button onClick={() => setLimit((n) => n + 36)}>{t('studio.moreMedia')}</button>}
      {source && <SourceMonitor media={source} close={() => setSource(undefined)} />}
    </div>
  )
}

function SourceMonitor({ media, close }: { media: MediaItem; close: () => void }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const player = useRef<HTMLMediaElement | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(media.duration)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const locked = useEditor((s) => !!s.project.tracks.find((track) => track.kind === (media.kind === 'audio' ? 'audio' : 'visual'))?.isLocked)
  useEffect(() => { modal.current?.showModal() }, [])
  const label = lang === 'bn'
    ? { markIn: 'ইন মার্ক করুন', markOut: 'আউট মার্ক করুন', insert: 'প্লেহেডে যোগ করুন', range: 'সোর্স রেঞ্জ', error: 'সোর্স প্রিভিউ লোড করা যায়নি।' }
    : { markIn: 'Mark In', markOut: 'Mark Out', insert: 'Insert at playhead', range: 'Source range', error: 'The source preview could not load.' }
  const mark = (which: 'in' | 'out') => {
    if (!player.current) return
    const current = Math.min(media.duration, Math.max(0, player.current.currentTime))
    if (which === 'in') setStart(current)
    else setEnd(current)
  }
  const insert = () => {
    const s = useEditor.getState()
    if (s.addMediaToTimeline(media, s.playhead, undefined, { in: start, out: end })) close()
  }
  const sourceProps = {
    src: mediaURL(media), controls: true, preload: 'metadata',
    onLoadedMetadata: () => setReady(true), onError: () => { setError(true); setReady(false) },
    ref: (node: HTMLMediaElement | null) => { player.current = node }
  }
  return <dialog className="source-monitor modal" ref={modal} aria-label={media.kind === 'image' ? t('ux.previewMedia') : label.range} data-testid="source-monitor"
    onCancel={(e) => { e.preventDefault(); close() }} onKeyDown={(e) => e.stopPropagation()}>
    <header><h2>{mediaName(media)}</h2><button onClick={close} aria-label={t('common.close')}><Icon name="close" size={15} /></button></header>
    {media.kind === 'audio' ? <audio {...sourceProps} /> : <video {...sourceProps} playsInline />}
    {media.kind !== 'image' && (error || locked) && <p role="alert">{error ? label.error : t('studio.lockedTrack')}</p>}
    {media.kind !== 'image' && <div className="source-controls">
      <button disabled={!ready} onClick={() => mark('in')} data-testid="source-in">{label.markIn}</button>
      <button disabled={!ready} onClick={() => mark('out')} data-testid="source-out">{label.markOut}</button>
      <output aria-label={label.range}>{start.toFixed(2)} → {end.toFixed(2)} s</output>
      <button className="primary" disabled={!ready || locked || end - start < 0.05} onClick={insert} data-testid="source-insert">{label.insert}</button>
    </div>}
  </dialog>
}

const css = (c: RGBA | null | undefined) => (c ? `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})` : undefined)

export function TextPresets() {
  const { t, lang, addLayer, playhead } = useEditor()
  return (
    <div className="tab-body">
      <p className="hint">{t('desk.presetHint')}</p>
      <div className="preset-grid">
        {TEXT_PRESETS.map((p) => (
          <button key={p.id} className="preset" onClick={() => addLayer(presetClip(p, playhead, lang === 'bn'))} data-testid={`preset-${p.id}`}>
            <span style={{
              font: cssFont(p.bold ? 'Hind Siliguri Bold' : 'Hind Siliguri', 15), color: css(p.color), background: css(p.box),
              textShadow: p.stroke ? [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1.5], [0, -1.5], [1.5, 0], [-1.5, 0]].map(([x, y]) => `${x}px ${y}px 0 ${css(p.stroke)}`).join(',') : undefined, padding: p.box ? '2px 6px' : 0, borderRadius: 4
            }}>{lang === 'bn' ? p.text.bn : p.text.en}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function ReelsList() {
  const { t, lang } = useEditor()
  return (
    <div className="tab-body">
      <button className="wide-btn" onClick={() => useEditor.getState().setPanel('templates')} data-testid="media-open-templates">{t('library.browse')}</button>
      <p className="hint">{t('desk.reelsHint')}</p>
      <ul className="template-list">
        {REELS_TEMPLATES.map((r) => (
          <li key={r.id}>
            <button onClick={() => void openDraft(r.make(lang === 'bn'))} data-testid={`reels-${r.id}`}>
              <span className="tpl-thumb" aria-hidden>9:16</span>{t(r.titleKey)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

let sharedPath = ''
export function SoundList() {
  const { t, addSound } = useEditor()
  const [ready, setReady] = useState(!!sharedPath)
  const [playing, setPlaying] = useState<HTMLAudioElement | null>(null)
  useEffect(() => { if (!sharedPath) window.api.info().then((i) => { sharedPath = i.sharedPath; setReady(true) }) }, [])
  useEffect(() => () => playing?.pause(), [playing])
  const preview = (s: Sound) => { playing?.pause(); const a = new Audio(`media://shared/${s.file}`); void a.play(); setPlaying(a) }
  const add = async (s: Sound, music: boolean) => {
    const a = new Audio(`media://shared/${s.file}`)
    const duration = s.seconds ?? await new Promise<number>((r) => { a.onloadedmetadata = () => r(a.duration); a.onerror = () => r(1) })
    addSound(soundItem(s, sharedPath, duration), music)
  }
  const row = (s: Sound, music: boolean) => (
    <li key={s.id}>
      <button className="play-mini" onClick={() => preview(s)} aria-label={t('desk.play')}>▶</button>
      <span className="name">{music ? t(`desk.music.${s.id}`) : t(s.titleKey ?? s.id)}</span>
      <button className="add" disabled={!ready} onClick={() => add(s, music)} aria-label={t('desk.addToTimeline')} title={t('desk.addToTimeline')} data-testid={`sound-${s.id}`}>+</button>
    </li>
  )
  return (
    <div className="tab-body">
      <h3>{t('desk.musicBeds')}</h3>
      <ul className="sound-list">{MUSIC_BEDS.map((s) => row(s, true))}</ul>
      <h3>{t('sfx.title')}</h3>
      <p className="hint">{t('desk.sfxHint')}</p>
      <ul className="sound-list">{SOUND_EFFECTS.map((s) => row(s, false))}</ul>
    </div>
  )
}
