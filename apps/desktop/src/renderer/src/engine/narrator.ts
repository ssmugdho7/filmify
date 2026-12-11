import type { SpeechLanguage } from '../../../speechModels'
import type { NarrationMessage, NarrationRequest } from '../workers/narration.worker'
import type { DeliveryStyle, NarrationTake, Speaker } from './narrationPlan'

export const LOCAL_VOICES = (['bn', 'en'] as const).flatMap((language) =>
  (['female', 'male'] as const).map((speaker) => ({
    id: `filmify-${language}-${speaker}`, languageCode: language === 'bn' ? 'bn-IN' : 'en-IN',
    name: `${language === 'bn' ? 'Bangla' : 'English'} · ${speaker === 'female' ? 'Female' : 'Male'} · Filmify`,
    language, speaker
  })))

export const localVoice = (id: string) => LOCAL_VOICES.find((voice) => voice.id === id)

let worker: Worker | undefined
let pending: ((error: Error) => void) | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let queue = Promise.resolve()

export function releaseNarrator() {
  clearTimeout(idle)
  pending?.(new DOMException('Narration cancelled', 'AbortError'))
  worker?.terminate()
  worker = undefined
}

function voiceAudio(request: NarrationRequest, signal?: AbortSignal): Promise<Extract<NarrationMessage, { type: 'result' }>> {
  signal?.throwIfAborted()
  clearTimeout(idle)
  const active = worker ??= new Worker(new URL('../workers/narration.worker.ts', import.meta.url), { type: 'module' })
  return new Promise((resolve, reject) => {
    const abort = () => releaseNarrator()
    const stop = () => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      pending = undefined
      active.onmessage = null
      active.onerror = null
    }
    const fail = (error: Error) => { stop(); reject(error) }
    const timeout = setTimeout(() => {
      fail(new Error('The local voice took too long to respond. Try a shorter script.'))
      releaseNarrator()
    }, 240_000)
    pending = fail
    signal?.addEventListener('abort', abort, { once: true })
    active.onerror = (event) => { fail(new Error(event.message || 'Could not start the local voice.')); releaseNarrator() }
    active.onmessage = ({ data }: MessageEvent<NarrationMessage>) => {
      stop()
      idle = setTimeout(releaseNarrator, 25_000)
      if (data.type === 'error') reject(new Error(data.message))
      else resolve(data)
    }
    active.postMessage(request)
  })
}

function encodeMono(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const rate = 24000
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const tag = (at: number, name: string) => { for (let i = 0; i < name.length; i++) view.setUint8(at + i, name.charCodeAt(i)) }
  tag(0, 'RIFF'); view.setUint32(4, view.byteLength - 8, true); tag(8, 'WAVE'); tag(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true)
  view.setUint16(34, 16, true); tag(36, 'data'); view.setUint32(40, view.byteLength - 44, true)
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true)
  return new Uint8Array(view.buffer)
}

function queuedAudio(request: NarrationRequest, signal?: AbortSignal) {
  const next = queue.then(() => voiceAudio(request, signal))
  queue = next.then(() => undefined, () => undefined)
  return next
}

export async function speakLocal(
  text: string, language: SpeechLanguage, speaker: Speaker, style: DeliveryStyle, rate: number, signal?: AbortSignal
): Promise<NarrationTake> {
  const { samples, phrases } = await queuedAudio({ text, language, speaker, style, rate }, signal)
  signal?.throwIfAborted()
  const path = await window.api.generatedPath('wav')
  await window.api.writeBytes(path, encodeMono(samples))
  return { path, duration: samples.length / 24000, phrases }
}

export async function previewLocal(
  text: string, language: SpeechLanguage, speaker: Speaker, style: DeliveryStyle, signal?: AbortSignal, rate = 1
): Promise<Blob> {
  const { samples } = await queuedAudio({ text, language, speaker, style, rate }, signal)
  signal?.throwIfAborted()
  return new Blob([encodeMono(samples)], { type: 'audio/wav' })
}
