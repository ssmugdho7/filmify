// MP4 export: frames drawn by FrameRenderer, encoded with WebCodecs (H.264 through the system encoder where there
// is one) and written by mediabunny. Sound is mixed offline with Web Audio and encoded as AAC. No GPL code involved.
import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget,
  canEncodeAudio, getFirstEncodableVideoCodec, type StreamTargetChunk, type VideoCodec
} from 'mediabunny'
import type { Project } from './model'
import { projectDuration } from './model'
import { FrameRenderer } from './render'
import { ExportSources, decodeAudio } from './media'
import { mixAudio } from './audio'
import { MASTER, reframe, resolvePreset, type PlatformPreset, type ReframeMode } from './presets'

export interface ExportOptions {
  /** Where the file goes: a stream of positioned writes, or omitted to get the bytes back. */
  writable?: WritableStream<StreamTargetChunk>
  videoBitrate?: number
  frameRate?: number
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
  /** Platform size, frame rate and bitrate; default: the project's own canvas. */
  preset?: PlatformPreset
  /** How the project is fitted into a different shape. */
  reframe?: ReframeMode
}

export interface ExportResult { hardware: boolean; codec: VideoCodec; audioCodec: string | null; frames: number; seconds: number; bytes?: Uint8Array }

export async function exportMP4(project: Project, opts: ExportOptions = {}): Promise<ExportResult> {
  const renderer = new FrameRenderer(project)
  const preset = resolvePreset(opts.preset ?? MASTER, project)
  const { width, height } = preset
  const fps = opts.frameRate ?? preset.fps
  const sameShape = width === renderer.width && height === renderer.height
  const duration = projectDuration(project)
  const frames = Math.max(1, Math.round(duration * fps))
  const bitrate = opts.videoBitrate ?? (opts.preset ? preset.videoBitrateMbps * 1_000_000 : Math.round(width * height * fps * 0.17)) // ~10 Mbps at 1080p30

  // Prefer the system's hardware encoder (VideoToolbox on Mac, Media Foundation on Windows); fall back to software.
  // 4K presets ask for HEVC; use it when the hardware can, else H.264.
  const wantHevc = preset.codec === 'hevc'
  const tryHw = async (c: string) => (await VideoEncoder.isConfigSupported({ codec: c, width, height, bitrate, framerate: fps, hardwareAcceleration: 'prefer-hardware' }).catch(() => ({ supported: false }))).supported
  const hwHevc = wantHevc && (await tryHw('hvc1.1.6.L153.B0'))
  const hwAvc = !hwHevc && (await tryHw(width * height > 1920 * 1088 ? 'avc1.640033' : 'avc1.640028'))
  const hardwareAcceleration: 'prefer-hardware' | 'no-preference' = hwHevc || hwAvc ? 'prefer-hardware' : 'no-preference'
  const codec: VideoCodec | null = hwHevc ? 'hevc' : hwAvc ? 'avc' : await getFirstEncodableVideoCodec(['avc', 'hevc'], { width, height, bitrate })
  if (!codec) throw new Error('This computer cannot encode H.264 or HEVC video.')

  const target = opts.writable ? new StreamTarget(opts.writable, { chunked: true }) : new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: opts.writable ? false : 'in-memory' }), target })

  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })!
  // A different shape is drawn at the project's size first, then reframed into the output.
  const stage = sameShape ? canvas : new OffscreenCanvas(renderer.width, renderer.height)
  const stageCtx = sameShape ? ctx : stage.getContext('2d', { alpha: false })!
  const video = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2, latencyMode: 'quality', hardwareAcceleration })
  output.addVideoTrack(video, { frameRate: fps })

  // Mix sound first so the audio track is known before the file starts.
  const mixCtx = new OfflineAudioContext(2, 1, 48000)
  const mix = await mixAudio(project, (item) => decodeAudio(item, mixCtx))
  let audio: AudioBufferSource | undefined
  let audioCodec: string | null = null
  if (mix) {
    audioCodec = (await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000 })) ? 'aac' : 'opus'
    audio = new AudioBufferSource({ codec: audioCodec as 'aac' | 'opus', bitrate: 192_000 })
    output.addAudioTrack(audio)
  }

  const sources = new ExportSources(project, fps, frames)
  await sources.load()
  await output.start()
  try {
    for (let n = 0; n < frames; n++) {
      if (opts.signal?.aborted) throw new DOMException('Export cancelled', 'AbortError')
      await sources.prepare(n)
      renderer.render(stageCtx, n / fps, sources)
      if (!sameShape) reframe(ctx, stage, renderer.width, renderer.height, width, height, opts.reframe ?? 'blurFill')
      await video.add(n / fps, 1 / fps)
      if (n % 5 === 0) opts.onProgress?.((n / frames) * (mix ? 0.95 : 1))
    }
    video.close()
    if (audio && mix) { await audio.add(mix); audio.close() }
    await output.finalize()
  } catch (e) {
    await output.cancel().catch(() => undefined)
    throw e
  } finally {
    await sources.dispose()
  }
  opts.onProgress?.(1)
  const bytes = target instanceof BufferTarget && target.buffer ? new Uint8Array(target.buffer) : undefined
  return { hardware: hardwareAcceleration === 'prefer-hardware', codec, audioCodec, frames, seconds: frames / fps, bytes }
}

/** One frame as PNG or JPEG. */
export async function exportFrame(project: Project, time: number, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  const renderer = new FrameRenderer(project)
  const canvas = new OffscreenCanvas(renderer.width, renderer.height)
  const fps = project.fps
  const n = Math.round(time * fps)
  const sources = new ExportSources(project, fps, n + 1)
  await sources.load()
  try {
    await sources.prepare(n)
    renderer.render(canvas.getContext('2d')!, n / fps, sources)
  } finally { await sources.dispose() }
  return canvas.convertToBlob({ type, quality: 0.92 })
}
