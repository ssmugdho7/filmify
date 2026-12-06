// Script → scenes → voice-over → timed captions → timeline (port of ScriptToVideo.swift).
// Each paragraph (or sentence, for a one-paragraph script) is a scene. Scenes cycle through the picked photos and
// videos (photos get a slow zoom); with none, coloured backgrounds. Voice-over goes on a "Voice" track so music ducks.
import { chunkCues, captionStyle } from './captions'
import type { AspectPreset, CaptionStyleID, CaptionWord, Clip, MediaItem, Project, Track } from './model'
import { identityTransform, mediaContent, newClip, newProject, newTrack, pathToFileURL, rgba, solidContent, uuid } from './model'
import { probeMedia } from './media'

export function scenes(script: string): string[] {
  const paras = script.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  if (paras.length > 1) return paras
  const out: string[] = []
  let cur = ''
  for (const ch of script) { cur += ch; if ('.!?।'.includes(ch)) { if (cur.trim()) out.push(cur.trim()); cur = '' } }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** We know the exact words, so spread them over the audio by length (Auto Caption can align them precisely later). */
export function estimateWordTimings(text: string, start: number, duration: number): CaptionWord[] {
  const tokens = text.split(/\s+/).filter(Boolean)
  const total = tokens.reduce((a, w) => a + [...w].length + 1, 0)
  let t = start
  return tokens.map((w) => { const d = (duration * ([...w].length + 1)) / Math.max(total, 1); const word = { text: w, start: t, end: t + d }; t += d; return word })
}

/** The project's "Voice" track, added after the music track when missing. */
export function voiceTrack(p: Project): Track {
  let t = p.tracks.find((x) => x.kind === 'audio' && x.name === 'Voice')
  if (!t) {
    t = newTrack('audio', 'Voice')
    const music = p.tracks.findIndex((x) => x.kind === 'audio')
    p.tracks.splice(music >= 0 ? music + 1 : p.tracks.length, 0, t)
  }
  return t
}

export interface ScriptToVideoRequest {
  script: string
  aspect: AspectPreset
  captionStyle: CaptionStyleID
  visuals: MediaItem[]
  /** Speaks one scene and returns the audio file path. */
  speak: (text: string) => Promise<string>
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

const PALETTE = [rgba(0.1, 0.12, 0.3), rgba(0.35, 0.1, 0.4), rgba(0.05, 0.3, 0.3)]

export async function buildScriptVideo(req: ScriptToVideoRequest): Promise<Project> {
  const p = newProject()
  p.name = req.script.trim().split(/\s+/).slice(0, 5).join(' ').slice(0, 40) || 'Script video'
  p.aspect = req.aspect
  p.captionStyle = req.captionStyle
  p.media = [...req.visuals]
  p.duckLevel = 0.25
  const voice = voiceTrack(p)
  const list = scenes(req.script)
  let t = 0
  const words: CaptionWord[] = []
  for (const [i, scene] of list.entries()) {
    if (req.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    const path = await req.speak(scene)
    const dur = (await probeMedia(path))?.duration
    if (!dur) throw new Error('The voice-over file could not be read.')
    const length = Math.max(dur + 0.3, 1.5)
    const item: MediaItem = { id: uuid(), url: pathToFileURL(path), kind: 'audio', duration: dur }
    p.media.push(item)
    voice.clips.push(newClip(mediaContent(item.id), t, dur))
    let visual: Clip
    if (req.visuals.length) {
      const v = req.visuals[i % req.visuals.length]
      visual = newClip(mediaContent(v.id), t, length)
      if (v.kind === 'image') visual.keyframes = [
        { id: uuid(), time: 0, transform: identityTransform(), easing: 'easeInOut' },
        { id: uuid(), time: length, transform: { ...identityTransform(), scale: 1.12 }, easing: 'linear' }
      ]
    } else visual = newClip(solidContent(PALETTE[i % PALETTE.length]), t, length)
    visual.transitionIn = i === 0 ? 'crossfade' : 'zoomBlur'
    p.tracks[0].clips.push(visual)
    words.push(...estimateWordTimings(scene, t, dur))
    t += length
    req.onProgress?.(i + 1, list.length)
  }
  p.captions = chunkCues(words, captionStyle(p.captionStyle).maxWordsPerLine)
  return p
}
