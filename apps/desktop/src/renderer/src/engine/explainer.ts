import { ART_HEIGHT, ART_WIDTH, drawExplainerPlate, EXPLAINER_SUBJECT_MOTION, type ArtPlate, type ExplainerArt } from './explainerArt'
import { chooseExplainerArt, explainerFocus } from './explainerIllustration'
import { captionStyle, chunkCues } from './captions'
import { loadImage, mediaURL, probeMedia } from './media'
import { ASPECTS, identityTransform, mediaContent, newClip, newProject, newShapeLayer, newTextLayer, newTrack, pathToFileURL, rgba, shapeContent, textContent, uuid, type CaptionWord, type Clip, type MediaItem, type Project } from './model'
import type { NarrationTake } from './narrationPlan'
import { estimateWordTimings, voiceTrack } from './scriptToVideo'

export const EXPLAINER_ASPECTS = ['portrait9x16', 'landscape16x9', 'square1x1'] as const
export type ExplainerAspect = (typeof EXPLAINER_ASPECTS)[number]

const FLOW_PATHS = {
  roots: [[119, 439], [142, 402], [178, 355], [186, 323]],
  trunk: [[178, 455], [178, 382], [178, 304], [178, 223]],
  water: [[263, 422], [274, 384], [287, 340], [282, 288]]
} satisfies Partial<Record<ExplainerArt, [number, number][]>>

export const EXPLAINER_MAX_SCENES = 18
export const EXPLAINER_MAX_INPUT = 4200
const WORDS_PER_SCENE = 26

export const EXPLAINER_SAMPLE = {
  en: {
    title: 'How a tree drinks',
    script: 'A tree has no mouth. So how does water reach its leaves?\n\nFine roots take in water from the soil around them.\n\nWater travels through tiny tubes inside the trunk, all the way up to the leaves.\n\nAs water evaporates from the leaves, it helps pull more water up from the roots.'
  },
  bn: {
    title: 'গাছ কীভাবে পানি পান করে?',
    script: 'গাছের তো মুখ নেই। তাহলে পাতায় পানি পৌঁছায় কীভাবে?\n\nমাটির ভেতর চিকন শিকড় চারপাশ থেকে পানি শোষণ করে।\n\nকাণ্ডের ভেতর সরু নালির মধ্য দিয়ে পানি ওপরে পাতায় পৌঁছায়।\n\nপাতা থেকে পানি বাষ্প হয়ে বেরিয়ে গেলে শিকড়ের দিক থেকে আরও পানি ওপরে উঠতে পারে।'
  }
}

export interface ExplainerScene {
  narration: string
  art: ExplainerArt
  imagePath?: string
}

export function explainerLanguage(text: string): 'bn' | 'en' {
  return /[ঀ-৿]/.test(text) ? 'bn' : 'en'
}

/** Newlines separate shots. A continuous script is split into sentences. Long paragraphs get editorial-sized beats. */
export function planExplainer(script: string, title: string): ExplainerScene[] {
  const lines = script.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const segmenter = new Intl.Segmenter(explainerLanguage(script), { granularity: 'sentence' })
  const scenes = lines.flatMap((line) => {
    const sentences = Array.from(segmenter.segment(line), ({ segment }) => segment.trim()).filter(Boolean)
    if (lines.length > 1 && line.split(/\s+/).length <= WORDS_PER_SCENE) return [line]
    return sentences.flatMap(splitLongSentence)
  })
  return scenes.map((narration, index) => ({
    narration, art: chooseExplainerArt(narration, title, scenes.slice(Math.max(0, index - 1), index + 2).filter((line) => line !== narration))
  }))
}

function splitLongSentence(text: string): string[] {
  const words = text.split(/\s+/)
  if (words.length <= WORDS_PER_SCENE) return [text]
  // Evenly sized beats avoid a final shot with only one word.
  const size = Math.ceil(words.length / Math.ceil(words.length / WORDS_PER_SCENE))
  const result: string[] = []
  for (let i = 0; i < words.length; i += size) result.push(words.slice(i, i + size).join(' '))
  return result
}

export function explainerDimensions(aspect: ExplainerAspect, scale = 1) {
  const { width, height } = ASPECTS[aspect]
  return { width: width * scale / 3, height: height * scale / 3 }
}

export function makeExplainerCanvas(aspect: ExplainerAspect, scale = 1): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const { width, height } = explainerDimensions(aspect, scale)
  canvas.width = width
  canvas.height = height
  return canvas
}

export const explainerImage = (path: string) => loadImage(mediaURL(path))

export function explainerSceneDuration(narration: string) {
  const wordsPerSecond = explainerLanguage(narration) === 'bn' ? 2.35 : 2.7
  return Math.max(2.8, narration.split(/\s+/).length / wordsPerSecond + 0.3)
}

export function explainerHead(text: string, aspect: ExplainerAspect) {
  const wide = aspect === 'landscape16x9'
  return newTextLayer(text, {
    fontName: 'Hind Siliguri Bold', fontSize: text.length > 48 ? 71 : 92,
    wrap: wide ? 0.42 : 0.82, color: rgba(1, 0.94, 0.81), stroke: rgba(0.07, 0.13, 0.13, 0.8),
    strokeWidth: 5, animation: 'fadeUp'
  })
}

export const explainerHeadlinePosition = (aspect: ExplainerAspect) =>
  aspect === 'landscape16x9' ? { x: 0.73, y: 0.46 } : { x: 0.5, y: 0.155 }

export function explainerMotion(clip: Clip) {
  const { entrance, settle, exit } = EXPLAINER_SUBJECT_MOTION
  const base = identityTransform()
  clip.keyframes = [
    { id: uuid(), time: 0, transform: { ...base, ...entrance }, easing: 'linear' },
    { id: uuid(), time: Math.min(0.58, clip.duration / 3), transform: { ...base, ...settle }, easing: 'easeOut' },
    { id: uuid(), time: clip.duration, transform: { ...base, ...exit }, easing: 'easeInOut' }
  ]
  return clip
}

export function explainerFlow(scene: ExplainerScene, aspect: ExplainerAspect, start: number, duration: number) {
  if (scene.imagePath || !(scene.art in FLOW_PATHS)) return null
  const points = FLOW_PATHS[scene.art as keyof typeof FLOW_PATHS]
  const { width, height } = ASPECTS[aspect]
  const center = aspect === 'landscape16x9' ? 0.28 : 0.5
  const base = identityTransform()
  const marker = newShapeLayer('circle')
  marker.size = { width: 25, height: 25 }
  marker.fill = rgba(0.50, 1, 0.89)
  marker.stroke = rgba(1, 1, 0.83)
  marker.strokeWidth = 2
  const span = Math.min(duration * 0.72, 2.8)
  const at = Math.min(duration * 0.1, 0.4)
  const positions = points.map(([x, y], i) => ({
    id: uuid(), time: at + i * span / (points.length - 1), easing: 'linear' as const,
    transform: {
      ...base, x: center + (x - ART_WIDTH / 2) * height / (ART_HEIGHT * width),
      y: y / ART_HEIGHT, opacity: i ? 1 : 0
    }
  }))
  const last = positions.at(-1)!
  return newClip(shapeContent(marker), start, duration, {
    keyframes: [...positions, { ...last, id: uuid(), time: Math.min(duration, last.time + 0.32),
      transform: { ...last.transform, opacity: 0 } }]
  })
}

async function makePlate(canvas: HTMLCanvasElement, scene: ExplainerScene, index: number, plate: ArtPlate, image?: ImageBitmap): Promise<MediaItem> {
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  drawExplainerPlate(ctx, scene.art, index, plate, scene.narration, image)
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not render the illustration.')), 'image/png')
  })
  const path = await window.api.generatedPath('png')
  await window.api.writeBytes(path, new Uint8Array(await blob.arrayBuffer()))
  return { id: uuid(), url: pathToFileURL(path), kind: 'image', duration: 5, label: plate === 'subject' ? explainerFocus(scene.narration) : undefined }
}

interface ExplainerRequest {
  title: string
  scenes: ExplainerScene[]
  aspect: ExplainerAspect
  narrationPath?: string
  speak?: (text: string) => Promise<string | NarrationTake>
  onProgress: (done: number) => void
  signal: AbortSignal
}

export async function buildExplainer(req: ExplainerRequest): Promise<Project> {
  const project = newProject()
  project.name = req.title
  project.aspect = req.aspect
  project.captionStyle = 'boldPop'
  project.tracks[1].name = 'Illustrations'
  const headlines = newTrack('visual', 'Headline')
  const emphasis = newTrack('visual', 'Motion accents')
  project.tracks.splice(2, 0, emphasis, headlines)
  const voice = req.speak || req.narrationPath ? voiceTrack(project) : null
  const canvas = makeExplainerCanvas(req.aspect, 2)
  const weights = req.scenes.map(({ narration }) => explainerSceneDuration(narration))
  const totalWeight = weights.reduce((sum, value) => sum + value, 0)
  let recordingDuration = 0
  if (req.narrationPath && voice) {
    const recording = await probeMedia(req.narrationPath)
    if (!recording || recording.kind === 'image' || recording.duration <= 0) throw new Error('The narration file could not be read.')
    recordingDuration = recording.duration
    if (recordingDuration < req.scenes.length * 0.7) throw new Error('The recording is too short for this many scenes.')
    const audio: MediaItem = { id: uuid(), url: pathToFileURL(req.narrationPath), kind: 'audio', duration: recordingDuration }
    project.media.push(audio)
    voice.clips.push(newClip(mediaContent(audio.id), 0, recordingDuration))
  }
  const backgrounds = new Map<ExplainerArt, MediaItem>()
  const captions: CaptionWord[] = []
  let start = 0

  for (const [index, scene] of req.scenes.entries()) {
    req.signal.throwIfAborted()
    let audioDuration: number | undefined
    let take: NarrationTake | undefined
    if (req.speak && voice) {
      const spoken = await req.speak(scene.narration)
      take = typeof spoken === 'string' ? undefined : spoken
      const path = typeof spoken === 'string' ? spoken : spoken.path
      audioDuration = take?.duration ?? (await probeMedia(path))?.duration
      if (!audioDuration) throw new Error('The narration file could not be read.')
      const audio: MediaItem = { id: uuid(), url: pathToFileURL(path), kind: 'audio', duration: audioDuration }
      project.media.push(audio)
      voice.clips.push(newClip(mediaContent(audio.id), start, audioDuration))
      req.signal.throwIfAborted()
    }
    const length = recordingDuration
      ? (index === req.scenes.length - 1 ? recordingDuration - start : recordingDuration * weights[index] / totalWeight)
      : audioDuration ? Math.max(audioDuration + (take ? 0 : 0.32), 2.5) : weights[index]
    let background = backgrounds.get(scene.art)
    if (!background) {
      background = await makePlate(canvas, scene, index, 'background')
      backgrounds.set(scene.art, background)
      project.media.push(background)
    }
    project.tracks[0].clips.push(newClip(mediaContent(background.id), start, length))

    const image = scene.imagePath ? await explainerImage(scene.imagePath) : undefined
    let subject: MediaItem
    try { subject = await makePlate(canvas, scene, index, 'subject', image) }
    finally { image?.close() }
    project.media.push(subject)
    project.tracks[1].clips.push(explainerMotion(newClip(mediaContent(subject.id), start, length)))
    const marker = explainerFlow(scene, req.aspect, start, length)
    if (marker) emphasis.clips.push(marker)
    const headline = newClip(textContent(explainerHead(req.title, req.aspect)), start, length)
    headline.baseTransform = { ...headline.baseTransform, ...explainerHeadlinePosition(req.aspect) }
    headlines.clips.push(headline)
    if (take) {
      for (const phrase of take.phrases) captions.push(...estimateWordTimings(phrase.text, start + phrase.start, phrase.end - phrase.start))
    } else captions.push(...estimateWordTimings(scene.narration, start, audioDuration ?? length))
    start += length
    req.onProgress(index + 1)
  }
  req.signal.throwIfAborted()
  if (!emphasis.clips.length) project.tracks = project.tracks.filter((track) => track !== emphasis)
  project.captions = chunkCues(captions, captionStyle(project.captionStyle).maxWordsPerLine, 0.26)
  return project
}
