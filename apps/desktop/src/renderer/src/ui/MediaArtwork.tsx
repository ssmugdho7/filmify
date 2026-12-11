import { useEffect, useRef, useState } from 'react'
import { ALL_FORMATS, AudioSampleSink, CanvasSink, Input, UrlSource } from 'mediabunny'
import type { MediaItem } from '@engine/model'
import { mediaURL } from '@engine/media'
import { Icon } from './Icons'

type Artwork = string[] | Float32Array
const cache = new Map<string, Promise<Artwork | undefined>>()
let queue = Promise.resolve()

async function decode(media: MediaItem, times: number[]) {
  const input = new Input({ formats: ALL_FORMATS, source: new UrlSource(mediaURL(media)) })
  try {
    if (media.kind === 'video') {
      const track = await input.getPrimaryVideoTrack()
      if (!track || !await track.canDecode()) return
      const sink = new CanvasSink(track, { width: 160, height: 90, fit: 'cover' })
      const canvas = document.createElement('canvas')
      canvas.width = 160
      canvas.height = 90
      const ctx = canvas.getContext('2d')!
      const frames: string[] = []
      for await (const frame of sink.canvasesAtTimestamps(times)) {
        if (!frame) continue
        ctx.drawImage(frame.canvas, 0, 0)
        frames.push(canvas.toDataURL('image/jpeg', .75))
      }
      return frames.length ? frames : undefined
    }
    const track = await input.getPrimaryAudioTrack()
    if (!track || !await track.canDecode() || media.duration <= 0) return
    const peaks = new Float32Array(384)
    const sink = new AudioSampleSink(track)
    // Read short pieces across the file so large media never occupies a full decoded buffer.
    const interval = media.duration / peaks.length
    const audioTimes = Array.from({ length: peaks.length }, (_, i) => (i + .5) * interval)
    let bin = 0
    for await (const sample of sink.samplesAtTimestamps(audioTimes)) {
      if (sample) {
        try {
          const pcm = new Float32Array(sample.numberOfFrames)
          sample.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' })
          let peak = 0
          for (let i = 0; i < pcm.length; i += 4) peak = Math.max(peak, Math.abs(pcm[i]))
          peaks[bin] = peak
        } finally { sample.close() }
      }
      bin++
    }
    return peaks
  } finally { input.dispose() }
}

function loadArtwork(media: MediaItem, key: string, times: number[]) {
  const cached = cache.get(key)
  if (cached) return cached
  const pending = queue.then(() => decode(media, times)).catch(() => undefined)
  queue = pending.then(() => undefined)
  cache.set(key, pending)
  if (cache.size > 96) cache.delete(cache.keys().next().value!)
  return pending
}

function Waveform({ peaks, start, end }: { peaks: Float32Array; start: number; end: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const { width, height } = ctx.canvas
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = '#78e0c5'
    for (let x = 0; x < width; x += 2) {
      const fraction = start + (end - start) * (x + 1) / width
      const index = Math.min(Math.max(0, Math.floor(fraction * peaks.length)), peaks.length - 1)
      const bar = Math.max(1, Math.sqrt(peaks[index]) * height * .84)
      ctx.fillRect(x, (height - bar) / 2, 1, bar)
    }
  }, [peaks, start, end])
  return <canvas ref={ref} width={160} height={42} data-testid="media-waveform" />
}

export function MediaArtwork({ media, from = 0, to = media.duration, repeat = false }: {
  media: MediaItem; from?: number; to?: number; repeat?: boolean
}) {
  const host = useRef<HTMLSpanElement>(null)
  const timing = [from, repeat ? to : from].map((time) => Math.round(time * 4) / 4).join(':')
  const key = `${media.url}:${media.kind}:${media.duration}:${media.kind === 'video' ? timing : ''}`
  const image = media.kind === 'image' ? mediaURL(media) : undefined
  const [art, setArt] = useState<{ key: string; result: Artwork }>()
  useEffect(() => {
    const node = host.current
    if (image || !node || art?.key === key) return
    let live = true
    const visible = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      visible.disconnect()
      const [first, last] = timing.split(':').map(Number)
      const range = last - first
      const positions = range > 1 ? [.12, .5, .88] : [.26]
      const times = positions.map((fraction) => Math.max(0, Math.min(media.duration - .04, first + range * fraction + (range > 0 ? 0 : .25))))
      void loadArtwork(media, key, times).then((result) => { if (result && live) setArt({ key, result }) })
    })
    visible.observe(node)
    return () => { live = false; visible.disconnect() }
  }, [image, media, timing, key, art?.key])
  const drawn = art?.key === key ? art.result : undefined
  const stills = image ? [image] : Array.isArray(drawn) ? drawn : undefined
  return <span ref={host} className={`media-artwork media-artwork-${media.kind}`} aria-hidden="true">
    {stills ? repeat ? <span className="clip-filmstrip">
      {stills.map((src, i) => <span key={i} style={{ backgroundImage: `url("${src}")` }} />)}
    </span> : <img src={stills[0]} alt="" loading="lazy" draggable={false} />
      : drawn instanceof Float32Array ? <Waveform peaks={drawn} start={from / media.duration} end={to / media.duration} />
      : <Icon name={media.kind === 'audio' ? 'audio' : media.kind === 'video' ? 'play' : 'image'} size={17} />}
  </span>
}
