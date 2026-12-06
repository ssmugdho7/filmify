// Auto captions with real speech: macOS `say` speaks a sentence, the built app transcribes it with Whisper
// (the model downloads on first run, ~300 MB), and the words and timings are checked.
// Opt-in: CHALCHITRA_TRANSCRIBE=1 (macOS only, it needs `say`). `npm run test:export` builds first.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import electronPath from 'electron'
import { mediaContent, newClip, newProject, pathToFileURL, serializeProject, uuid } from '../../src/renderer/src/engine/model'

const run = process.env.CHALCHITRA_TRANSCRIBE === '1' && process.platform === 'darwin'
const appDir = resolve(__dirname, '../..')

describe.runIf(run)('auto captions (Whisper)', () => {
  it('transcribes English speech with word timings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'chalchitra-asr-'))
    const sentence = 'Make your first video today. It only takes a minute.'
    const wav = join(dir, 'speech.wav')
    execFileSync('say', ['-v', 'Samantha', '-o', wav, '--data-format=LEI16@22050', sentence])
    const p = newProject()
    const audio = { id: uuid(), url: pathToFileURL(wav), kind: 'audio' as const, duration: 6 }
    p.media = [audio]
    p.tracks[2].clips = [newClip(mediaContent(audio.id), 0.5, 5)]
    writeFileSync(join(dir, 'p.json'), serializeProject(p))
    const jobs = join(dir, 'jobs.json')
    writeFileSync(jobs, JSON.stringify({ jobs: [{ kind: 'transcribe', name: 'en', project: join(dir, 'p.json'), language: 'english', quality: process.env.CHALCHITRA_QUALITY ?? 'fast', cpu: process.env.CHALCHITRA_CPU === '1', samples: [] }] }))
    await new Promise<void>((done) => spawn(electronPath as unknown as string, ['.'], { cwd: appDir, env: { ...process.env, CHALCHITRA_EXPORT_JOBS: jobs }, stdio: 'inherit' }).on('exit', () => done()))
    const r = JSON.parse(readFileSync(join(dir, 'jobs.report.json'), 'utf8')).results[0]
    console.log('transcription:', r.device, r.ms, 'ms', JSON.stringify(r.words))
    expect(r.error).toBeUndefined()
    const text = r.words.map((w: { text: string }) => w.text).join(' ').toLowerCase().replace(/[^a-z ]/g, '')
    for (const w of ['video', 'today', 'minute']) expect(text).toContain(w)
    // Speech starts at 0.5 s in the project; the first word's time must reflect that.
    expect(r.words[0].start).toBeGreaterThan(0.3)
    expect(r.words[0].start).toBeLessThan(1.5)
    for (let i = 1; i < r.words.length; i++) expect(r.words[i].start).toBeGreaterThanOrEqual(r.words[i - 1].start)
  }, 900_000)
})
