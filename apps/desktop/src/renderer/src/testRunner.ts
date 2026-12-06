// Export test mode (CHALCHITRA_EXPORT_JOBS): exports each job's project to MP4 with the real exporter, then decodes
// the result and reads pixels back, and reports to the e2e test. Never runs in normal use.
import { ALL_FORMATS, CanvasSink, Input, UrlSource } from 'mediabunny'
import { parseProject } from '@engine/model'
import { exportMP4 } from '@engine/exporter'
import { mediaURL } from '@engine/media'
import { fileWritable } from './actions'

interface Job { name: string; project: string; out: string; samples: { time: number; x: number; y: number }[] }

export async function runExportJobs(): Promise<void> {
  const spec = (await window.api.testJobs()) as { jobs: Job[] } | null
  if (!spec) return
  const results: unknown[] = []
  for (const job of spec.jobs) {
    const started = performance.now()
    try {
      const project = parseProject(await window.api.readText(job.project))
      const file = await fileWritable(job.out)
      const r = await exportMP4(project, { writable: file.writable })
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
      results.push({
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
