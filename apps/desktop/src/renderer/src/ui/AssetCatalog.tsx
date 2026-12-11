import { useEffect, useState, type ReactNode } from 'react'
import { useEditor } from '../store'

export function MotionThumbnail({ id }: { id: string }) {
  return <img className="asset-thumb" loading="lazy" decoding="async"
    width={80} height={48} alt="" src={`media://shared/assets/motion-kit/thumbs/${id}.jpg`} />
}

export function useAssetFavorites() {
  const key = 'filmify.assetFavorites'
  const [saved, setSaved] = useState<string[]>(() => {
    try { const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(data) ? data.filter((x): x is string => typeof x === 'string') : [] }
    catch { return [] }
  })
  const toggle = (id: string) => {
    const next = saved.includes(id) ? saved.filter((item) => item !== id) : [...saved, id]
    localStorage.setItem(key, JSON.stringify(next))
    setSaved(next)
  }
  return { saved, toggle }
}

const PER_PAGE = 16
export function CatalogResults<T>({ entries, reset, render }: { entries: T[]; reset: string; render: (entry: T) => ReactNode }) {
  const t = useEditor((s) => s.t)
  const [index, setIndex] = useState(0)
  useEffect(() => setIndex(0), [reset])
  if (!entries.length) return <p className="hint">{t('library.noMatches')}</p>
  const pages = Math.ceil(entries.length / PER_PAGE)
  const page = Math.min(index, pages - 1)
  return <>
    <p className="hint" role="status" data-testid="asset-result-count">{t('asset.matches').replace('%d', String(entries.length))}</p>
    <ul className="template-catalog asset-results">{entries.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(render)}</ul>
    {pages > 1 && <div className="library-pagination">
      <button disabled={!page} onClick={() => setIndex(page - 1)}>{t('ux.back')}</button>
      <span>{page + 1} / {pages}</span>
      <button disabled={page + 1 === pages} onClick={() => setIndex(page + 1)}>{t('ux.next')}</button>
    </div>}
  </>
}

export function FavoriteButton({ checked, change }: { checked: boolean; change: () => void }) {
  const t = useEditor((s) => s.t)
  return <button className="asset-favorite" type="button" onClick={change} aria-pressed={checked}
    aria-label={t(checked ? 'asset.unfavorite' : 'asset.favorite')} title={t(checked ? 'asset.unfavorite' : 'asset.favorite')}>
    <span aria-hidden>{checked ? '★' : '☆'}</span>
  </button>
}
