import { useMemo, useState } from 'react'
import showcase from '@shared/catalogs/opus55.json'
import { importToTimeline } from '../actions'
import { suggestedShowcaseMotion } from './showcaseMotion'
import { useEditor } from '../store'
import { CatalogResults, FavoriteButton, MotionThumbnail, useAssetFavorites } from './AssetCatalog'

type Reference = (typeof showcase.entries)[number]
const groups = ['motion', 'explainer', '3d', 'interactive'] as const
const repository = 'https://github.com/yihui-dev/awesome-opus5-5-videos'
const detail = (item: Reference) => `${repository}/blob/${showcase.commit}/prompts/${encodeURIComponent(item.slug)}.md`

const suggested = (item: Reference) => suggestedShowcaseMotion(item.category, [...item.topic_tags, ...item.tech_tags])

export function ShowcaseLibrary({ useMotion }: { useMotion: (id: string) => void }) {
  const t = useEditor((s) => s.t)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('all')
  const [only, setOnly] = useState(false)
  const [selected, setSelected] = useState<Reference>()
  const { saved, toggle } = useAssetFavorites()
  const matches = useMemo(() => {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return showcase.entries.filter((item) => (group === 'all' || group === item.category) &&
      (!only || saved.includes(item.slug)) && terms.every((term) =>
        [item.title, item.author, item.slug, ...item.topic_tags, ...item.tech_tags].join(' ').toLowerCase().includes(term)))
  }, [query, group, only, saved])
  const name = (item: Reference) => item.title || `@${item.author} · ${t(`asset.showcase.${item.category}`)}`
  return <section className="asset-catalog" aria-label={t('asset.showcase')}>
    {selected ? <>
      <div className="asset-bar"><button className="link" onClick={() => setSelected(undefined)}>{t('library.back')}</button>
        <FavoriteButton checked={saved.includes(selected.slug)} change={() => toggle(selected.slug)} /></div>
      <figure className="asset-thumb-detail">
        <MotionThumbnail id={suggested(selected)} />
        <figcaption>{t('asset.suggestedThumbnail')}</figcaption>
      </figure>
      <h3>{name(selected)}</h3>
      <p className="hint">@{selected.author} · {t(`asset.showcase.${selected.category}`)}</p>
      {selected.prompt_partial && <p className="hint">{t('asset.partialPrompt')}</p>}
      <div className="asset-links">
        <a target="_blank" rel="noreferrer" href={detail(selected)}>{t('asset.openPrompt')} ↗</a>
        <a target="_blank" rel="noreferrer" href={selected.post_url}>{t('asset.originalPost')} ↗</a>
        {selected.has_remake && <a target="_blank" rel="noreferrer" href={`https://skillry.dev/ai-videos/opus-5-5/${encodeURIComponent(selected.slug)}`}>{t('asset.watchRemake')} ↗</a>}
      </div>
      <p className="hint">{t('asset.showcaseHelp')}</p>
      <button className="primary" onClick={() => useMotion(suggested(selected))} data-testid="showcase-start-motion">{t('asset.startMotion')}</button>
      <button onClick={() => void importToTimeline()}>{t('asset.importRender')}</button>
    </> : <>
      <p className="hint">{t('asset.showcaseIntro')}</p>
      <input type="search" aria-label={t('asset.searchShowcase')} placeholder={t('asset.searchShowcase')} value={query}
        onChange={(e) => setQuery(e.target.value)} data-testid="showcase-search" />
      <div className="asset-bar">
        <select value={group} aria-label={t('library.type')} onChange={(e) => setGroup(e.target.value)}>
          <option value="all">{t('asset.all')}</option>
          {groups.map((id) => <option key={id} value={id}>{t(`asset.showcase.${id}`)}</option>)}
        </select>
        <button aria-pressed={only} onClick={() => setOnly(!only)}>{t('asset.favorites')}</button>
      </div>
      <CatalogResults entries={matches} reset={`${group}:${only}:${query}`} render={(item) => <li key={item.slug} className="asset-result">
        <button className="asset-entry" onClick={() => setSelected(item)} data-testid={`showcase-${item.slug}`}
          title={t('asset.suggestedThumbnail')}>
          <MotionThumbnail id={suggested(item)} />
          <span><strong>{name(item)}</strong><small>{[...item.topic_tags, ...item.tech_tags].slice(0, 3).join(' · ') || t(`asset.showcase.${item.category}`)}</small></span>
        </button><FavoriteButton checked={saved.includes(item.slug)} change={() => toggle(item.slug)} />
      </li>} />
    </>}
  </section>
}
