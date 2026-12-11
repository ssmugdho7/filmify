import { useEffect, useRef, useState } from 'react'
import { cartoonPainter } from '@engine/cartoonArt'
import type { CartoonActor, CartoonAspect, CartoonScene, CartoonStyle } from '@engine/cartoonStory'
import { cartoonRehearsal, cartoonShotFrame } from '@engine/cartoonVideo'
import { loadImage, mediaURL } from '@engine/media'
import { ASPECTS } from '@engine/model'
import { useEditor } from '../store'

export function CartoonPreview({ scene, cast, aspect, style, playing, minimum = 0 }: {
  scene: CartoonScene; cast: CartoonActor[]; aspect: CartoonAspect; style: CartoonStyle; playing: boolean; minimum?: number
}) {
  const t = useEditor((s) => s.t)
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<ReturnType<typeof cartoonPainter> | null>(null)
  const [backgroundError, setBackgroundError] = useState(false)
  const { width, height } = ASPECTS[aspect]
  const w = width / 3, h = height / 3

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let live = true, animation = 0, last = -100
    const start = performance.now()
    const review = cartoonRehearsal(scene, minimum)
    const render = (now: number) => {
      if (draw.current && now - last >= 32) {
        const time = playing ? ((now - start) / 1000) % review.duration : .54
        draw.current(ctx, cartoonShotFrame(review.beats, time, review.duration, playing))
        last = now
      }
      if (playing) animation = requestAnimationFrame(render)
    }
    setBackgroundError(false)
    draw.current = cartoonPainter(w, h, style, scene, cast)
    render(start)
    if (scene.background) void loadImage(mediaURL(scene.background)).then((image) => {
      try {
        if (!live) return
        draw.current = cartoonPainter(w, h, style, scene, cast, image)
        if (!playing) draw.current(ctx, cartoonShotFrame(review.beats, .54, review.duration))
      } finally { image.close() }
    }).catch(() => { if (live) setBackgroundError(true) })
    return () => { live = false; cancelAnimationFrame(animation); draw.current = null }
  }, [aspect, w, h, style, scene, cast, playing, minimum])

  return <>
    <canvas ref={canvas} width={w} height={h} role="img" aria-label={t('cartoon.preview')} data-testid="cartoon-preview" />
    {backgroundError && <p className="error" role="alert">{t('cartoon.backgroundError')}</p>}
  </>
}
