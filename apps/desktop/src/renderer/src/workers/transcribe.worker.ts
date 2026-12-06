// Speech to text with word timings, in a worker so the editor stays responsive. Whisper models (MIT) run with
// ONNX Runtime Web: on the GPU through WebGPU where available, otherwise on the CPU (WASM).
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

export type Quality = 'fast' | 'best'
export interface TranscribeRequest { audio: Float32Array; language: 'bengali' | 'english' | null; quality: Quality; /** Tests only: skip the GPU. */ cpu?: boolean }
export type WorkerMessage =
  | { type: 'status'; stage: 'loading' | 'transcribing'; device: string; model: string }
  | { type: 'download'; file: string; loaded: number; total: number }
  | { type: 'done'; words: { text: string; start: number; end: number }[]; text: string }
  | { type: 'error'; message: string }

// Everything comes from the app: model files through media://hf (downloaded once, then offline), runtime files bundled.
env.allowLocalModels = false
env.useBrowserCache = false
// Model files keep their normal Hugging Face URLs (the library only probes http(s) URLs for optional files), but every
// request goes through the app's media://hf/ protocol, which downloads each file once and serves it from disk.
const HF = 'https://huggingface.co/'
env.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  return fetch(url.startsWith(HF) ? 'media://hf/' + url.slice(HF.length) : url, init)
}
if (env.backends.onnx.wasm) env.backends.onnx.wasm.wasmPaths = { mjs: ortMjs, wasm: ortWasm }

const MODELS: Record<Quality, string> = {
  fast: 'onnx-community/whisper-small_timestamped',
  best: 'onnx-community/whisper-large-v3-turbo_timestamped'
}

let cached: { key: string; asr: AutomaticSpeechRecognitionPipeline } | undefined
const post = (m: WorkerMessage) => self.postMessage(m)

async function gpu(): Promise<{ ok: boolean; f16: boolean }> {
  try {
    const adapter = await (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu?.requestAdapter()
    return { ok: !!adapter, f16: !!adapter?.features.has('shader-f16') }
  } catch { return { ok: false, f16: false } }
}

/**
 * Which weight files to load: only variants published in both repos (checked against the Hugging Face file lists).
 * Download sizes: Fast ≈ 250–320 MB, Best ≈ 565 MB on a GPU with f16 (up to ~870 MB on CPU only).
 */
export function pickDtype(quality: Quality, g: { ok: boolean; f16: boolean }): { encoder_model: string; decoder_model_merged: string } {
  if (quality === 'fast') {
    if (g.ok && g.f16) return { encoder_model: 'fp16', decoder_model_merged: 'q4f16' }
    if (g.ok) return { encoder_model: 'q4', decoder_model_merged: 'q4' }
    return { encoder_model: 'q8', decoder_model_merged: 'q8' }
  }
  if (g.ok && g.f16) return { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' }
  if (g.ok) return { encoder_model: 'q4', decoder_model_merged: 'q4' }
  return { encoder_model: 'q4', decoder_model_merged: 'q8' }
}

async function load(quality: Quality, cpu = false) {
  const g = cpu ? { ok: false, f16: false } : await gpu()
  const device = g.ok ? 'webgpu' : 'wasm'
  const model = MODELS[quality]
  const key = `${model}|${device}`
  if (cached?.key === key) return { asr: cached.asr, device, model }
  post({ type: 'status', stage: 'loading', device, model })
  const dtype = pickDtype(quality, g)
  const asr = (await pipeline('automatic-speech-recognition', model, {
    device, dtype: dtype as never,
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status === 'progress' && p.file) post({ type: 'download', file: p.file, loaded: p.loaded ?? 0, total: p.total ?? 0 })
    }
  })) as AutomaticSpeechRecognitionPipeline
  cached = { key, asr }
  return { asr, device, model }
}

self.onmessage = async (e: MessageEvent<TranscribeRequest>) => {
  try {
    const { asr, device, model } = await load(e.data.quality, e.data.cpu)
    post({ type: 'status', stage: 'transcribing', device, model })
    const out = (await asr(e.data.audio, {
      return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5,
      ...(e.data.language ? { language: e.data.language, task: 'transcribe' } : {})
    } as never)) as { text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }
    const words = (out.chunks ?? []).map((c, i, all) => ({
      text: c.text.trim(), start: c.timestamp[0], end: c.timestamp[1] ?? all[i + 1]?.timestamp[0] ?? c.timestamp[0] + 0.3
    })).filter((w) => w.text)
    post({ type: 'done', words, text: out.text })
  } catch (err) {
    post({ type: 'error', message: String((err as Error)?.message ?? err) })
  }
}
