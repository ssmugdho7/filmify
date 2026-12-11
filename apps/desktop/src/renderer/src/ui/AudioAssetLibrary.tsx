import { useEffect, useMemo, useRef, useState } from 'react'
import audio from '@shared/catalogs/openfilm-audio.json'
import type { OpenFilmAudio } from '../../../assetTypes'
import { mediaContent, newClip, newTrack, pathToFileURL, uuid } from '@engine/model'
import { mediaURL, probeMedia } from '@engine/media'
import { useEditor } from '../store'
import { CatalogResults, FavoriteButton, useAssetFavorites } from './AssetCatalog'
import { Icon } from './Icons'

const items: OpenFilmAudio[] = audio.entries
const bundled = new Set(audio.starter)

const packIcons: Record<string, string> = {
  'music-everyday': 'music', 'music-film': 'play', 'sounds-editing': 'scissors',
  'sounds-foley': 'mic', 'sounds-nature': 'landscape'
}

function AudioThumbnail({ item }: { item: OpenFilmAudio }) {
  return <span aria-hidden="true" className="asset-thumb audio-thumb" data-pack={item.pack} data-testid="audio-thumbnail">
    <Icon name={packIcons[item.pack] ?? 'audio'} size={22} />
  </span>
}

export function AudioAssetLibrary() {
  const t = useEditor((s) => s.t)
  const [group, setGroup] = useState('all')
  const [section, setSection] = useState('')
  const [query, setQuery] = useState('')
  const [only, setOnly] = useState(false)
  const [starterOnly, setStarterOnly] = useState(false)
  const [selected, setSelected] = useState<OpenFilmAudio>()
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [added, setAdded] = useState('')
  const operation = useRef(0)
  const { saved, toggle } = useAssetFavorites()
  useEffect(() => () => { operation.current++ }, [])
  const sections = useMemo(() => [...new Set(items.filter((item) => group === 'all' || item.pack === group)
    .map((item) => item.section))].sort(), [group])
  const matching = useMemo(() => {
    const term = query.toLowerCase().trim()
    return items.filter((item) => (group === 'all' || item.pack === group) && (!section || item.section === section) &&
      (!only || saved.includes(item.id)) && (!starterOnly || bundled.has(item.id)) &&
      (!term || [item.name, item.section, ...item.tags].join(' ').toLowerCase().includes(term)))
  }, [group, section, query, only, starterOnly, saved])
  const pick = (item: OpenFilmAudio | undefined) => {
    operation.current++
    setSelected(item); setPreview(''); setError(''); setBusy(false); setAdded('')
  }
  const useAsset = async (insert: boolean) => {
    if (!selected || busy) return
    const id = ++operation.current
    const { project, playhead } = useEditor.getState()
    setBusy(true); setError(''); setAdded('')
    try {
      const path = await window.api.libraryAudio(selected.id)
      if (operation.current !== id) return
      if (!insert) { setPreview(mediaURL(path)); return }
      const duration = (await probeMedia(path))?.duration
      if (!duration) throw new Error(t('desk.unreadableAudio'))
      if (operation.current !== id) return
      const s = useEditor.getState()
      if (s.project !== project) throw new Error(t('asset.projectChanged'))
      const music = selected.id.startsWith('music/')
      const item = { id: uuid(), kind: 'audio' as const, url: pathToFileURL(path), duration, label: selected.name }
      const clip = newClip(mediaContent(item.id), playhead, duration)
      s.edit((p) => {
        p.media.push(item)
        const name = music ? 'Music' : 'SFX'
        let track = p.tracks.find((row) => row.kind === 'audio' && row.name === name)
        if (!track) { track = newTrack('audio', name); p.tracks.splice(p.tracks.length - 1, 0, track) }
        track.clips.push(clip)
      })
      s.select(clip.id)
      setAdded(selected.name)
    } catch (value) {
      if (operation.current === id) setError(String((value as Error).message ?? value))
    } finally { if (operation.current === id) setBusy(false) }
  }
  return <section className="asset-catalog" aria-label={t('asset.audio')}>
    {selected ? <>
      <div className="asset-bar"><button className="link" onClick={() => pick(undefined)}>{t('library.back')}</button>
        <FavoriteButton checked={saved.includes(selected.id)} change={() => toggle(selected.id)} /></div>
      <div className="asset-thumb-detail"><AudioThumbnail item={selected} /></div>
      <h3>{selected.name}</h3>
      <p className="hint">{selected.section} · {Math.round(selected.seconds * 10) / 10}s{selected.bpm ? ` · ${selected.bpm} BPM` : ''}</p>
      <p className="hint">{t(bundled.has(selected.id) ? 'asset.bundledCredit' : 'asset.audioCredit')}</p>
      {preview && <audio preload="metadata" controls autoPlay src={preview} data-testid="asset-audio-preview" />}
      <div className="asset-bar">
        <button onClick={() => void useAsset(false)} disabled={busy} data-testid="asset-listen">{t('asset.listen')}</button>
        <button className="primary" disabled={busy} onClick={() => void useAsset(true)} data-testid="asset-add-audio">{t('desk.addToTimeline')}</button>
      </div>
      {busy && <p className="hint" role="status">{t('asset.fetching')}</p>}
      {added && <p role="status">{t('asset.added').replace('%s', added)}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </> : <>
      <input type="search" aria-label={t('asset.searchAudio')} placeholder={t('asset.searchAudio')} value={query}
        onChange={(e) => setQuery(e.target.value)} data-testid="asset-audio-search" />
      <div className="asset-bar"><select aria-label={t('asset.pack')} value={group}
        onChange={(e) => { setGroup(e.target.value); setSection('') }}>
        <option value="all">{t('asset.allPacks')}</option>
        {audio.packs.map((item) => <option key={item.id} value={item.id.split('/')[1]}>{t(`asset.pack.${item.id.split('/')[1]}`)}</option>)}
      </select><button type="button" aria-pressed={only} onClick={() => setOnly(!only)}>{t('asset.favorites')}</button></div>
      <select aria-label={t('library.type')} value={section} onChange={(e) => setSection(e.target.value)}>
        <option value="">{t('asset.allGroups')}</option>
        {sections.map((name) => <option key={name}>{name}</option>)}
      </select>
      <label className="inline"><input type="checkbox" checked={starterOnly} onChange={(e) => setStarterOnly(e.target.checked)} /> {t('asset.bundled')}</label>
      <CatalogResults entries={matching} reset={`${group}:${section}:${only}:${starterOnly}:${query}`} render={(item) => <li key={item.id} className="asset-result">
        <button className="asset-entry" onClick={() => pick(item)} data-testid={`audio-${item.id}`}>
          <AudioThumbnail item={item} />
          <span><strong>{item.name}</strong><small>{item.section}</small></span>
        </button><FavoriteButton checked={saved.includes(item.id)} change={() => toggle(item.id)} />
      </li>} />
    </>}
  </section>
}
