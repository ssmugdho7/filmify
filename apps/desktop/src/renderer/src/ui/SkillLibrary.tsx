import { useEffect, useMemo, useRef, useState } from 'react'
import { pathToFileURL, type MediaItem } from '@engine/model'
import { mediaURL } from '@engine/media'
import type { SkillEntry, VideoSkill } from '../../../videoSkills'
import { importToTimeline } from '../actions'
import { useEditor } from '../store'
import { CatalogResults, MotionThumbnail } from './AssetCatalog'
import { Icon } from './Icons'
import { MediaArtwork } from './MediaArtwork'
import { suggestedShowcaseMotion } from './showcaseMotion'

const copy = {
  en: {
    tab: 'Skills', repo: 'Public GitHub repository', install: 'Install', folder: 'Install folder', search: 'Search skill assets',
    all: 'All types', reference: 'References', video: 'Video', image: 'Images', audio: 'Audio',
    empty: 'Install a public GitHub repo or a skill folder to browse its videos, images, sounds, and creator references.',
    example: 'Use Opus 5.5 example', remove: 'Remove collection', refresh: 'Refresh', source: 'Repository', preview: 'Load preview',
    referenceOnly: 'GitHub’s file list is temporarily unavailable. Creator references are ready. Install a downloaded folder to use its media files.',
    none: 'This collection has no supported media files or video references.', limited: 'Showing the files found within the scan limit.',
    import: 'Add to timeline', ready: 'Added to timeline', previewError: 'The preview could not play this file.',
    referenceHelp: 'Open the creator’s video and prompt, start with a related Filmify preset, or import your own render.',
    downloadFailed: 'Filmify could not import this media file.'
  },
  bn: {
    tab: 'স্কিলস', repo: 'পাবলিক গিটহাব রিপোজিটরি', install: 'ইনস্টল', folder: 'ফোল্ডার ইনস্টল', search: 'স্কিল অ্যাসেট খুঁজুন',
    all: 'সব ধরন', reference: 'রেফারেন্স', video: 'ভিডিও', image: 'ছবি', audio: 'অডিও',
    empty: 'ভিডিও, ছবি, অডিও ও ক্রিয়েটর রেফারেন্স দেখতে পাবলিক গিটহাব রিপো বা স্কিল ফোল্ডার ইনস্টল করুন।',
    example: 'Opus 5.5 উদাহরণ ব্যবহার করুন', remove: 'কালেকশন সরান', refresh: 'রিফ্রেশ', source: 'রিপোজিটরি', preview: 'প্রিভিউ লোড করুন',
    referenceOnly: 'গিটহাবে ফাইলের তালিকা সাময়িকভাবে পাওয়া যাচ্ছে না। ক্রিয়েটর রেফারেন্স দেখা যাবে। মিডিয়া ফাইলের জন্য ডাউনলোড করা ফোল্ডার ইনস্টল করুন।',
    none: 'এই কালেকশনে সমর্থিত মিডিয়া ফাইল বা ভিডিও রেফারেন্স নেই।', limited: 'স্ক্যানের সীমার মধ্যে পাওয়া ফাইলগুলো দেখানো হচ্ছে।',
    import: 'টাইমলাইনে যোগ করুন', ready: 'টাইমলাইনে যোগ হয়েছে', previewError: 'ফাইলটি প্রিভিউতে চালানো যায়নি।',
    referenceHelp: 'ক্রিয়েটরের ভিডিও ও প্রম্পট দেখুন, কাছাকাছি একটি Filmify প্রিসেট ব্যবহার করুন অথবা নিজের রেন্ডার ইমপোর্ট করুন।',
    downloadFailed: 'মিডিয়া ফাইলটি ইমপোর্ট করা যায়নি।'
  }
}

type Filter = 'all' | SkillEntry['kind']
const example = 'https://github.com/yihui-dev/awesome-opus5-5-videos'

export function SkillLibrary({ useMotion }: { useMotion: (preset: string) => void }) {
  const lang = useEditor((s) => s.lang), t = useEditor((s) => s.t)
  const labels = copy[lang]
  const root = useRef<HTMLElement>(null)
  const [catalog, setCatalog] = useState<VideoSkill[]>([])
  const [skillId, setSkillId] = useState('')
  const [repo, setRepo] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<SkillEntry>()
  const [preview, setPreview] = useState<string>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    window.api.videoSkills().then((list) => { if (active) setCatalog(list) })
      .catch((e: Error) => { if (active) setError(e.message) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (selected) root.current?.closest('.side')?.scrollTo(0, 0)
  }, [selected])

  const skill = catalog.find((item) => item.id === skillId) ?? catalog[0]
  const matches = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return (skill?.entries ?? []).filter((entry) => {
      if (filter !== 'all' && filter !== entry.kind) return false
      const search = entry.kind === 'reference'
        ? [entry.title, entry.author, entry.category, ...entry.tags, entry.searchText].join(' ').toLowerCase()
        : entry.path.toLowerCase()
      return terms.every((term) => search.includes(term))
    })
  }, [skill, filter, query])

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setSuccess('')
    try { await task() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  const select = (item?: SkillEntry) => {
    setSelected(item)
    setPreview(undefined)
    setSuccess('')
    setError('')
  }

  const install = (task: () => Promise<VideoSkill[] | null>) => run(async () => {
    const list = await task()
    if (!list) return
    select()
    setCatalog(list)
    setSkillId(list[0]?.id ?? '')
    setRepo('')
    setQuery('')
    setFilter('all')
  })

  const loadMedia = (insert: boolean) => {
    if (!skill || !selected || selected.kind === 'reference') return
    return run(async () => {
      const before = useEditor.getState().project
      const path = preview ?? await window.api.skillMedia(skill.id, selected.id)
      if (insert) {
        if (useEditor.getState().project !== before) return
        if (!await importToTimeline([path])) throw new Error(labels.downloadFailed)
        setSuccess(labels.ready)
      } else setPreview(path)
    })
  }

  return <section ref={root} className="asset-catalog skill-catalog" aria-label={labels.tab} data-testid="skill-library">
    {!selected && <><form className="skill-install" onSubmit={(e) => {
      e.preventDefault()
      if (!busy && repo.trim()) void install(() => window.api.installGitHubSkill(repo))
    }}>
      <input aria-label={labels.repo} placeholder="github.com/owner/repository" value={repo} onChange={(e) => setRepo(e.target.value)} data-testid="skill-repo" />
      <button disabled={busy || !repo.trim()} data-testid="skill-install">{labels.install}</button>
    </form>
    <div className="skill-actions">
      <button disabled={busy} onClick={() => void install(() => window.api.installFolderSkill())} data-testid="skill-folder">{labels.folder}</button>
      {catalog.length === 0 && <button disabled={busy} className="link" onClick={() => setRepo(example)}>{labels.example}</button>}
    </div>
    </>}
    {busy && <p className="hint" role="status">{t('common.working')}</p>}
    {error && <p className="skill-error" role="alert">{error}</p>}
    {success && <p role="status">{success}</p>}
    {!skill ? <p className="hint">{labels.empty}</p> : <>
      {!selected && <><select aria-label={labels.tab} value={skill.id} disabled={busy} onChange={(e) => { select(); setSkillId(e.target.value) }} data-testid="skill-collection">
        {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      <div className="skill-actions">
        {skill.source.kind === 'github' && <>
          <a href={`https://github.com/${skill.source.repo}`} target="_blank" rel="noreferrer">{labels.source} ↗</a>
          <button disabled={busy} onClick={() => {
            if (skill.source.kind === 'github') { const { repo } = skill.source; void install(() => window.api.installGitHubSkill(repo)) }
          }}>{labels.refresh}</button>
        </>}
        <button disabled={busy} onClick={() => void install(() => window.api.removeVideoSkill(skill.id))}>{labels.remove}</button>
      </div>
      {skill.referencesOnly && <p className="hint">{labels.referenceOnly}</p>}
      {skill.limited && <p className="hint">{labels.limited}</p>}
      </>}
      {selected ? <>
        <button className="link" disabled={busy} onClick={() => select()}>{t('ux.back')}</button>
        <h3>{selected.kind === 'reference' ? referenceTitle(selected) : selected.title}</h3>
        {selected.kind === 'reference' ? <>
          <figure className="asset-thumb-detail"><MotionThumbnail id={suggestedShowcaseMotion(selected.category, selected.tags)} />
            <figcaption>{t('asset.suggestedThumbnail')}</figcaption></figure>
          <p className="hint">{[selected.author, selected.category, ...selected.tags].filter(Boolean).join(' · ')}</p>
          <div className="asset-links">
            <a href={selected.original} target="_blank" rel="noreferrer">{t('asset.originalPost')} ↗</a>
            {selected.prompt && <a href={selected.prompt} target="_blank" rel="noreferrer">{t('asset.openPrompt')} ↗</a>}
            {selected.remake && <a href={selected.remake} target="_blank" rel="noreferrer">{t('asset.watchRemake')} ↗</a>}
          </div>
          <p className="hint">{labels.referenceHelp}</p>
          <button className="primary" onClick={() => useMotion(suggestedShowcaseMotion(selected.category, selected.tags))} data-testid="skill-start-motion">{t('asset.startMotion')}</button>
          <button onClick={() => void importToTimeline()}>{t('asset.importRender')}</button>
        </> : <>
          <p className="hint">{selected.path}</p>
          {preview && <figure className="skill-preview" data-testid="skill-preview">
            {selected.kind === 'video' && <video controls playsInline preload="metadata" src={mediaURL(preview)} onError={() => setError(labels.previewError)} />}
            {selected.kind === 'audio' && <audio controls preload="metadata" src={mediaURL(preview)} onError={() => setError(labels.previewError)} />}
            {selected.kind === 'image' && <img alt={selected.title} src={mediaURL(preview)} onError={() => setError(labels.previewError)} />}
          </figure>}
          <div className="skill-actions">
            {!preview && <button disabled={busy} onClick={() => void loadMedia(false)} data-testid="skill-preview-button">{labels.preview}</button>}
            <button className="primary" disabled={busy} onClick={() => void loadMedia(true)} data-testid="skill-use">{labels.import}</button>
          </div>
        </>}
      </> : skill.entries.length ? <>
        <input type="search" aria-label={labels.search} placeholder={labels.search} value={query} onChange={(e) => setQuery(e.target.value)} data-testid="skill-search" />
        <select aria-label={t('library.type')} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
          {(['all', 'video', 'image', 'audio', 'reference'] as const).map((value) => <option key={value} value={value}>{labels[value]}</option>)}
        </select>
        <CatalogResults entries={matches} reset={`${skill.id}:${filter}:${query}`} render={(entry) => <li className="asset-result" key={`${skill.id}:${entry.id}`}>
          <button className="asset-entry" disabled={busy} onClick={() => select(entry)} data-testid="skill-entry">
            {entry.kind === 'reference' ? <MotionThumbnail id={suggestedShowcaseMotion(entry.category, entry.tags)} />
              : <SkillArtwork skill={skill} entry={entry} />}
            <span><strong>{entry.kind === 'reference' ? referenceTitle(entry) : entry.title}</strong><small>{entry.kind === 'reference' ? [entry.author, entry.category].filter(Boolean).join(' · ') : entry.path}</small></span>
          </button>
        </li>} />
      </> : <p className="hint">{labels.none}</p>}
    </>}
  </section>
}

function SkillArtwork({ skill, entry }: { skill: VideoSkill; entry: Exclude<SkillEntry, { kind: 'reference' }> }) {
  const [media, setMedia] = useState<MediaItem>()
  useEffect(() => {
    if (skill.source.kind !== 'folder' || entry.kind === 'audio') return
    let active = true
    window.api.skillMedia(skill.id, entry.id).then((path) => {
      if (active) setMedia({ id: entry.id, kind: entry.kind, duration: 1, url: pathToFileURL(path) })
    }).catch(() => undefined)
    return () => { active = false }
  }, [skill, entry])
  return <span className="asset-thumb skill-type" aria-hidden="true">
    {media ? <MediaArtwork media={media} /> : <Icon name={entry.kind === 'audio' ? 'audio' : entry.kind === 'image' ? 'image' : 'play'} size={18} />}
  </span>
}

function referenceTitle(entry: Extract<SkillEntry, { kind: 'reference' }>) {
  return entry.title === entry.id.slice(4) && entry.author ? `@${entry.author}` : entry.title
}
