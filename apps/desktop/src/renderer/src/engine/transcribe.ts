// Auto captions: mixes the project's sound, resamples it to 16 kHz mono and has the Whisper worker transcribe it.
import type { Project } from './model'
import { mixAudio } from './audio'
import { decodeAudio } from './media'
import type { Quality, WorkerMessage } from '../workers/transcribe.worker'

export type { Quality }
export type TranscribeProgress = Exclude<WorkerMessage, { type: 'done' } | { type: 'error' }> | { type: 'preparing' }

/** The project's mixed sound as 16 kHz mono samples, what Whisper expects. */
export async function projectAudio16k(project: Project): Promise<Float32Array | null> {
  const probe = new OfflineAudioContext(1, 1, 48000)
  const mix = await mixAudio(project, (item) => decodeAudio(item, probe))
  if (!mix) return null
  const ctx = new OfflineAudioContext(1, Math.ceil(mix.duration * 16000), 16000)
  const src = ctx.createBufferSource()
  src.buffer = mix
  src.connect(ctx.destination)
  src.start()
  return (await ctx.startRendering()).getChannelData(0)
}

let worker: Worker | undefined
let pending: ((e: Error) => void) | undefined
export class Cancelled extends Error { constructor() { super('cancelled') } }

export async function transcribe(
  audio: Float32Array, language: 'bengali' | 'english' | null, quality: Quality, onProgress: (p: TranscribeProgress) => void, cpu = false
): Promise<{ text: string; start: number; end: number }[]> {
  worker ??= new Worker(new URL('../workers/transcribe.worker.ts', import.meta.url), { type: 'module' })
  const w = worker
  return new Promise((resolve, reject0) => {
    const reject = (e: Error) => { pending = undefined; reject0(e) }
    pending = reject
    w.onmessage = (e: MessageEvent<WorkerMessage>) => {
      const m = e.data
      if (m.type === 'done') { pending = undefined; resolve(m.words) }
      else if (m.type === 'error') reject(new Error(m.message))
      else onProgress(m)
    }
    w.onerror = (e) => reject(new Error(e.message))
    w.postMessage({ audio, language, quality, cpu }, [audio.buffer])
  })
}

/** Stops a running transcription (the model is loaded again next time). */
export function cancelTranscription(): void { worker?.terminate(); worker = undefined; pending?.(new Cancelled()) }
