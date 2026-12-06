// Voice clean-up and effects, in plain JavaScript on sample arrays (so they run the same in the app and in tests).
// The app renders the result to a new WAV next to the original (non-destructive: "Original" swaps it back), so the
// preview, the export and the macOS app all hear the same thing.
//   clean:  high-pass at 80 Hz + spectral noise gate (noise floor learnt from the quietest moments)
//   normalize: loudness to about -16 LUFS (speech RMS), peaks kept under -1 dBFS
//   deeper / higher: pitch shift by resampling + WSOLA time-stretch, so the length stays the same
//   robot, echo, radio: ring modulation, feedback delay, telephone band-pass with soft clipping

export type VoiceEffect = 'none' | 'deeper' | 'higher' | 'robot' | 'echo' | 'radio'
export interface VoiceFX { clean: boolean; normalize: boolean; effect: VoiceEffect }
export const VOICE_EFFECTS: VoiceEffect[] = ['none', 'deeper', 'higher', 'robot', 'echo', 'radio']

// MARK: - Filters

/** RBJ biquad, in place. */
function biquad(x: Float32Array, sr: number, type: 'highpass' | 'lowpass', freq: number, q = Math.SQRT1_2): void {
  const w = (2 * Math.PI * freq) / sr, cos = Math.cos(w), alpha = Math.sin(w) / (2 * q)
  let b0: number, b1: number, b2: number
  if (type === 'highpass') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2 } else { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2 }
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y
  }
}

function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n }
}

/** Spectral gate: bins below ~2× the noise floor (from the quietest 10 % of frames) are turned down. */
export function denoise(x: Float32Array): Float32Array {
  const n = 1024, hop = n / 4
  if (x.length < n * 2) return x.slice()
  const win = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
  const frames: { mag: Float64Array; re: Float64Array; im: Float64Array; energy: number }[] = []
  for (let s = 0; s + n <= x.length; s += hop) {
    const re = new Float64Array(n), im = new Float64Array(n)
    for (let i = 0; i < n; i++) re[i] = x[s + i] * win[i]
    fft(re, im)
    const mag = new Float64Array(n / 2 + 1)
    let energy = 0
    for (let k = 0; k <= n / 2; k++) { mag[k] = Math.hypot(re[k], im[k]); energy += mag[k] }
    frames.push({ mag, re, im, energy })
  }
  const quiet = [...frames].sort((a, b) => a.energy - b.energy).slice(0, Math.max(1, Math.floor(frames.length * 0.1)))
  const floor = new Float64Array(n / 2 + 1)
  for (const f of quiet) for (let k = 0; k <= n / 2; k++) floor[k] += f.mag[k] / quiet.length
  const out = new Float32Array(x.length), norm = new Float32Array(x.length)
  frames.forEach((f, fi) => {
    for (let k = 0; k <= n / 2; k++) {
      // Soft gain: 0.1 at the floor, 1 well above it.
      const snr = f.mag[k] / (floor[k] * 2 + 1e-9)
      const g = Math.min(1, Math.max(0.1, (snr - 0.5) / 1.5))
      f.re[k] *= g; f.im[k] *= g
      if (k > 0 && k < n / 2) { f.re[n - k] = f.re[k]; f.im[n - k] = -f.im[k] }
    }
    fft(f.re, f.im, true)
    const s = fi * hop
    for (let i = 0; i < n; i++) { out[s + i] += f.re[i] * win[i]; norm[s + i] += win[i] * win[i] }
  })
  for (let i = 0; i < out.length; i++) out[i] = norm[i] > 1e-3 ? out[i] / norm[i] : x[i] * 0.1
  return out
}

/** Gain that brings speech to about -16 LUFS (RMS of the louder half of 50 ms blocks), limited so peaks stay under -1 dBFS. */
export function normalizeGain(x: Float32Array, sr: number): number {
  const block = Math.max(1, Math.round(sr * 0.05))
  const rms: number[] = []
  let peak = 0
  for (let s = 0; s < x.length; s += block) {
    let sum = 0
    const e = Math.min(s + block, x.length)
    for (let i = s; i < e; i++) { sum += x[i] * x[i]; peak = Math.max(peak, Math.abs(x[i])) }
    rms.push(Math.sqrt(sum / Math.max(e - s, 1)))
  }
  const loud = rms.sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(rms.length / 2)))
  const level = loud.reduce((a, b) => a + b, 0) / loud.length
  if (level < 1e-5 || peak < 1e-5) return 1
  const target = Math.pow(10, -16 / 20) // ≈ 0.158
  return Math.min(target / level, Math.pow(10, -1 / 20) / peak)
}

// MARK: - Pitch

/** Changes the length by `factor` without changing pitch (WSOLA). */
export function timeStretch(x: Float32Array, factor: number, sr: number): Float32Array {
  const n = Math.round(sr * 0.03), hopOut = Math.round(n / 2), tol = Math.round(sr * 0.01)
  const outLen = Math.round(x.length * factor)
  const out = new Float32Array(outLen + n), norm = new Float32Array(outLen + n)
  const win = Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
  let prevIn = 0
  for (let o = 0; o < outLen; o += hopOut) {
    const ideal = Math.round(o / factor)
    // Pick the input position near `ideal` that best continues the previous grain.
    const natural = prevIn + hopOut
    let best = ideal, bestScore = -Infinity
    if (o > 0) {
      for (let d = -tol; d <= tol; d += 2) {
        const s = ideal + d
        if (s < 0 || s + n > x.length) continue
        let score = 0
        for (let i = 0; i < n; i += 4) score += x[s + i] * (x[natural + i] ?? 0)
        if (score > bestScore) { bestScore = score; best = s }
      }
    }
    best = Math.min(Math.max(best, 0), Math.max(x.length - n, 0))
    for (let i = 0; i < n && o + i < out.length; i++) { out[o + i] += (x[best + i] ?? 0) * win[i]; norm[o + i] += win[i] }
    prevIn = best
  }
  const r = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) r[i] = norm[i] > 1e-3 ? out[i] / norm[i] : 0
  return r
}

function resample(x: Float32Array, ratio: number): Float32Array {
  const len = Math.max(1, Math.round(x.length / ratio)), out = new Float32Array(len)
  for (let i = 0; i < len; i++) {
    const p = i * ratio, a = Math.floor(p), f = p - a
    out[i] = (x[a] ?? 0) * (1 - f) + (x[a + 1] ?? x[a] ?? 0) * f
  }
  return out
}

/** Shifts the pitch by `semitones`, keeping the length. */
export function pitchShift(x: Float32Array, semitones: number, sr: number): Float32Array {
  const ratio = Math.pow(2, semitones / 12)
  const stretched = timeStretch(x, ratio, sr)
  const out = resample(stretched, ratio)
  if (out.length === x.length) return out
  const fixed = new Float32Array(x.length)
  fixed.set(out.subarray(0, x.length))
  return fixed
}

// MARK: - Whole chain

export function processVoice(channels: Float32Array[], sr: number, fx: VoiceFX): Float32Array[] {
  let out: Float32Array[] = channels.map((c) => c.slice())
  if (fx.clean) out = out.map((c) => { biquad(c, sr, 'highpass', 80); return denoise(c) })
  switch (fx.effect) {
    case 'deeper': out = out.map((c) => pitchShift(c, -4, sr)); break
    case 'higher': out = out.map((c) => pitchShift(c, 4, sr)); break
    case 'robot': out = out.map((c) => c.map((v, i) => v * (0.6 + 0.4 * Math.sin((2 * Math.PI * 50 * i) / sr)) * Math.sign(Math.sin((2 * Math.PI * 110 * i) / sr) + 1e-9))); break
    case 'echo': out = out.map((c) => {
      const d = Math.round(sr * 0.22), y = c.slice()
      for (let i = d; i < y.length; i++) y[i] += y[i - d] * 0.4
      return y
    }); break
    case 'radio': out = out.map((c) => {
      biquad(c, sr, 'highpass', 400); biquad(c, sr, 'lowpass', 3200)
      return c.map((v) => Math.tanh(v * 3) / Math.tanh(3))
    }); break
  }
  if (fx.normalize || fx.effect !== 'none') {
    // Normalise across channels together so stereo balance is kept.
    const mono = new Float32Array(out[0].length)
    for (const c of out) for (let i = 0; i < mono.length; i++) mono[i] += c[i] / out.length
    const g = fx.normalize ? normalizeGain(mono, sr) : Math.min(1, 0.95 / Math.max(1e-6, ...out.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0))))
    out = out.map((c) => c.map((v) => v * g))
  }
  return out
}
