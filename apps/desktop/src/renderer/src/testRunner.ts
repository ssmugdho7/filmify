// Export test mode (CHALCHITRA_EXPORT_JOBS): exports each job's project to MP4 with the real exporter, then decodes
// the result and reads pixels back, and reports to the e2e test. Never runs in normal use.
import { ALL_FORMATS, CanvasSink, Input, UrlSource } from 'mediabunny'
import { parseProject } from '@engine/model'
import { exportMP4 } from '@engine/exporter'
import { mediaURL } from '@engine/media'
import { fileWritable } from './actions'
import { PLATFORMS, type ReframeMode } from '@engine/presets'
import { buildScriptVideo } from '@engine/scriptToVideo'
import { projectAudio16k, transcribe, type Quality } from '@engine/transcribe'

interface Region { time: number; x: number; y: number; w: number; h: number; from: number[] }
interface Job { kind?: 'export' | 'transcribe' | 'script'; script?: string; language?: 'bengali' | 'english'; quality?: Quality; cpu?: boolean; name: string; project: string; out: string; preset?: string; reframe?: ReframeMode; samples: { time: number; x: number; y: number }[]; regions?: Region[] }

export async function runExportJobs(): Promise<void> {
  const spec = (await window.api.testJobs()) as { jobs: Job[] } | null
  if (!spec) return
  const results: unknown[] = []
  for (const job of spec.jobs) {
    const started = performance.now()
    try {
      let extra: Record<string, unknown> = {}
      let project
      if (job.kind === 'script') {
        // Script to Video with the computer's own voice (macOS `say`, Windows SAPI), then the normal export checks.
        const voices = await window.api.systemVoices()
        const voice = voices.find((v) => /^en/i.test(v.languageCode)) ?? voices[0]
        if (!voice) throw new Error('no system voices')
        project = await buildScriptVideo({ script: job.script!, aspect: 'portrait9x16', captionStyle: 'boldPop', visuals: [], speak: async (text) => (await window.api.systemSpeak(text, voice.id, 1)).path })
        await window.api.writeText(job.project, (await import('@engine/model')).serializeProject(project))
        extra = { voice: voice.name, voices: voices.length, scenes: project.tracks[0].clips.length, cues: project.captions.length, projectSeconds: (await import('@engine/model')).projectDuration(project) }
      } else project = parseProject(await window.api.readText(job.project))
      if (job.kind === 'transcribe') {
        const audio = await projectAudio16k(project)
        let device = ''
        const words = await transcribe(audio!, job.language ?? null, job.quality ?? 'fast', (p) => { if (p.type === 'status') device = p.device }, job.cpu)
        results.push({ name: job.name, ok: true, device, words, ms: Math.round(performance.now() - started) })
        continue
      }
      const file = await fileWritable(job.out)
      const r = await exportMP4(project, { writable: file.writable, preset: PLATFORMS.find((p) => p.id === job.preset), reframe: job.reframe })
      await file.close()
      const input = new Input({ formats: ALL_FORMATS, source: new UrlSource(mediaURL(job.out)) })
      const track = await input.getPrimaryVideoTrack()
      const audio = await input.getPrimaryAudioTrack()
      const sink = new CanvasSink(track!, { poolSize: 0 })
      const pixels: { time: number; x: number; y: number; rgba: number[] }[] = []
      for (const s of job.samples) {
        const c = await sink.getCanvas(s.time)
        const ctx = (c!.canvas as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D
        pixels.push({ ...s, rgba: [...ctx.getImageData(s.x, s.y, 1, 1).data] })
      }
      // Share of pixels in each region that differ clearly from a colour (e.g. is a caption drawn there?).
      const regions: (Region & { changed: number })[] = []
      for (const r of job.regions ?? []) {
        const c = await sink.getCanvas(r.time)
        const d = ((c!.canvas as OffscreenCanvas).getContext('2d') as OffscreenCanvasRenderingContext2D).getImageData(r.x, r.y, r.w, r.h).data
        let n = 0
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r.from[0]) + Math.abs(d[i + 1] - r.from[1]) + Math.abs(d[i + 2] - r.from[2]) > 90) n++
        regions.push({ ...r, changed: n / (d.length / 4) })
      }
      results.push({ ...extra, regions,
        name: job.name, ok: true, hardware: r.hardware, codec: r.codec, audioCodec: r.audioCodec, frames: r.frames, ms: Math.round(performance.now() - started),
        width: await track!.getDisplayWidth(), height: await track!.getDisplayHeight(), duration: await input.computeDuration(),
        hasAudio: !!audio, pixels
      })
      input.dispose()
    } catch (e) {
      results.push({ name: job.name, ok: false, error: String((e as Error)?.stack ?? e) })
    }
  }
  await window.api.testDone({ results })
}
