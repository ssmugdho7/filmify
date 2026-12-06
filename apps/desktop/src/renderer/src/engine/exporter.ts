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

export interface ExportOptions {
  /** Where the file goes: a stream of positioned writes, or omitted to get the bytes back. */
  writable?: WritableStream<StreamTargetChunk>
  videoBitrate?: number
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

export interface ExportResult { hardware: boolean; codec: VideoCodec; audioCodec: string | null; frames: number; seconds: number; bytes?: Uint8Array }

export async function exportMP4(project: Project, opts: ExportOptions = {}): Promise<ExportResult> {
  const renderer = new FrameRenderer(project)
  const { width, height } = renderer
  const fps = project.fps
  const duration = projectDuration(project)
  const frames = Math.max(1, Math.round(duration * fps))
  const bitrate = opts.videoBitrate ?? Math.round(width * height * fps * 0.17) // ~10 Mbps at 1080p30

  // Prefer the system's hardware encoder (VideoToolbox on Mac, Media Foundation on Windows); fall back to software.
  const hw = await VideoEncoder.isConfigSupported({ codec: 'avc1.640034', width, height, bitrate, framerate: fps, hardwareAcceleration: 'prefer-hardware' }).catch(() => ({ supported: false }))
  const hardwareAcceleration: 'prefer-hardware' | 'no-preference' = hw.supported ? 'prefer-hardware' : 'no-preference'
  const codec: VideoCodec | null = hw.supported ? 'avc' : await getFirstEncodableVideoCodec(['avc', 'hevc'], { width, height, bitrate })
  if (!codec) throw new Error('This computer cannot encode H.264 or HEVC video.')

  const target = opts.writable ? new StreamTarget(opts.writable, { chunked: true }) : new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: opts.writable ? false : 'in-memory' }), target })

  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })!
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
      renderer.render(ctx, n / fps, sources)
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
