// Logo, 3D carousel and music-video helpers (ports of AppState+Layers.swift and MusicVideo in Sheets.swift).
import type { AspectPreset, Clip, LogoLayer, MediaItem, Project, VisualizerLayer } from './model'
import { mediaContent, newClip, newProject, newTrack, pathToFileURL, projectDuration, rgba, uuid } from './model'

/** The "Logo" track (above every other visual track), added when missing. */
export function logoTrackIndex(p: Project): number {
  const i = p.tracks.findIndex((t) => t.kind === 'visual' && t.name === 'Logo')
  if (i >= 0) return i
  const at = p.tracks.map((t) => t.kind).lastIndexOf('visual') + 1
  p.tracks.splice(at, 0, newTrack('visual', 'Logo'))
  return at
}

export const logoLayer = (mediaID: string, watermark = false): LogoLayer => watermark
  ? { mediaID, corner: 'bottomRight', size: 0.12, margin: 0.03, opacity: 0.55, intro: 'none', outro: 'none' }
  : { mediaID, corner: 'topRight', size: 0.16, margin: 0.04, opacity: 1, intro: 'pop', outro: 'fade' }

/** Adds the picture as a logo for the whole video; returns the new clip. */
export function addLogo(p: Project, path: string, watermark = false): Clip {
  const item: MediaItem = { id: uuid(), url: pathToFileURL(path), kind: 'image', duration: 5 }
  const hasContent = p.tracks.some((t) => t.clips.length)
  const clip = newClip({ logo: { _0: logoLayer(item.id, watermark) } }, 0, Math.max(hasContent ? projectDuration(p) : 0, 3))
  p.media.push(item)
  p.tracks[logoTrackIndex(p)].clips.push(clip)
  return clip
}

/** A turning ring of all the project's photos. */
export function carouselClip(p: Project, start: number): Clip | null {
  const ids = p.media.filter((m) => m.kind === 'image').map((m) => m.id)
  return ids.length ? newClip({ carousel: { _0: { imageIDs: ids, layout: 'ring', secondsPerTurn: 8 } } }, start, 8) : null
}

/** Photo with a slow zoom, an audio visualizer on top, and the song with fades. */
export function musicVideoProject(imagePath: string, audioPath: string, duration: number, style: VisualizerLayer['style'], aspect: AspectPreset): Project {
  const p = newProject()
  p.aspect = aspect
  p.name = audioPath.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, '')
  const img: MediaItem = { id: uuid(), url: pathToFileURL(imagePath), kind: 'image', duration }
  const aud: MediaItem = { id: uuid(), url: pathToFileURL(audioPath), kind: 'audio', duration }
  p.media = [img, aud]
  const bg = newClip(mediaContent(img.id), 0, duration)
  bg.keyframes = [
    { id: uuid(), time: 0, transform: { x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 }, easing: 'easeInOut' },
    { id: uuid(), time: duration, transform: { x: 0.5, y: 0.5, scale: 1.15, rotation: 0, opacity: 1 }, easing: 'linear' }
  ]
  p.tracks[0].clips = [bg]
  p.tracks[1].clips = [newClip({ visualizer: { _0: { audioID: aud.id, style, color: rgba(1, 1, 1) } } }, 0, duration)]
  p.tracks[2].clips = [newClip(mediaContent(aud.id), 0, duration, { fadeIn: 1, fadeOut: 2 })]
  return p
}
