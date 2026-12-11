/* Use Filmify's own Bengali voice worker and phrase timings to make the course narration. */
const { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { _electron } = require('playwright-core')

const appDir = resolve(__dirname, '../..')
const out = resolve(process.argv[2])
const only = new Set(process.argv.slice(3))
const profile = process.env.FILMIFY_TUTORIAL_VOICE_PROFILE ?? mkdtempSync(join(tmpdir(), 'filmify-lesson-voice-'))
const worker = readdirSync(join(appDir, 'out', 'renderer', 'assets')).find((file) => /^narration\.worker-.+\.js$/.test(file))
if (!worker) throw new Error('Build the Filmify app before generating Bengali narration.')
const lessons = JSON.parse(readFileSync(join(__dirname, 'lessons-bn.json')))
const example = JSON.parse(readFileSync(join(__dirname, 'finale-drink.json')))
lessons.finale.drink = ['', example.bn]
mkdirSync(out, { recursive: true })

function wave(samples) {
  const data = Buffer.alloc(44 + samples.length * 2)
  fitTag('RIFF', 0)
  data.writeUInt32LE(data.length - 8, 4)
  fitTag('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(24000, 24)
  data.writeUInt32LE(48000, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  fitTag('data', 36)
  data.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((value, i) => data.writeInt16LE(Math.round(Math.min(1, Math.max(-1, value)) * 32767), 44 + i * 2))
  return data
  function fitTag(text, at) { data.write(text, at, 'ascii') }
}

async function main() {
  const app = await _electron.launch({ cwd: appDir, args: ['.'], env: { ...process.env, CHALCHITRA_USER_DATA: profile } })
  try {
    const page = await app.firstWindow()
    await page.getByTestId('editor').waitFor()
    await page.evaluate((file) => { window.tutorialVoice = new Worker(new URL(`./assets/${file}`, location.href), { type: 'module' }) }, worker)
    for (const [lesson, steps] of Object.entries(lessons)) {
      if (only.size && !only.has(lesson)) continue
      for (const [step, [, text]] of Object.entries(steps)) {
        const key = `${lesson}-${step}`
        const path = join(out, `${key}.json`)
        try {
          if (JSON.parse(readFileSync(path)).source === text) continue
        } catch { /* synthesize a missing take */ }
        const result = await page.evaluate((request) => new Promise((resolve, reject) => {
          const voice = window.tutorialVoice
          const timer = setTimeout(() => reject(new Error('Bengali voice worker timed out')), 180_000)
          voice.onerror = (event) => { clearTimeout(timer); reject(new Error(event.message || 'Could not start Bengali voice worker')) }
          voice.onmessage = ({ data }) => {
            clearTimeout(timer)
            if (data.type === 'error') reject(new Error(data.message))
            else resolve({ samples: Array.from(data.samples), phrases: data.phrases })
          }
          voice.postMessage(request)
        }), { text, language: 'bn', speaker: 'female', style: 'natural', rate: 1.05 })
        writeFileSync(join(out, `${key}.wav`), wave(result.samples))
        writeFileSync(path, JSON.stringify({ source: text, phrases: result.phrases }))
        console.log(key, (result.samples.length / 24000).toFixed(2))
      }
    }
  } finally {
    await app.close()
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
