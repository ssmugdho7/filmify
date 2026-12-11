// Live preview sources: one <video>/<audio> element per media clip, kept in step with the playhead. Export does
// not use these (it decodes exact frames instead); the drawing code is the same FrameRenderer either way.
import type { Clip, MediaItem, Project } from '@engine/model'
import { clipEnd, contentKind, contentValue } from '@engine/model'
import type { Drawable, FrameSources } from '@engine/render'
import { audibleClips, gainAt, mergedSpeech, voiceRanges } from '@engine/audio'
import { hasSpeedRamp, rampSpeed, sourceSpan, sourceTime, stackedClips } from '@engine/timing'
import { clipImageIDs, levelsFor, loadPicture, mediaURL, pictureAt, type Picture } from '@engine/media'
import type { AudioLevels } from '@engine/effects'

export class PreviewSources implements FrameSources {
  private elements = new Map<string, HTMLMediaElement>()
  private images = new Map<string, Picture | 'loading'>()
  private visibleImages = new Set<string>()
  private spectra = new Map<string, AudioLevels | 'loading'>()
  private disposed = false
  private project: Project | undefined
  onReady: () => void = () => undefined

  /** Visualizer spectra are analysed once per audio file, in the background. */
  levels(audioID: string): AudioLevels | undefined {
    const l = this.spectra.get(audioID)
    if (l && l !== 'loading') return l
    const item = this.project?.media.find((m) => m.id === audioID)
    if (!l && item) {
      this.spectra.set(audioID, 'loading')
      levelsFor(item).then((x) => { if (!this.disposed && x) { this.spectra.set(audioID, x); this.onReady() } }).catch(() => this.spectra.delete(audioID))
    }
    return undefined
  }

  videoFrame(clip: Clip): Drawable | undefined {
    const el = this.elements.get(clip.id)
    return el instanceof HTMLVideoElement && el.readyState >= 2 ? el : undefined
  }

  image(item: MediaItem, time = 0): Drawable | undefined {
    const img = this.images.get(item.id)
    if (img && img !== 'loading') {
      this.images.delete(item.id)
      this.images.set(item.id, img)
      return pictureAt(img, time)
    }
    if (!img) {
      this.images.set(item.id, 'loading')
      loadPicture(mediaURL(item)).then((b) => {
        if (this.disposed) { b.close(); return }
        this.images.set(item.id, b)
        // Do not evict a layer in the current composition, even for a large overlay or carousel.
        for (const [id, picture] of this.images) {
          if (this.images.size <= 16) break
          if (id === item.id || picture === 'loading' || this.visibleImages.has(id)) continue
          picture.close()
          this.images.delete(id)
        }
        this.onReady()
      }).catch(() => this.images.delete(item.id))
    }
    return undefined
  }

  private element(clip: Clip, item: MediaItem): HTMLMediaElement {
    let el = this.elements.get(clip.id)
    if (!el) {
      el = document.createElement(item.kind === 'video' ? 'video' : 'audio')
      el.crossOrigin = 'anonymous'
      el.preload = 'auto'
      if (el instanceof HTMLVideoElement) el.playsInline = true
      el.src = mediaURL(item)
      el.addEventListener('seeked', () => this.onReady())
      el.addEventListener('loadeddata', () => this.onReady())
      this.elements.set(clip.id, el)
    }
    return el
  }

  /** Puts every media element where the playhead says: playing, paused at the right frame, or stopped. */
  sync(p: Project, time: number, playing: boolean): void {
    this.project = p
    this.visibleImages = clipImageIDs(stackedClips(p, time))
    const media = new Map(p.media.map((m) => [m.id, m]))
    const live = new Set<string>()
    const speech = p.duckLevel === undefined ? [] : mergedSpeech(voiceRanges(p))
    const audible = new Map(audibleClips(p).map((a) => [a.clip.id, a]))
    const visualVideo = p.tracks.filter((t) => t.kind === 'visual' && !t.isHidden).flatMap((t) => t.clips)
      .filter((c) => !c.disabled && contentKind(c.content) === 'media' && media.get(contentValue(c.content, 'media')!)?.kind === 'video')
    const clips = new Map<string, Clip>([...visualVideo.map((c) => [c.id, c] as const), ...[...audible.values()].map((a) => [a.clip.id, a.clip] as const)])

    for (const clip of clips.values()) {
      // Prime nearby cuts and release media outside the playhead's neighborhood.
      if (time < clip.start - 1.25 || time >= clipEnd(clip) + .25) continue
      const item = media.get(contentValue(clip.content, 'media')!)
      if (!item) continue
      live.add(clip.id)
      const el = this.element(clip, item)
      const active = time >= clip.start && time < clipEnd(clip)
      // Preload the frame a clip starts on, so cuts don't flash black.
      const local = active ? time - clip.start : 0
      const target = Math.min(sourceTime(clip, local), clip.sourceIn + sourceSpan(clip))
      const a = audible.get(clip.id)
      el.muted = !a
      if (a) el.volume = Math.min(Math.max(gainAt(clip, time, speech, a.isMusic ? p.duckLevel : undefined), 0), 1)
      const rate = hasSpeedRamp(clip) ? rampSpeed(clip.speedRamp!, local / clip.duration) : clip.speed
      el.playbackRate = Math.min(Math.max(rate, 0.0625), 16)
      if (playing && active) {
        if (el.paused) { el.currentTime = target; el.play().catch(() => undefined) }
        else if (Math.abs(el.currentTime - target) > 0.25) el.currentTime = target
      } else {
        if (!el.paused) el.pause()
        if (Math.abs(el.currentTime - target) > 0.01 && !el.seeking) el.currentTime = target
      }
    }
    for (const [id, el] of this.elements) if (!live.has(id)) { el.pause(); el.removeAttribute('src'); el.load(); this.elements.delete(id) }
  }

  dispose(): void {
    this.disposed = true
    this.onReady = () => undefined
    for (const element of this.elements.values()) { element.pause(); element.removeAttribute('src'); element.load() }
    for (const image of this.images.values()) if (image !== 'loading') image.close()
    this.elements.clear()
    this.images.clear()
    this.spectra.clear()
  }

  pauseAll(): void { for (const el of this.elements.values()) el.pause() }
}
