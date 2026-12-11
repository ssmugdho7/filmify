import { useEffect, useRef, useState } from 'react'
import { activeCue, captionStyle, chunkCues, drawCaption } from '@engine/captions'
import { drawExplainerPlate } from '@engine/explainerArt'
import { explainerDimensions, explainerFlow, explainerHead, explainerHeadlinePosition, explainerImage, explainerMotion, explainerSceneDuration, makeExplainerCanvas, type ExplainerAspect, type ExplainerScene } from '@engine/explainer'
import { mediaContent, newClip } from '@engine/model'
import { rasterizeText } from '@engine/render'
import { estimateWordTimings } from '@engine/scriptToVideo'
import { transformAt } from '@engine/timing'
import { useEditor } from '../store'

export function ExplainerPreview({ scene, title, index, aspect }: {
  scene: ExplainerScene; title: string; index: number; aspect: ExplainerAspect
}) {
  const t = useEditor((s) => s.t)
  const canvas = useRef<HTMLCanvasElement>(null)
  const painter = useRef<(time: number) => void>(undefined)
  const position = useRef(0.65)
  const [time, setTime] = useState(position.current)
  const [playing, setPlaying] = useState(false)
  const [unreadable, setUnreadable] = useState(false)
  const { width, height } = explainerDimensions(aspect)
  const duration = explainerSceneDuration(scene.narration)

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    let disposed = false
    setUnreadable(false)
    const load = async () => {
      let image: ImageBitmap | undefined
      if (scene.imagePath) {
        try { image = await explainerImage(scene.imagePath) }
        catch { if (!disposed) setUnreadable(true) }
      }
      if (disposed) { image?.close(); return }
      const bg = makeExplainerCanvas(aspect)
      const subject = makeExplainerCanvas(aspect)
      drawExplainerPlate(bg.getContext('2d')!, scene.art, index, 'background', scene.narration)
      drawExplainerPlate(subject.getContext('2d')!, scene.art, index, 'subject', scene.narration, image)
      image?.close()
      const headline = explainerHead(title, aspect)
      const text = rasterizeText(title, headline, width * 3 * (headline.wrap ?? 0.82))
      const pos = explainerHeadlinePosition(aspect)
      const clip = explainerMotion(newClip(mediaContent('preview'), 0, duration))
      const marker = explainerFlow(scene, aspect, 0, clip.duration)
      const style = captionStyle('boldPop')
      const cues = chunkCues(estimateWordTimings(scene.narration, 0, duration), style.maxWordsPerLine, 0.26)

      painter.current = (at) => {
        ctx.drawImage(bg, 0, 0)
        const transform = transformAt(clip, at)
        ctx.save()
        ctx.globalAlpha = transform.opacity
        const w = width * transform.scale, h = height * transform.scale
        ctx.drawImage(subject, transform.x * width - w / 2, transform.y * height - h / 2, w, h)
        ctx.restore()
        if (marker) {
          const dot = transformAt(marker, at)
          ctx.save()
          ctx.globalAlpha = dot.opacity
          ctx.fillStyle = '#8cffdc'
          ctx.strokeStyle = '#ffffda'
          ctx.lineWidth = 1
          ctx.beginPath(); ctx.arc(dot.x * width, dot.y * height, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
          ctx.restore()
        }
        ctx.drawImage(text, pos.x * width - text.width / 6, pos.y * height - text.height / 6, text.width / 3, text.height / 3)
        const cue = activeCue(cues, at)
        if (cue) drawCaption(ctx, cue, at, style, width, height)
      }
      position.current = Math.min(position.current, duration)
      painter.current(position.current)
      setTime(position.current)
    }
    void load()
    return () => { disposed = true; painter.current = undefined }
  }, [scene.art, scene.narration, scene.imagePath, title, index, aspect, height, width, duration])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    const offset = position.current
    const began = performance.now()
    const step = (now: number) => {
      const at = Math.min(duration, offset + (now - began) / 1000)
      position.current = at
      setTime(at)
      painter.current?.(at)
      if (at < duration) raf = requestAnimationFrame(step)
      else setPlaying(false)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, duration])

  const seek = (at: number) => {
    position.current = at
    setTime(at)
    painter.current?.(at)
  }

  return <>
    <canvas ref={canvas} width={width} height={height} role="img" aria-label={t('explainer.preview')}
      data-testid="explainer-preview" data-illustration={scene.imagePath ? 'image' : scene.art} />
    {unreadable && <p className="error" role="alert">{t('explainer.imageError')}</p>}
    <div className="explainer-transport">
      <button type="button" aria-pressed={playing} onClick={() => {
        if (!playing && position.current >= duration - .05) seek(0)
        setPlaying(!playing)
      }} data-testid="explainer-play">{t(playing ? 'desk.pause' : 'explainer.play')}</button>
      <input type="range" min={0} max={duration} step="any" value={time} data-testid="explainer-seek"
        aria-label={t('ux.previewSeek')} onChange={(event) => { setPlaying(false); seek(Number(event.target.value)) }} />
      <span aria-hidden="true">{time.toFixed(1)} / {duration.toFixed(1)}s</span>
    </div>
  </>
}
