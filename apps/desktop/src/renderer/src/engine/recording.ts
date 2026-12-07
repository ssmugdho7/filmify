import { drawInk, type InkMark } from './ink'

export type CaptureMode = 'screen' | 'camera' | 'audio'
export interface CaptureOptions { mode: CaptureMode; mic: boolean; system: boolean; source?: string; height: 720 | 1080 }

const VIDEO_TYPES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
const AUDIO_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm']

export async function prepareCapture(options: CaptureOptions, signal: AbortSignal) {
  const input: MediaStream[] = []
  let audioContext: AudioContext | undefined
  let video: HTMLVideoElement | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  let drawingStream: MediaStream | undefined
  let mix: MediaStream | undefined
  let fakeCleanup: (() => void) | undefined
  const dispose = () => {
    clearInterval(timer)
    fakeCleanup?.()
    if (video) { video.pause(); video.srcObject = null }
    for (const stream of [...input, drawingStream, mix]) stream?.getTracks().forEach((track) => track.stop())
    if (audioContext && audioContext.state !== 'closed') void audioContext.close().catch(() => undefined)
  }

  try {
    let picture: MediaStream | undefined
    if (options.mode === 'screen') {
      if (!options.source) throw new Error('Select a screen or window.')
      if (await window.api.recordFake()) {
        const fake = fakePicture()
        picture = fake.stream
        fakeCleanup = fake.dispose
      } else {
        await window.api.recordChoose(options.source)
        picture = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 } }, audio: options.system })
      }
      input.push(picture)
    } else if (options.mode === 'camera') {
      picture = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1920 }, height: { ideal: options.height }, frameRate: { ideal: 30, max: 30 } },
        audio: false
      })
      input.push(picture)
    }
    signal.throwIfAborted()
    if (options.mic || options.mode === 'audio') {
      input.push(await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }))
      signal.throwIfAborted()
    }

    const audio = input.flatMap((stream) => stream.getAudioTracks())
    let analyser: AnalyserNode | undefined
    if (audio.length) {
      audioContext = new AudioContext()
      const destination = audioContext.createMediaStreamDestination()
      analyser = audioContext.createAnalyser()
      analyser.fftSize = 512
      for (const track of audio) audioContext.createMediaStreamSource(new MediaStream([track])).connect(analyser)
      analyser.connect(destination)
      mix = destination.stream
      await audioContext.resume()
    }

    let frozen: HTMLCanvasElement | null = null
    let marks: InkMark[] = []
    let canvas: HTMLCanvasElement | undefined
    let baseFrame: HTMLCanvasElement | undefined
    let paint = () => {}
    if (picture) {
      video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.srcObject = picture
      await video.play()
      signal.throwIfAborted()
      const w = video.videoWidth, h = video.videoHeight
      if (!w || !h) throw new Error('The recording source returned no picture.')
      const scale = Math.min(1, options.height * 16 / 9 / w, options.height / h)
      canvas = document.createElement('canvas')
      canvas.width = Math.max(2, Math.floor(w * scale / 2) * 2)
      canvas.height = Math.max(2, Math.floor(h * scale / 2) * 2)
      const output = canvas
      const ctx = output.getContext('2d', { alpha: false })!
      const { width, height } = output
      baseFrame = document.createElement('canvas')
      baseFrame.width = width; baseFrame.height = height
      const base = baseFrame
      const baseCtx = base.getContext('2d', { alpha: false })!
      paint = () => {
        if (!frozen && video!.readyState >= 2) baseCtx.drawImage(video!, 0, 0, width, height)
        ctx.drawImage(frozen ?? base, 0, 0)
        for (const mark of marks) drawInk(ctx, mark, width, height)
      }
      paint()
      drawingStream = output.captureStream(30)
      timer = setInterval(paint, 1000 / 30)
    }
    signal.throwIfAborted()
    const tracks = [...(drawingStream?.getTracks() ?? []), ...(mix?.getTracks() ?? [])]
    if (!tracks.length) throw new Error('The recording source has no tracks.')
    const mime = (picture ? VIDEO_TYPES : AUDIO_TYPES).find((type) => MediaRecorder.isTypeSupported(type)) ?? ''
    const ext = mime.includes('mp4') ? (picture ? 'mp4' : 'm4a') : 'webm'
    const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: mime || undefined, videoBitsPerSecond: options.height === 720 ? 5_000_000 : 8_000_000, audioBitsPerSecond: 160_000 })
    const buffer = analyser ? new Uint8Array(analyser.fftSize) : undefined

    return {
      canvas, recorder, ext, dispose,
      baseTrack: picture?.getVideoTracks()[0] ?? audio[0],
      level: () => {
        if (!analyser || !buffer) return 0
        analyser.getByteTimeDomainData(buffer)
        const rms = Math.sqrt(buffer.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / buffer.length)
        return Math.min(1, rms * 4)
      },
      displayMarks(next: InkMark[]) { marks = next; paint() },
      freeze() {
        if (!baseFrame || frozen) return
        frozen = document.createElement('canvas')
        frozen.width = baseFrame.width; frozen.height = baseFrame.height
        frozen.getContext('2d', { alpha: false })!.drawImage(baseFrame, 0, 0)
        paint()
      },
      resume() { frozen = null; paint() }
    }
  } catch (e) {
    dispose()
    throw e
  }
}

export type Capture = Awaited<ReturnType<typeof prepareCapture>>

/** Streams bounded chunks to a staged file. A failed capture cannot leave a partial file at the final path. */
export async function writeRecording(capture: Capture, onFailure: (error: unknown) => void) {
  const { recorder } = capture
  const path = await window.api.recordPath(capture.ext)
  const file = await window.api.fileOpen(path, true)
  let position = 0
  let queued = 0
  let error: unknown
  let writes = Promise.resolve()
  let settle: (() => void) | undefined
  const done = new Promise<void>((resolve) => { settle = resolve })
  const fail = (cause: unknown) => {
    if (error) return
    error = cause
    onFailure(cause)
  }

  recorder.onstop = () => settle?.()
  recorder.onerror = (event) => { fail('error' in event ? event.error : new Error('The recorder stopped unexpectedly.')); settle?.() }
  recorder.ondataavailable = (event) => {
    if (!event.data.size || error) return
    queued += event.data.size
    if (queued > 32_000_000) { fail(new Error('The recording drive cannot keep up.')); return }
    writes = writes.then(async () => {
      if (error) return
      const bytes = new Uint8Array(await event.data.arrayBuffer())
      await window.api.fileWrite(file, position, bytes)
      position += bytes.length
      queued -= bytes.length
    }).catch(fail)
  }
  let closing: Promise<string | null> | undefined
  let started = false
  return {
    start: () => { recorder.start(900); started = true },
    finish(keep: boolean) {
      closing ??= (async () => {
        let commit = false
        try {
          if (recorder.state !== 'inactive') recorder.stop()
          if (started) await done
          await writes
          if (error) throw error
          commit = keep && position > 0
          return commit ? path : null
        } finally { await window.api.fileClose(file, commit) }
      })()
      return closing
    }
  }
}

function fakePicture() {
  const canvas = document.createElement('canvas')
  canvas.width = 1280; canvas.height = 720
  const g = canvas.getContext('2d')!
  const start = performance.now()
  const draw = () => {
    g.fillStyle = '#1a3d8f'; g.fillRect(0, 0, 1280, 720)
    g.fillStyle = '#ffcc00'; g.fillRect(200 + ((performance.now() - start) * 0.3) % 800, 300, 120, 120)
  }
  draw()
  const timer = setInterval(draw, 33)
  return { stream: canvas.captureStream(30), dispose: () => clearInterval(timer) }
}
