import { CanvasSource, Mp4OutputFormat, Output, StreamTarget, getFirstEncodableVideoCodec } from 'mediabunny'
import { fileWritable } from '../actions'
import { captionStyle, chunkCues } from './captions'
import { cartoonPainter } from './cartoonArt'
import { CARTOON_MAX_SCENES, cartoonLineLength, type CartoonActor, type CartoonAspect, type CartoonBoard, type CartoonScene, type CartoonStyle } from './cartoonStory'
import { decodeAudio, loadImage, mediaURL } from './media'
import { ASPECTS, mediaContent, newClip, newProject, newTrack, pathToFileURL, uuid, type CaptionWord, type MediaItem, type Project } from './model'
import type { NarrationTake } from './narrationPlan'
import { estimateWordTimings } from './scriptToVideo'

interface Beat {
  start: number
  end: number
  actor?: string
  levels?: Float32Array
  audioStart?: number
}

const FPS = 24

export function cartoonShotFrame(beats: Beat[], time: number, duration: number, rehearse = false) {
  const beat = beats.find(({ start, end }) => time >= start && time < end)
  const level = beat?.levels?.[Math.floor((time - (beat.audioStart ?? beat.start)) * FPS)]
  const mouth = level ?? (rehearse && beat ? Math.abs(Math.sin((time - beat.start) * 15)) * .78 : 0)
  return { time, duration, speaker: beat?.actor, mouth }
}

export function cartoonRehearsal(scene: CartoonScene, minimum = 0) {
  let position = .18
  const beats: Beat[] = scene.lines.map(({ text, actor }) => {
    const start = position
    const end = start + cartoonLineLength(text)
    position = end + .14
    return { start, end, actor }
  })
  return { beats, duration: Math.max(minimum, scene.minimumSeconds ?? 0, 2.5, position + .42) }
}

function mouthLevels(audio: AudioBuffer) {
  const samples = audio.getChannelData(0)
  const step = Math.round(audio.sampleRate / FPS)
  return Float32Array.from({ length: Math.ceil(samples.length / step) }, (_, frame) => {
    let energy = 0, count = 0
    for (let i = frame * step; i < Math.min(samples.length, (frame + 1) * step); i += 4) {
      energy += samples[i] * samples[i]
      count++
    }
    return Math.min(1, Math.max(0, (Math.sqrt(energy / Math.max(1, count)) - .009) * 9))
  })
}

type Speak = (text: string, actor: CartoonActor | undefined) => Promise<NarrationTake | string | null>
interface Request {
  title: string
  board: CartoonBoard
  aspect: CartoonAspect
  style: CartoonStyle
  captions: boolean
  minimumDuration?: number
  signal: AbortSignal
  speak: Speak
  onProgress: (stage: 'voice' | 'video', progress: number) => void
}

interface SoundPart { media: MediaItem; at: number; actor?: string }
interface ShotAudio { beats: Beat[]; length: number; parts: SoundPart[]; captions: CaptionWord[] }

async function prepareSpeech(scene: CartoonScene, actors: Map<string, CartoonActor>, speak: Speak,
  context: OfflineAudioContext, signal: AbortSignal): Promise<ShotAudio> {
  const parts: SoundPart[] = [], beats: Beat[] = [], captions: CaptionWord[] = []
  const open = async (path: string) => {
    const media: MediaItem = { id: uuid(), kind: 'audio', url: pathToFileURL(path), duration: 0 }
    const audio = await decodeAudio(media, context)
    signal.throwIfAborted()
    if (!audio || audio.duration < .1) throw new Error('Filmify could not read the scene audio.')
    media.duration = audio.duration
    return { media, levels: mouthLevels(audio) }
  }
  let position = .18
  if (scene.recording) {
    const { media, levels } = await open(scene.recording)
    const weights = scene.lines.map(({ text }) => cartoonLineLength(text))
    const total = weights.reduce((sum, value) => sum + value, 0)
    parts.push({ media, at: position })
    const audioStart = position
    for (const [i, line] of scene.lines.entries()) {
      const duration = weights[i] / total * media.duration
      beats.push({ actor: line.actor, start: position, end: position + duration, levels, audioStart })
      captions.push(...estimateWordTimings(line.text, position, duration))
      position += duration
    }
    if (!scene.lines.length) position += media.duration
  } else {
    for (const { text, actor } of scene.lines) {
      const person = actor ? actors.get(actor) : undefined
      const take = await speak(text, person)
      signal.throwIfAborted()
      const path = typeof take === 'string' ? take : take?.path
      const sound = path ? await open(path) : undefined
      const duration = sound?.media.duration ?? cartoonLineLength(text)
      if (sound) parts.push({ media: sound.media, at: position, actor })
      if (take && typeof take !== 'string') {
        for (const phrase of take.phrases) captions.push(...estimateWordTimings(phrase.text, position + phrase.start, phrase.end - phrase.start))
      } else {
        captions.push(...estimateWordTimings(text, position, duration))
      }
      beats.push({ actor, start: position, end: position + duration, levels: sound?.levels })
      position += duration + .16
    }
  }
  return { beats, length: Math.ceil(Math.max(2.5, position + .38) * FPS) / FPS, parts, captions }
}

export async function buildCartoon(req: Request): Promise<Project> {
  const scenes = req.board.scenes.filter((scene) => scene.include)
  if (!scenes.length || scenes.length > CARTOON_MAX_SCENES) throw new Error('Choose between 1 and 18 scenes.')
  const project = newProject()
  project.name = req.title
  project.aspect = req.aspect
  project.fps = FPS
  project.captionStyle = 'boldPop'
  project.tracks[0].name = 'Cartoon scenes'
  const dimensions = ASPECTS[req.aspect]
  const width = Math.round(dimensions.width * 2 / 3)
  const height = Math.round(dimensions.height * 2 / 3)
  const bitrate = Math.round(width * height * 3)
  const codec = await getFirstEncodableVideoCodec(['avc'], { width, height, bitrate })
  if (!codec) throw new Error('An H.264 encoder is unavailable on this device.')
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })!
  const audioContext = new OfflineAudioContext(1, 1, 8000)
  const cast = new Map(req.board.cast.map((actor) => [actor.id, actor]))
  const tracks = new Map<string, ReturnType<typeof newTrack>>()
  const captions: CaptionWord[] = []
  let start = 0

  for (const [index, scene] of scenes.entries()) {
    req.signal.throwIfAborted()
    req.onProgress('voice', index / scenes.length)
    const timeline = await prepareSpeech(scene, cast, req.speak, audioContext, req.signal)
    const minimum = Math.max(scene.minimumSeconds ?? 0, (req.minimumDuration ?? 0) / scenes.length)
    timeline.length = Math.max(timeline.length, Math.ceil(minimum * FPS) / FPS)
    const background = scene.background ? await loadImage(mediaURL(scene.background)) : undefined
    let draw: ReturnType<typeof cartoonPainter>
    try { draw = cartoonPainter(width, height, req.style, scene, req.board.cast, background) }
    finally { background?.close() }
    const path = await window.api.generatedPath('mp4', 'cartoon')
    const file = await fileWritable(path, true)
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: false }),
      target: new StreamTarget(file.writable, { chunked: true })
    })
    const source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 })
    let commit = false
    try {
      output.addVideoTrack(source, { frameRate: FPS })
      await output.start()
      const frames = Math.round(timeline.length * FPS)
      for (let i = 0; i < frames; i++) {
        req.signal.throwIfAborted()
        const time = i / FPS
        draw(ctx, cartoonShotFrame(timeline.beats, time, timeline.length))
        await source.add(time, 1 / FPS)
        if (i % 10 === 0) req.onProgress('video', (index + i / frames) / scenes.length)
      }
      await output.finalize()
      req.signal.throwIfAborted()
      commit = true
    } catch (error) { await output.cancel().catch(() => undefined); throw error }
    finally { await file.close(commit) }

    const video: MediaItem = { id: uuid(), kind: 'video', url: pathToFileURL(path), duration: timeline.length, label: `Scene ${index + 1}` }
    project.media.push(video)
    project.tracks[0].clips.push(newClip(mediaContent(video.id), start, timeline.length))
    for (const { media, at, actor } of timeline.parts) {
      const key = scene.recording ? ':recording' : actor ?? ''
      let track = tracks.get(key)
      if (!track) {
        track = newTrack('audio', scene.recording ? 'Scene recordings' : (actor && cast.get(actor)?.name) || 'Narrator')
        tracks.set(key, track)
        project.tracks.splice(project.tracks.length - 1, 0, track)
      }
      project.media.push(media)
      track.clips.push(newClip(mediaContent(media.id), start + at, media.duration))
    }
    for (const word of timeline.captions) captions.push({ ...word, start: word.start + start, end: word.end + start })
    start += timeline.length
  }
  if (req.captions) project.captions = chunkCues(captions, captionStyle(project.captionStyle).maxWordsPerLine, 0.26)
  req.onProgress('video', 1)
  return project
}
