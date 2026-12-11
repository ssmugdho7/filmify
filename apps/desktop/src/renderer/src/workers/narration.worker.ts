// ONNX inference follows Indic Tiny TTS's released text encoder, Euler flow and Vocos pipeline.
// The model weights are fetched by Filmify's pinned media protocol. Input text only enters this worker.
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import ortMjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { speechGraph, type SpeechGraph, type SpeechLanguage } from '../../../speechModels'
import { fft } from '../engine/fft'
import { planNarration, type DeliveryStyle, type Speaker, type SpeechBeat, type SpokenPhrase } from '../engine/narrationPlan'
import bn from './voice-models/bn.json'
import en from './voice-models/en.json'

export interface NarrationRequest { text: string; language: SpeechLanguage; speaker: Speaker; style: DeliveryStyle; rate: number }
export type NarrationMessage = { type: 'result'; samples: Float32Array; phrases: SpokenPhrase[] } | { type: 'error'; message: string }

env.wasm.wasmPaths = { mjs: ortMjs, wasm: ortWasm }
env.wasm.numThreads = 1
env.wasm.proxy = false

const configs = { bn, en }
const RATE = 24000, CHANNELS = 100, FFT = 1024, HOP = 256
const windowSamples = Float64Array.from({ length: FFT }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / FFT))
let language: SpeechLanguage | undefined
let encoder: InferenceSession | undefined
let decoder: InferenceSession | undefined
let vocoder: InferenceSession | undefined

async function openGraph(lang: SpeechLanguage, name: SpeechGraph) {
  const graph = speechGraph(lang, name)
  const response = await fetch('media://hf/' + graph.path)
  if (!response.ok) throw new Error('Could not download the local voice. Connect to the internet and try again.')
  const bytes = await response.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const sha = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  if (sha !== graph.sha256) throw new Error('The voice files could not be verified. Clear the local speech models in Settings and download again.')
  return InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
}

async function load(lang: SpeechLanguage) {
  if (language !== lang) {
    await encoder?.release()
    await decoder?.release()
    encoder = undefined; decoder = undefined
    language = lang
  }
  encoder ??= await openGraph(lang, 'text_encoder')
  decoder ??= await openGraph(lang, 'flow_decoder')
  vocoder ??= await openGraph(lang, 'vocoder')
  return { encoder, decoder, vocoder }
}

function idTensor(ids: number[], shape: number[] = [1]): Tensor {
  return new Tensor('int64', BigInt64Array.from(ids, (id) => BigInt(id)), shape)
}

function inverseSpectrogram(real: Float32Array, imag: Float32Array, frames: number): Float32Array {
  const sum = new Float64Array(FFT + HOP * (frames - 1))
  const normalization = new Float64Array(sum.length)
  const re = new Float64Array(FFT), im = new Float64Array(FFT)
  for (let f = 0; f < frames; f++) {
    re[0] = real[f]; im[0] = 0
    re[FFT / 2] = real[(FFT / 2) * frames + f]; im[FFT / 2] = 0
    for (let k = 1; k < FFT / 2; k++) {
      re[k] = real[k * frames + f]; re[FFT - k] = re[k]
      im[k] = -imag[k * frames + f]; im[FFT - k] = -im[k]
    }
    fft(re, im)
    const start = f * HOP
    for (let i = 0; i < FFT; i++) {
      sum[start + i] += re[i] * windowSamples[i] / FFT
      normalization[start + i] += windowSamples[i] ** 2
    }
  }
  return Float32Array.from(sum.subarray(FFT / 2, sum.length - FFT / 2), (value, i) =>
    value / Math.max(normalization[i + FFT / 2], 1e-10))
}

function seedNoise(length: number, seed: number): Float32Array {
  const data = new Float32Array(length)
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed + 1) / 4294967297 }
  for (let i = 0; i < length; i += 2) {
    const r = 0.667 * Math.sqrt(-2 * Math.log(next()))
    const angle = 2 * Math.PI * next()
    data[i] = r * Math.cos(angle)
    if (i + 1 < length) data[i + 1] = r * Math.sin(angle)
  }
  return data
}

async function modelSpeech(beat: SpeechBeat, req: NarrationRequest, sessions: Awaited<ReturnType<typeof load>>) {
  const cfg = configs[req.language]
  const tokenMap = new Map(cfg.vocab.symbols.map((symbol, id) => [symbol.slice(2), id]))
  const chars = Array.from(beat.spoken.normalize('NFC').replace(/[\u200c\u200d]/g, ''))
    .filter((ch) => tokenMap.has(ch))
  if (!chars.some((ch) => /\p{L}/u.test(ch))) throw new Error('Choose a voice that matches the script language.')
  const ids = [0, ...chars.flatMap((ch) => [tokenMap.get(ch)!, 0])]
  if (ids.length > 2048) throw new Error('This phrase is too long. Add spaces or punctuation and try again.')
  const speaker = req.speaker === 'female' ? cfg.voices.female : cfg.voices.male
  const lookup = cfg.ids.speakers as Record<string, number>
  const enc = await sessions.encoder.run({
    tokens: idTensor(ids, [1, ids.length]), token_lengths: idTensor([ids.length]), language: idTensor([cfg.ids.language]),
    speaker: idTensor([lookup[speaker]]), style: idTensor([cfg.ids.styles.read])
  })
  const logw = enc.logw.data as Float32Array
  const muX = enc.mu_x.data as Float32Array
  const speed = Math.max(.65, Math.min(1.55, req.rate * beat.rate))
  const scale = ((cfg.synthesis.length_scale as Record<string, number>)[speaker] ?? 1) * beat.pitch / speed
  let length = 0
  const edges = Float32Array.from(logw, (v) => { length += Math.ceil(Math.exp(v)) * scale; return length })
  const count = Math.floor(length), padded = Math.ceil(length / 2) * 2
  if (!Number.isFinite(count) || count < 5 || count > 3500) throw new Error('The selected voice could not read this phrase.')
  const mu = new Float32Array(CHANNELS * padded), mask = new Float32Array(padded)
  for (let f = 0, i = 0; f < count; f++) {
    while (i < edges.length - 1 && edges[i] <= f) i++
    mask[f] = 1
    for (let c = 0; c < CHANNELS; c++) mu[c * padded + f] = muX[c * ids.length + i]
  }
  const x = seedNoise(mu.length, chars.reduce((seed, ch) => Math.imul(seed, 31) + ch.charCodeAt(0), lookup[speaker]))
  const dims = [1, CHANNELS, padded]
  const muTensor = new Tensor('float32', mu, dims)
  const maskTensor = new Tensor('float32', mask, [1, 1, padded])
  for (let step = 0; step < 4; step++) {
    const res = await sessions.decoder.run({
      x: new Tensor('float32', x, dims), mu: muTensor, mask: maskTensor, cond: enc.cond,
      t: new Tensor('float32', [step / 4], [1])
    })
    const v = res.v.data as Float32Array
    for (let i = 0; i < x.length; i++) x[i] += v[i] / 4
  }
  const mel = new Float32Array(CHANNELS * count)
  for (let c = 0; c < CHANNELS; c++) {
    for (let i = 0; i < count; i++) mel[c * count + i] = x[c * padded + i] * cfg.mel_stats[1] + cfg.mel_stats[0]
  }
  const { real, imag } = await sessions.vocoder.run({ mel: new Tensor('float32', mel, [1, CHANNELS, count]) })
  return inverseSpectrogram(real.data as Float32Array, imag.data as Float32Array, count)
}

function shapeDelivery(input: Float32Array, beat: SpeechBeat): Float32Array {
  const threshold = .009
  let first = input.findIndex((x) => Math.abs(x) > threshold)
  let last = input.findLastIndex((x) => Math.abs(x) > threshold)
  if (first < 0 || last < first) return new Float32Array()
  first = Math.max(0, first - 240)
  last = Math.min(input.length - 1, last + 440)
  const peak = input.subarray(first, last + 1).reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)
  const gain = Math.min(1.4, .90 / Math.max(peak, .001))
  const length = last - first + 1
  const result = new Float32Array(Math.ceil(length / Math.min(.95, beat.pitch + Math.min(0, beat.tail))))
  let i = 0
  for (let src = 0; src < length - 1; i++) {
    const lower = Math.floor(src), fraction = src - lower
    const envelope = Math.min(1, i / 140, (length - 1 - src) / 180)
    result[i] = (input[first + lower] * (1 - fraction) + input[first + lower + 1] * fraction) * gain * envelope
    const tail = Math.max(0, 1 - (length - src) / (RATE * .29))
    src += beat.pitch + tail * beat.tail
  }
  return result.subarray(0, i)
}

async function narrate(req: NarrationRequest) {
  const beats = planNarration(req.text, req.language, req.style)
  if (!beats.length) throw new Error('Enter text to narrate.')
  const sessions = await load(req.language)
  const parts: { audio: Float32Array; start: number }[] = []
  const phrases: SpokenPhrase[] = []
  let offset = Math.round(RATE * .035)
  for (const beat of beats) {
    const audio = shapeDelivery(await modelSpeech(beat, req, sessions), beat)
    if (!audio.length) throw new Error('The voice returned silent audio.')
    parts.push({ audio, start: offset })
    phrases.push({ text: beat.text, start: offset / RATE, end: (offset + audio.length) / RATE })
    offset += audio.length + Math.round(beat.pause * RATE)
  }
  const samples = new Float32Array(offset)
  for (const part of parts) samples.set(part.audio, part.start)
  return { type: 'result', samples, phrases } satisfies NarrationMessage
}

self.onmessage = async ({ data }: MessageEvent<NarrationRequest>) => {
  try {
    const message = await narrate(data)
    self.postMessage(message, { transfer: [message.samples.buffer] })
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) } satisfies NarrationMessage)
  }
}
