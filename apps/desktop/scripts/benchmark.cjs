// Measure editor launch, asset imports and MP4 delivery. Older builds also benchmark their standalone pages.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { copyFileSync, mkdirSync, mkdtempSync, statSync, symlinkSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { resolve, join } = require('node:path')
const { deflateSync } = require('node:zlib')
const { _electron: electron } = require('playwright-core')

const appDir = resolve(__dirname, '..')
const run = mkdtempSync(join(tmpdir(), 'filmify-benchmark-'))
const profile = join(run, 'profile')
const legacy = process.argv.includes('--legacy')
const reports = { machine: { arch: process.arch, platform: process.platform }, version: '', rollout: legacy ? 'baseline' : 'current', narration: [], video: {} }

if (process.env.FILMIFY_VOICE_CACHE) {
  mkdirSync(join(profile, 'models'), { recursive: true })
  symlinkSync(resolve(process.env.FILMIFY_VOICE_CACHE), join(profile, 'models', 'hf'), 'junction')
}

const ms = (start) => Math.round(performance.now() - start)
function probe(path) {
  const output = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }))
  const video = output.streams.find((s) => s.codec_type === 'video')
  return { bytes: statSync(path).size, seconds: Number(output.format.duration),
    width: video?.width, height: video?.height, fps: video?.avg_frame_rate, audio: output.streams.some((s) => s.codec_type === 'audio') }
}

function pauseLengths(path) {
  const log = require('node:child_process').spawnSync('ffmpeg',
    ['-hide_banner', '-i', path, '-af', 'silencedetect=noise=-40dB:d=0.095', '-f', 'null', '-'], { encoding: 'utf8' })
  assert.equal(log.status, 0, log.stderr || String(log.error))
  return [...log.stderr.matchAll(/silence_duration: ([\d.]+)/g)].map((match) => Number(match[1]))
}

const crcTable = Array.from({ length: 256 }, (_, i) => {
  for (let bit = 0; bit < 8; bit++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1
  return i >>> 0
})
function png(path, index) {
  const width = 720, height = 1280
  function chunk(type, data) {
    const payload = Buffer.concat([Buffer.from(type), data])
    let crc = 0xffffffff
    for (const value of payload) crc = crcTable[(crc ^ value) & 255] ^ (crc >>> 8)
    const n = Buffer.alloc(4), end = Buffer.alloc(4)
    n.writeUInt32BE(data.length); end.writeUInt32BE((crc ^ 0xffffffff) >>> 0)
    return Buffer.concat([n, payload, end])
  }
  const rgb = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * (width * 3 + 1) + 1 + x * 3, bands = Math.floor(x / 90) + Math.floor(y / 160)
      rgb[i] = (17 * index + bands * 11) % 200 + 20
      rgb[i + 1] = (97 + bands * 8 + index * 9) % 225
      rgb[i + 2] = (185 + index * 7 - bands * 4) % 224
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2
  const magic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  writeFileSync(path, Buffer.concat([magic, chunk('IHDR', header), chunk('IDAT', deflateSync(rgb)), chunk('IEND', Buffer.alloc(0))]))
  return path
}

async function report() {
  const photos = Array.from({ length: 24 }, (_, i) => png(join(run, `scene-${i + 1}.png`), i))
  const executablePath = process.env.FILMIFY_BENCH_APP
  const env = { ...process.env, CHALCHITRA_USER_DATA: profile }
  const start = performance.now()
  const app = await electron.launch(executablePath ? { executablePath, env } : { args: ['.'], cwd: appDir, env })
  let sampled = Promise.resolve()
  let timer
  try {
    const page = await app.firstWindow()
    const pick = (id) => page.getByTestId(id)
    const dialogs = (paths, out) => app.evaluate(({ dialog }, [files, dest]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files })
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: dest })
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
    }, [paths, out])
    const peak = async (bucket) => {
      const used = await app.evaluate(({ app }) => app.getAppMetrics().reduce((sum, entry) => sum + (entry.memory.workingSetSize || 0), 0))
      reports.peakResidentMiB[bucket] = Math.max(reports.peakResidentMiB[bucket] || 0, Math.round(used / 1024))
    }
    await pick('editor').waitFor()
    reports.launchMs = ms(start)
    reports.version = await app.evaluate(({ app }) => app.getVersion())
    await app.evaluate(({ app, session }, dir) => {
      app.setPath('videos', dir)
      globalThis.requests = []
      session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (event, resume) => {
        const url = new URL(event.url)
        globalThis.requests.push(url.hostname)
        resume({ cancel: process.env.FILMIFY_BENCH_OFFLINE === '1' })
      })
    }, run)
    await page.evaluate(() => localStorage.setItem('tour.editor', 'skipped'))
    if (await pick('tour-skip').count()) await pick('tour-skip').click()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    reports.peakResidentMiB = {}
    let phase = 'editor'
    timer = setInterval(() => {
      sampled = sampled.then(() => peak(phase)).catch(() => undefined)
    }, 250)
    const exportVideo = async (name, width, height, audio) => {
      const out = join(run, name + '.mp4')
      await dialogs([], out)
      const begun = performance.now()
      await pick('export').click()
      await pick('export-go').click()
      await pick('export-close').waitFor({ timeout: 90_000 })
      assert.equal(await page.locator('.jobs .error').count(), 0)
      const info = probe(out)
      assert.deepEqual([info.width, info.height, info.audio], [width, height, audio])
      assert(info.seconds > 1, 'the export has video duration')
      await pick('export-close').click()
      const wallMs = ms(begun)
      reports.video[name] = { ...info, wallMs, realtimeMultiple: +(info.seconds * 1000 / wallMs).toFixed(2) }
      return out
    }

    const editing = performance.now()
    await dialogs(photos)
    await pick('empty-import').click()
    await pick('clip').nth(23).waitFor()
    await page.evaluate(() => globalThis.__editor.getState().edit((project) => {
      project.tracks[0].clips.forEach((clip, i) => { clip.start = i * .55; clip.duration = .55 })
    }))
    reports.editor24ShotsMs = ms(editing)
    await exportVideo('editor', 1920, 1080, false)

    if (await pick('nav-music').count()) {
      phase = 'music'
      await pick('nav-music').click()
      await dialogs([photos[0], resolve(appDir, '../../shared/assets/sfx/drumroll.wav')])
      await pick('music-image').click(); await pick('music-audio').click()
      await pick('music-create').click()
      await pick('editor').waitFor()
      await exportVideo('music', 1920, 1080, true)

      phase = 'narration'
      await pick('nav-explainer').click()
      const script = {
        bn: 'একটা কথা বলি, একটু মন দিয়ে শুনুন। আপনি কি প্রস্তুত? দারুণ! এবার আমরা শুরু করি।',
        en: 'Listen carefully, this is our first step. Are you ready? Great! Let us begin.'
      }
      if (legacy) {
        const voice = await page.evaluate(async () => (await window.api.systemVoices()).find((v) => /^bn/i.test(v.languageCode)))
        if (voice) {
          const begun = performance.now()
          const take = await page.evaluate(([script, id]) => window.api.systemSpeak(script, id, 1), [script.bn, voice.id])
          reports.narration.push({ id: voice.id, style: 'system', wallMs: ms(begun), ...probe(take.path), pauses: pauseLengths(take.path), path: take.path })
        }
      } else {
        for (const language of ['bn', 'en']) {
          await pick('explainer-script').fill(script[language] + '\n\n' + (language === 'bn' ? 'এই ছিল প্রথম দৃশ্য।' : 'This was the first scene.'))
          for (const [speaker, style] of [['female', 'story'], ['male', 'energetic']]) {
            const id = `filmify-${language}-${speaker}`
            await pick('explainer-voice').selectOption(id)
            await pick('narration-delivery').selectOption(style)
            const begun = performance.now()
            await pick('narration-preview').click()
            await page.waitForFunction(() => document.querySelector('[data-testid=narration-audio]') || document.querySelector('.explainer-form [role=alert]'), null, { timeout: 240_000 })
            const error = await page.locator('.explainer-form [role=alert]').allTextContents()
            assert.equal(error.length, 0, error.join(' '))
            const wallMs = ms(begun)
            const wav = await pick('narration-audio').evaluate(async (el) => Array.from(new Uint8Array(await (await fetch(el.src)).arrayBuffer())))
            const path = join(run, `${id}-${style}.wav`)
            writeFileSync(path, Buffer.from(wav))
            const pauses = pauseLengths(path)
            assert(pauses.filter((value) => value >= .15).length >= 3, `pacing check failed for ${id}`)
            const info = probe(path)
            assert(info.seconds > 3, `narration too short for ${id}`)
            reports.narration.push({ id, style, wallMs, ...info, pauses, path })
          }
        }
      }
      phase = 'explainer'
      await pick('explainer-script').fill(script.bn + '\n\nমাটির নিচে শিকড় পানি শোষণ করে।\n\nপাতা দিয়ে পানি বাষ্প হয়ে বেরিয়ে যায়।')
      if (!legacy) {
        await pick('explainer-voice').selectOption('filmify-bn-female')
        await pick('narration-delivery').selectOption('story')
      }
      const generated = performance.now()
      await pick('explainer-create').click()
      await page.waitForFunction(() => document.querySelector('[data-testid=editor]') || document.querySelector('.explainer-form [role=alert]'), null, { timeout: 120_000 })
      assert.equal(await pick('editor').count(), 1, (await page.locator('.explainer-form [role=alert]').allTextContents()).join(' '))
      reports.explainerBuildMs = ms(generated)
      const hasVoice = await page.evaluate(() => globalThis.__editor.getState().project.tracks.some((t) => t.name === 'Voice' && t.clips.length > 0))
      assert(hasVoice, 'the generated explainer has narration')
      phase = 'explainerExport'
      await exportVideo('explainer', 1080, 1920, true)
    } else {
      phase = 'skillAudio'
      const skillFolder = join(run, 'field-recordings')
      mkdirSync(skillFolder)
      copyFileSync(resolve(appDir, '../../shared/assets/sfx/drumroll.wav'), join(skillFolder, 'drumroll.wav'))
      await pick('project-new').click()
      await dialogs([photos[0]])
      await pick('empty-import').click()
      await pick('clip').first().waitFor()
      await pick('media-open-skills').click()
      await dialogs([skillFolder])
      const skillStart = performance.now()
      await pick('skill-folder').click()
      await pick('skill-entry').filter({ hasText: 'drumroll.wav' }).click()
      await pick('skill-use').click()
      await pick('clip').filter({ hasText: 'drumroll.wav' }).waitFor()
      reports.skillImportMs = ms(skillStart)
      await exportVideo('skillAudio', 1920, 1080, true)
    }

    reports.networkHosts = await app.evaluate(() => [...new Set(globalThis.requests)])
    if (process.env.FILMIFY_BENCH_OFFLINE === '1') assert.deepEqual(reports.networkHosts, [])
    reports.rendererErrors = errors
    assert.deepEqual(errors, [])
    await peak(phase)
  } finally {
    clearInterval(timer)
    await sampled
    await app.close()
    writeFileSync(join(run, 'report.json'), JSON.stringify(reports, null, 2) + '\n')
    console.log(join(run, 'report.json'))
  }
}

report().catch((error) => { console.error(error); process.exitCode = 1 })
