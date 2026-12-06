// Loading media in the renderer. Local files are served by the main process over media://local/<path>, which
// supports byte ranges, so <video> seeking and mediabunny's partial reads both work.
import { analyzeLevels, type AudioLevels } from './effects'
import { ALL_FORMATS, CanvasSink, Input, UrlSource } from 'mediabunny'
import type { Clip, MediaItem, Project } from './model'
import { clipEnd, contentKind, contentValue, fileURLToPath } from './model'
import type { Drawable, FrameSources } from './render'
import { sourceTime } from './timing'

export const mediaURL = (item: MediaItem | string): string =>
  'media://local/' + encodeURIComponent(fileURLToPath(typeof item === 'string' ? item : item.url))

export async function loadImage(url: string): Promise<ImageBitmap> {
  const blob = await (await fetch(url)).blob()
  return createImageBitmap(blob, { imageOrientation: 'from-image' })
}

export async function decodeAudio(item: MediaItem, ctx: BaseAudioContext): Promise<AudioBuffer | null> {
  const res = await fetch(mediaURL(item))
  if (!res.ok) return null
  try { return await ctx.decodeAudioData(await res.arrayBuffer()) } catch { return null }
}

/** Facts about a file, read when it is imported. */
export async function probeMedia(path: string): Promise<{ kind: 'video' | 'audio' | 'image'; duration: number; width?: number; height?: number } | null> {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'avif'].includes(ext)) return { kind: 'image', duration: 5 }
  const input = new Input({ formats: ALL_FORMATS, source: new UrlSource(mediaURL(path)) })
  try {
    const video = await input.getPrimaryVideoTrack()
    const duration = await input.computeDuration()
    if (video) return { kind: 'video', duration, width: await video.getDisplayWidth(), height: await video.getDisplayHeight() }
    if (await input.getPrimaryAudioTrack()) return { kind: 'audio', duration }
    return null
  } catch { return null } finally { input.dispose() }
}

/**
 * Frame-accurate sources for export: each video clip decodes exactly the frames the export asks for, in order,
 * with mediabunny (WebCodecs underneath).
 */
export class ExportSources implements FrameSources {
  private images = new Map<string, ImageBitmap>()
  private inputs = new Map<string, Input>()
  private iterators = new Map<string, AsyncGenerator<{ canvas: Drawable } | null, void, unknown>>()
  private current = new Map<string, Drawable>()
  private media: Map<string, MediaItem>
  private videoClips: Clip[]

  constructor(private project: Project, private fps: number, private frameCount: number) {
    this.media = new Map(project.media.map((m) => [m.id, m]))
    this.videoClips = project.tracks.filter((t) => t.kind === 'visual' && !t.isHidden).flatMap((t) => t.clips)
      .filter((c) => contentKind(c.content) === 'media' && this.media.get(contentValue(c.content, 'media')!)?.kind === 'video')
  }

  private spectra = new Map<string, AudioLevels>()

  async load(): Promise<void> {
    for (const m of this.project.media) {
      if (m.kind === 'image') { try { this.images.set(m.id, await loadImage(mediaURL(m))) } catch (e) { console.warn('image failed', m.url, e) } }
    }
    for (const id of visualizerAudio(this.project)) {
      const item = this.media.get(id)
      const l = item && await levelsFor(item)
      if (l) this.spectra.set(id, l)
    }
  }

  levels(audioID: string): AudioLevels | undefined { return this.spectra.get(audioID) }

  /** Decodes the video frames visible in frame `n`. Call once per frame, in order. */
  async prepare(n: number): Promise<void> {
    const time = n / this.fps
    this.current.clear()
    for (const clip of this.videoClips) {
      if (time < clip.start || time >= clipEnd(clip)) continue
      let it = this.iterators.get(clip.id)
      if (!it) {
        it = await this.iteratorFor(clip, n)
        if (!it) continue
        this.iterators.set(clip.id, it)
      }
      const r = await it.next()
      if (!r.done && r.value) this.current.set(clip.id, r.value.canvas)
    }
  }

  private async iteratorFor(clip: Clip, firstFrame: number) {
    const item = this.media.get(contentValue(clip.content, 'media')!)!
    let input = this.inputs.get(item.id)
    if (!input) { input = new Input({ formats: ALL_FORMATS, source: new UrlSource(mediaURL(item)) }); this.inputs.set(item.id, input) }
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) return undefined
    const sink = new CanvasSink(track, { poolSize: 0 })
    const fps = this.fps, last = Math.min(this.frameCount, Math.ceil(clipEnd(clip) * fps))
    function* times() { for (let n = firstFrame; n < last; n++) { const t = n / fps; if (t >= clip.start && t < clipEnd(clip)) yield Math.max(0, sourceTime(clip, t - clip.start)) } }
    return sink.canvasesAtTimestamps(times()) as AsyncGenerator<{ canvas: Drawable } | null, void, unknown>
  }

  videoFrame(clip: Clip): Drawable | undefined { return this.current.get(clip.id) }
  image(item: MediaItem): Drawable | undefined { return this.images.get(item.id) }

  async dispose(): Promise<void> {
    for (const it of this.iterators.values()) await it.return?.(undefined)
    for (const i of this.inputs.values()) i.dispose()
    for (const b of this.images.values()) b.close()
  }
}

/** Audio files that visualizers in the project draw. */
export function visualizerAudio(p: Project): string[] {
  return [...new Set(p.tracks.flatMap((t) => t.clips).flatMap((c) => { const v = contentValue(c.content, 'visualizer'); return v ? [v.audioID] : [] }))]
}

/** Decodes an audio (or video) file to mono and analyses its spectrum for the visualizer. */
export async function levelsFor(item: MediaItem): Promise<AudioLevels | undefined> {
  const ctx = new OfflineAudioContext(1, 1, 44100)
  const buf = await decodeAudio(item, ctx)
  if (!buf) return undefined
  const mono = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels }
  return analyzeLevels(mono, buf.sampleRate, 30)
}
