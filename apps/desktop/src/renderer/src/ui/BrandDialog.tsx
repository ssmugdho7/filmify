// Brand Kit: logo, five colours, fonts, call to action and contact details. Saved by the main process (shared with
// the macOS app on a Mac) and used by "Make an ad" and "Add logo".
import { useEffect, useState } from 'react'
import { BRAND_ROLES, type BrandKit } from '@engine/ads'
import { FAMILIES } from '@engine/fonts'
import { mediaURL } from '@engine/media'
import { pathToFileURL, type RGBA } from '@engine/model'
import { useEditor } from '../store'
import { Modal } from './AIDialogs'

const hex = (c: RGBA) => '#' + [c.r, c.g, c.b].map((v) => Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, '0')).join('')
const fromHex = (h: string): RGBA => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255, a: 1 })
const FONT_CHOICES = FAMILIES.flatMap((f) => (f === 'Hind Siliguri' || f === 'Poppins' ? [f, `${f} Bold`] : [f]))

export function BrandDialog({ onClose }: { onClose: () => void }) {
  const t = useEditor((s) => s.t)
  const [kit, setKit] = useState<BrandKit | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { window.api.brand().then(setKit).catch((e) => setError(String(e.message ?? e))) }, [])
  if (!kit) return <Modal title={t('brand.title')} onClose={onClose}>{error ? <p className="error">{error}</p> : <progress />}</Modal>

  const set = (change: Partial<BrandKit>) => setKit({ ...kit, ...change })
  const field = (key: 'name' | 'cta' | 'handle' | 'website' | 'phone') => (
    <label className="row"><span>{t(`brand.${key}`)}</span><input type="text" value={kit[key]} onChange={(e) => set({ [key]: e.target.value })} data-testid={`brand-${key}`} /></label>
  )
  const font = (key: 'headingFont' | 'bodyFont') => (
    <label className="row"><span>{t(`brand.${key}`)}</span>
      <select value={kit[key]} onChange={(e) => set({ [key]: e.target.value })}>
        {[...new Set([kit[key], ...FONT_CHOICES])].map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
    </label>
  )
  const logo = async (pick: boolean) => {
    try {
      const saved = await window.api.saveBrand(kit)
      const next = pick ? await window.api.pickBrandLogo() : await window.api.removeBrandLogo()
      setKit({ ...saved, logoFile: next.logoFile, logoPath: next.logoPath })
    } catch (e) { setError(String((e as Error).message ?? e)) }
  }
  const save = async () => {
    try { await window.api.saveBrand(kit); onClose() } catch (e) { setError(String((e as Error).message ?? e)) }
  }

  return (
    <Modal title={t('brand.title')} onClose={onClose}>
      <p className="hint">{t('brand.help')}</p>
      <div className="brand-logo">
        {kit.logoPath ? <img src={mediaURL(pathToFileURL(kit.logoPath))} alt="" /> : <div className="empty" />}
        <button onClick={() => logo(true)}>{t('brand.chooseLogo')}</button>
        {kit.logoPath && <button className="link" onClick={() => logo(false)}>{t('desk.remove')}</button>}
      </div>
      {field('name')}
      <div className="row"><span>{t('brand.colors')}</span>
        <div className="swatches">
          {BRAND_ROLES.map((role, i) => (
            <label key={role} title={t(`brand.role.${role}`)}>
              <input type="color" value={hex(kit.colors[i])} onChange={(e) => { const colors = kit.colors.slice(); colors[i] = fromHex(e.target.value); set({ colors }) }} />
              <small>{t(`brand.role.${role}`)}</small>
            </label>
          ))}
        </div>
      </div>
      {font('headingFont')}
      {font('bodyFont')}
      {field('cta')}
      {field('handle')}
      {field('website')}
      {field('phone')}
      {error && <p className="error">{error}</p>}
      <div className="buttons">
        <button onClick={onClose}>{t('common.cancel')}</button>
        <button className="primary" onClick={save} data-testid="brand-save">{t('common.ok')}</button>
      </div>
    </Modal>
  )
}
