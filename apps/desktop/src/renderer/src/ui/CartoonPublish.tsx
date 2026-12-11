import { useMemo, useState } from 'react'
import { cartoonPainter } from '@engine/cartoonArt'
import { cartoonPublishing } from '@engine/cartoonWriting'
import type { CartoonAspect, CartoonBoard, CartoonScene, CartoonStyle } from '@engine/cartoonStory'
import { loadImage, mediaURL } from '@engine/media'
import { ASPECTS } from '@engine/model'
import { useEditor } from '../store'

type CopyFields = ReturnType<typeof cartoonPublishing>

export function CartoonPublish({ title, board, scene, aspect, style }: {
  title: string; board: CartoonBoard; scene?: CartoonScene; aspect: CartoonAspect; style: CartoonStyle
}) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const base = useMemo(() => cartoonPublishing(title, board, lang), [title, board, lang])
  const [edited, setEdited] = useState<Partial<CopyFields>>({})
  const [status, setStatus] = useState('')
  const [working, setWorking] = useState(false)
  const values = { ...base, ...edited }
  const poster = async () => {
    if (!scene || working) return
    setWorking(true)
    setStatus('')
    try {
      const file = await window.api.saveDialog('Filmify-cartoon-thumbnail.png', 'image')
      if (!file) return
      const { width, height } = ASPECTS[aspect]
      const surface = new OffscreenCanvas(width, height)
      const ctx = surface.getContext('2d')!
      const image = scene.background ? await loadImage(mediaURL(scene.background)) : undefined
      try {
        cartoonPainter(width, height, style, scene, board.cast, image)(ctx, { time: .42, duration: 3, mouth: 0 })
      } finally { image?.close() }
      const headline = values.youtubeTitle.trim().slice(0, 70)
      if (headline) {
        const band = ctx.createLinearGradient(0, 0, 0, height * .34)
        band.addColorStop(0, '#0d151fd9')
        band.addColorStop(1, '#0d151f00')
        ctx.fillStyle = band
        ctx.fillRect(0, 0, width, height * .34)
        ctx.fillStyle = '#fff1d7'
        ctx.font = `bold ${Math.round(width * .078)}px "Hind Siliguri", sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText(headline, width / 2, height * .145, width * .86)
      }
      const blob = await surface.convertToBlob({ type: /\.jpe?g$/i.test(file) ? 'image/jpeg' : 'image/png' })
      await window.api.writeBytes(file, new Uint8Array(await blob.arrayBuffer()))
      setStatus(t('cartoon.publish.saved'))
    } catch (error) { setStatus(error instanceof Error ? error.message : t('cartoon.buildError')) }
    finally { setWorking(false) }
  }

  return <div className="cartoon-publish">
    {(['youtubeTitle', 'youtubeDescription', 'facebookPost'] as const).map((key) => <label key={key}>{t(`cartoon.publish.${key}`)}
      <textarea rows={key === 'youtubeTitle' ? 1 : 3} value={values[key]} data-testid={`cartoon-${key}`}
        onChange={(e) => setEdited((current) => ({ ...current, [key]: e.target.value }))} />
    </label>)}
    <div className="cartoon-button-row">
      <button onClick={() => void navigator.clipboard.writeText(
        [values.youtubeTitle, values.youtubeDescription, values.facebookPost].join('\n\n')
      ).then(() => setStatus(t('cartoon.publish.copied')), () => setStatus(t('cartoon.publish.copyError')))}>{t('cartoon.publish.copy')}</button>
      <button onClick={() => void poster()} disabled={!scene || working} data-testid="cartoon-thumbnail">{t('cartoon.publish.thumbnail')}</button>
    </div>
    {status && <p role="status" className="hint">{status}</p>}
  </div>
}
