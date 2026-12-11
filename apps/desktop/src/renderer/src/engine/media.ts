// Loading media in the renderer. Local files are served by the main process over media://local/<path>, which
// supports byte ranges, so <video> seeking and mediabunny's partial reads both work.
import { analyzeLevels, type AudioLevels } from './effects'
import { ALL_FORMATS, CanvasSink, Input, UrlSource } from 'mediabunny'
import type { Clip, MediaItem, Project } from './model'
import { clipEnd, contentKind, contentValue, fileURLToPath } from './model'
import type { Drawable, FrameSources } from './render'
import { sourceTime, stackedClips } from './timing'

export const mediaURL = (item: MediaItem | string): string =>
  'media://local/' + encodeURIComponent(fileURLToPath(typeof item === 'string' ? item : item.url))

export async function loadImage(url: string): Promise<ImageBitmap> {
  const blob = await (await fetch(url)).blob()
  return createImageBitmap(blob, { imageOrientation: 'from-image' })
}

/** An animated GIF, WebP or APNG, decoded to frames: `at(t)` gives the frame at t seconds (looping). */
export class AnimatedPicture {
  readonly total: number
  constructor(readonly frames: ImageBitmap[], readonly starts: number[], total: number) { this.total = Math.max(total, 0.01) }
  at(t: number): ImageBitmap {
    const u = ((t % this.total) + this.total) % this.total
    let i = 0
    while (i + 1 < this.starts.length && this.starts[i + 1] <= u) i++
    return this.frames[i]
  }
  close(): void { for (const f of this.frames) f.close() }
}
export type Picture = ImageBitmap | AnimatedPicture
export const pictureAt = (p: Picture, t: number): ImageBitmap => (p instanceof AnimatedPicture ? p.at(t) : p)

const ANIMATABLE: Record<string, string> = { gif: 'image/gif', webp: 'image/webp', png: 'image/png', apng: 'image/apng' }
type Decoder = { tracks: { ready: Promise<void>; selectedTrack: { animated: boolean; frameCount: number } | null }; decode(o: { frameIndex: number }): Promise<{ image: VideoFrame }>; close(): void }

/** Stills load as one bitmap; GIF/WebP/APNG with more than one frame load every frame (up to 600). */
export async function loadPicture(url: string): Promise<Picture> {
  const ext = decodeURIComponent(url).split('.').pop()?.toLowerCase() ?? ''
  const type = ANIMATABLE[ext]
  const Ctor = (globalThis as unknown as { ImageDecoder?: new (o: { data: ArrayBuffer; type: string }) => Decoder }).ImageDecoder
  if (!type || !Ctor) return loadImage(url)
  const data = await (await fetch(url)).arrayBuffer()
  let dec: Decoder | null = null
  try {
    dec = new Ctor({ data, type: type === 'image/apng' ? 'image/png' : type })
    await dec.tracks.ready
    const track = dec.tracks.selectedTrack
    if (!track?.animated || track.frameCount < 2) throw new Error('still')
    const frames: ImageBitmap[] = [], starts: number[] = []
    let t = 0
    for (let i = 0; i < Math.min(track.frameCount, 600); i++) {
      const { image } = await dec.decode({ frameIndex: i })
      starts.push(t)
      // Frames with no delay are shown for 0.1 s, as browsers do.
      t += image.duration && image.duration > 10_000 ? image.duration / 1e6 : 0.1
      frames.push(await createImageBitmap(image))
      image.close()
    }
    return new AnimatedPicture(frames, starts, t)
  } catch {
    return createImageBitmap(new Blob([data]), { imageOrientation: 'from-image' })
  } finally { dec?.close() }
}

export async function decodeAudio(item: MediaItem, ctx: BaseAudioContext): Promise<AudioBuffer | null> {
  const res = await fetch(mediaURL(item))
  if (!res.ok) return null
  try { return await ctx.decodeAudioData(await res.arrayBuffer()) } catch { return null }
}

/** Facts about a file, read when it is imported. */
export async function probeMedia(path: string): Promise<{ kind: 'video' | 'audio' | 'image'; duration: number; width?: number; height?: number } | null> {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (['png', 'apng', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'heic', 'avif'].includes(ext)) return { kind: 'image', duration: 5 }
  const input = new Input({ formats: ALL_FORMATS, source: new UrlSource(mediaURL(path)) })
  try {
    const video = await input.getPrimaryVideoTrack()
    const duration = await input.computeDuration()
    if (video) return { kind: 'video', duration, width: await video.getDisplayWidth(), height: await video.getDisplayHeight() }
    if (await input.getPrimaryAudioTrack()) return { kind: 'audio', duration }
    return null
  } catch { return null } finally { input.dispose() }
}

/** The stills or animated pictures drawn by a stack of clips, including grouped layers. */
export function clipImageIDs(clips: Clip[]): Set<string> {
  return new Set(clips.flatMap(({ content }) => {
    if ('media' in content) return [content.media._0]
    if ('logo' in content) return [content.logo._0.mediaID]
    return 'carousel' in content ? content.carousel._0.imageIDs : []
  }))
}

/**
 * Frame-accurate sources for export: each video clip decodes exactly the frames the export asks for, in order,
 * with mediabunny (WebCodecs underneath).
 */
export class ExportSources implements FrameSources {
  private images = new Map<string, Picture>()
  private inputs = new Map<string, Input>()
  private iterators = new Map<string, AsyncGenerator<{ canvas: Drawable } | null, void, unknown>>()
  private current = new Map<string, Drawable>()
  private failedImages = new Set<string>()
  private media: Map<string, MediaItem>
  private videoClips: Clip[]

  constructor(private project: Project, private fps: number, private frameCount: number) {
    this.media = new Map(project.media.map((m) => [m.id, m]))
    this.videoClips = project.tracks.filter((t) => t.kind === 'visual' && !t.isHidden).flatMap((t) => t.clips)
      .filter((c) => !c.disabled && contentKind(c.content) === 'media' && this.media.get(contentValue(c.content, 'media')!)?.kind === 'video')
  }

  private spectra = new Map<string, AudioLevels>()

  async load(): Promise<void> {
    for (const id of visualizerAudio(this.project)) {
      const item = this.media.get(id)
      const l = item && await levelsFor(item)
      if (l) this.spectra.set(id, l)
    }
  }

  levels(audioID: string): AudioLevels | undefined { return this.spectra.get(audioID) }

  private async prepareImages(clips: Clip[]) {
    const visible = clipImageIDs(clips)
    // Keep a few reusable stills, plus all plates visible together in the current frame.
    for (const [id, picture] of this.images) {
      if (this.images.size <= 8 || visible.has(id)) continue
      picture.close()
      this.images.delete(id)
    }
    for (const id of visible) {
      const item = this.media.get(id)
      if (item?.kind !== 'image' || this.images.has(id) || this.failedImages.has(id)) continue
      try { this.images.set(id, await loadPicture(mediaURL(item))) }
      catch (error) { this.failedImages.add(id); console.warn('image failed', item.url, error) }
    }
  }

  /** Decodes the video frames visible in frame `n`. Call once per frame, in order. */
  async prepare(n: number): Promise<void> {
    const time = n / this.fps
    this.current.clear()
    const visual = stackedClips(this.project, time)
    await this.prepareImages(visual)
    const activeVideo = this.videoClips.filter((clip) => time >= clip.start && time < clipEnd(clip))
    if (this.iterators.size) {
      const active = new Set(activeVideo.map((clip) => clip.id))
      for (const [id, iterator] of this.iterators) {
        if (active.has(id)) continue
        await iterator.return?.(undefined)
        this.iterators.delete(id)
      }
      const used = new Set(activeVideo.map((clip) => contentValue(clip.content, 'media')))
      for (const [id, input] of this.inputs) {
        if (used.has(id)) continue
        input.dispose()
        this.inputs.delete(id)
      }
    }
    for (const clip of activeVideo) {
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
    const sink = new CanvasSink(track, { poolSize: 0, alpha: await track.canBeTransparent() })
    const fps = this.fps, last = Math.min(this.frameCount, Math.ceil(clipEnd(clip) * fps))
    function* times() { for (let n = firstFrame; n < last; n++) { const t = n / fps; if (t >= clip.start && t < clipEnd(clip)) yield Math.max(0, sourceTime(clip, t - clip.start)) } }
    return sink.canvasesAtTimestamps(times()) as AsyncGenerator<{ canvas: Drawable } | null, void, unknown>
  }

  videoFrame(clip: Clip): Drawable | undefined { return this.current.get(clip.id) }
  image(item: MediaItem, time = 0): Drawable | undefined { const p = this.images.get(item.id); return p && pictureAt(p, time) }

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
