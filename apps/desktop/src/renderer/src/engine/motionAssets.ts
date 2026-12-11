import { CanvasSource, Mp4OutputFormat, Output, StreamTarget, WebMOutputFormat, getFirstEncodableVideoCodec } from 'mediabunny'
import motionCatalog from '@shared/catalogs/motion-kit.json'
import type { MotionAsset, MotionKind, MotionSettings } from '../../../assetTypes'
import { fileWritable } from '../actions'

export const MOTION_GROUPS = ['scene', 'layout', 'type', 'chart', 'table', 'texture', 'transition'] as const
export const MOTION_ASSETS: MotionAsset[] = MOTION_GROUPS.flatMap((cat) => motionCatalog.presets[cat].map((entry) => ({
  ...entry, cat
})))
export const motionTitle = ({ id }: MotionAsset) => id.split('.').slice(1).join(' · ')
  .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())

export function motionRows(text: string): MotionSettings['rows'] {
  return text.split(/\r?\n/).slice(0, 10).flatMap((line) => {
    const split = line.lastIndexOf(',')
    const label = line.slice(0, Math.max(split, 0)).trim()
    const value = Number(line.slice(split + 1).trim().replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - 2534)))
    return label && split > 0 && Number.isFinite(value) ? [{ label, value }] : []
  })
}

export const usesRows = (cat: MotionKind) => cat === 'chart' || cat === 'table' || cat === 'scene' || cat === 'layout'

export const motionDefaults = (entry: MotionAsset): Pick<MotionSettings, 'transparent' | 'seconds'> => ({
  transparent: entry.cat === 'type' || entry.cat === 'texture' || entry.cat === 'transition' || entry.id.startsWith('layout.lowerThird'),
  seconds: entry.cat === 'transition' ? 2 : 5
})

export async function renderMotionAsset(settings: MotionSettings, signal: AbortSignal, progress: (value: number) => void) {
  const fps = 30
  const frames = Math.round(settings.seconds * fps)
  const loaded = await window.api.motionOpen(settings)
  try {
    signal.throwIfAborted()
    const { width, height } = loaded
    const bitrate = Math.round(width * height * 3)
    const codec = await getFirstEncodableVideoCodec(settings.transparent ? ['vp9'] : ['avc'], { width, height, bitrate })
    if (!codec) throw new Error(settings.transparent ? 'Transparent video needs a VP9 encoder.' : 'An H.264 encoder is unavailable.')
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')!
    const path = await window.api.motionPath(settings.transparent)
    const file = await fileWritable(path, true)
    let complete = false
    const output = new Output({
      format: settings.transparent ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: false }),
      target: new StreamTarget(file.writable, { chunked: true })
    })
    const source = new CanvasSource(canvas, { codec, bitrate, alpha: settings.transparent ? 'keep' : 'discard', keyFrameInterval: 2 })
    try {
      output.addVideoTrack(source, { frameRate: fps })
      await output.start()
      for (let n = 0; n < frames; n++) {
        signal.throwIfAborted()
        const png = await window.api.motionFrame(loaded.token, n / fps)
        const image = await createImageBitmap(new Blob([png], { type: 'image/png' }))
        try { ctx.clearRect(0, 0, width, height); ctx.drawImage(image, 0, 0, width, height) } finally { image.close() }
        await source.add(n / fps, 1 / fps)
        if (n % 4 === 0) progress(n / frames)
      }
      signal.throwIfAborted()
      source.close()
      await output.finalize()
      complete = true
      return path
    } catch (error) { await output.cancel().catch(() => undefined); throw error }
    finally { await file.close(complete) }
  } finally { await window.api.motionClose(loaded.token) }
}
