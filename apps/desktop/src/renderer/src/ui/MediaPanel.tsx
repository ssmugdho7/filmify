import { useEffect, useState } from 'react'
import { mediaName, type RGBA } from '@engine/model'
import { cssFont } from '@engine/fonts'
import { MUSIC_BEDS, REELS_TEMPLATES, SOUND_EFFECTS, TEXT_PRESETS, presetClip, soundItem, type Sound } from '@engine/templates'
import { mediaURL } from '@engine/media'
import { useEditor } from '../store'
import { importMedia } from '../actions'

export const formatTime = (s: number) => {
  const m = Math.floor(s / 60), sec = s - m * 60
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`
}

export function MediaPanel() {
  const t = useEditor((s) => s.t)
  const [tab, setTab] = useState<'media' | 'text' | 'reels' | 'sounds'>('media')
  return (
    <aside className="panel media-panel">
      <nav className="tabs" role="tablist">
        {(['media', 'text', 'reels', 'sounds'] as const).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)} data-testid={`tab-${k}`}>
            {t({ media: 'desk.media', text: 'tool.text', reels: 'desk.reels', sounds: 'desk.sounds' }[k])}
          </button>
        ))}
      </nav>
      {tab === 'media' && <MediaList />}
      {tab === 'text' && <TextPresets />}
      {tab === 'reels' && <ReelsList />}
      {tab === 'sounds' && <SoundList />}
    </aside>
  )
}

function MediaList() {
  const { project, t, addMediaToTimeline, importFiles } = useEditor()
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
      <div className="panel-head">
        <h2>{t('desk.media')}</h2>
        <button onClick={() => importMedia()}>+ {t('desk.import')}</button>
      </div>
      {project.media.length === 0 && <p className="hint">{t('desk.noMedia')}</p>}
      <ul className="media-list">
        {project.media.map((m) => (
          <li key={m.id} draggable onDragStart={(e) => e.dataTransfer.setData('application/x-chalchitra-media', m.id)} title={mediaName(m)}>
            <div className={`thumb ${m.kind}`}>
              {m.kind === 'image' && <img src={mediaURL(m)} alt="" loading="lazy" />}
              {m.kind === 'video' && <video src={`${mediaURL(m)}#t=0.5`} preload="metadata" muted />}
              {m.kind === 'audio' && <span aria-hidden>♪</span>}
            </div>
            <div className="meta">
              <span className="name">{mediaName(m)}</span>
              <span className="dur">{m.kind === 'image' ? '' : formatTime(m.duration)}</span>
            </div>
            <button className="add" aria-label={t('desk.addToTimeline')} title={t('desk.addToTimeline')} onClick={() => addMediaToTimeline(m)}>+</button>
          </li>
        ))}
      </ul>
    </div>
  )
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
      <p className="hint">{t('desk.reelsHint')}</p>
      <ul className="template-list">
        {REELS_TEMPLATES.map((r) => (
          <li key={r.id}>
            <button onClick={() => useEditor.getState().edit(() => r.make(lang === 'bn'))} data-testid={`reels-${r.id}`}>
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
