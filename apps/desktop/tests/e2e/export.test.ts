// Exports real MP4 files with the built app (run `npm run build` first; `npm run test:export` does both), then
// checks them: size, length, codecs, sound, and pixels decoded back from the file. Uses ffprobe too when installed.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import electronPath from 'electron'
import {
  mediaContent, newClip, newProject, newShapeLayer, newTextLayer, pathToFileURL, rgba, serializeProject, shapeContent, solidContent, textContent, uuid
} from '../../src/renderer/src/engine/model'

const appDir = resolve(__dirname, '../..')
const shared = resolve(appDir, '../../shared')
const dir = mkdtempSync(join(tmpdir(), 'chalchitra-export-'))

/** A solid-colour PNG, written without any image library. */
function png(path: string, w: number, h: number, [r, g, b]: number[]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
    return Buffer.concat([len, td, c])
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(w).fill([r, g, b]).flat())])
  writeFileSync(path, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]))
}

interface Result { voiceClips?: number; sfxClips?: number; musicClips?: number; voice?: string; scenes?: number; cues?: number; projectSeconds?: number; regions: { changed: number }[]; name: string; ok: boolean; error?: string; codec: string; audioCodec: string | null; width: number; height: number; duration: number; hasAudio: boolean; ms: number; pixels: { time: number; x: number; y: number; rgba: number[] }[] }
let results: Record<string, Result> = {}

const near = (px: number[], rgb: number[], tol = 40) => rgb.every((v, i) => Math.abs(px[i] - v) <= tol)

beforeAll(async () => {
  // 1. Portrait (9:16): colour background, a yellow box and Bangla + English text.
  const a = newProject()
  a.name = 'portrait'; a.aspect = 'portrait9x16'
  a.tracks[0].clips = [newClip(solidContent(rgba(0.1, 0.6, 0.3)), 0, 2)]
  const box = newShapeLayer('rectangle'); box.size = { width: 400, height: 400 }; box.fill = rgba(1, 0.8, 0)
  a.tracks[1].clips = [
    newClip(shapeContent(box), 0, 2),
    newClip(textContent(newTextLayer('নতুন অফার · New offer', { fontName: 'Hind Siliguri Bold', fontSize: 90, animation: 'none' })), 0, 2, { baseTransform: { x: 0.5, y: 0.2, scale: 1, rotation: 0, opacity: 1 } })
  ]
  // Captions (Karaoke style) from 0.2 s to 1.6 s.
  a.captionStyle = 'karaoke'
  a.captions = [{ id: uuid(), words: [{ text: 'সহজে', start: 0.2, end: 0.6 }, { text: 'ভিডিও', start: 0.6, end: 1.0 }, { text: 'বানান', start: 1.0, end: 1.6 }] }]
  const aOut = join(dir, 'portrait.mp4')
  writeFileSync(join(dir, 'portrait.json'), serializeProject(a))

  // 2. Landscape (16:9): the first export as a video clip, a photo, music and a sound effect.
  png(join(dir, 'red.png'), 64, 64, [230, 30, 40])
  const b = newProject()
  b.name = 'landscape'
  const vid = { id: uuid(), url: pathToFileURL(aOut), kind: 'video' as const, duration: 2 }
  const img = { id: uuid(), url: pathToFileURL(join(dir, 'red.png')), kind: 'image' as const, duration: 5 }
  const music = { id: uuid(), url: pathToFileURL(join(shared, 'assets/music/upbeat.m4a')), kind: 'audio' as const, duration: 64 }
  const sfx = { id: uuid(), url: pathToFileURL(join(shared, 'assets/sfx/whoosh.wav')), kind: 'audio' as const, duration: 1 }
  b.media = [vid, img, music, sfx]
  b.tracks[0].clips = [newClip(mediaContent(vid.id), 0, 2), newClip(mediaContent(vid.id), 2, 1, { sourceIn: 1 })]
  b.tracks[1].clips = [newClip(mediaContent(img.id), 0, 3, { baseTransform: { x: 0.15, y: 0.5, scale: 0.2, rotation: 0, opacity: 1 } })]
  b.tracks[2].clips = [newClip(mediaContent(music.id), 0, 3, { fadeOut: 1 }), newClip(mediaContent(sfx.id), 1, 1)]
  writeFileSync(join(dir, 'landscape.json'), serializeProject(b))

  // 2b. A screen recording's cursor effects: highlight ring at the cursor, then an auto-zoom after a click.
  const cur = newProject(); cur.aspect = 'portrait9x16'
  const rec = { id: uuid(), url: pathToFileURL(aOut), kind: 'video' as const, duration: 2,
    cursor: { samples: [{ t: 0, x: 0.25, y: 0.75 }, { t: 2, x: 0.25, y: 0.75 }], clicks: [{ id: uuid(), t: 0.3, x: 0.25, y: 0.75, zoomEnabled: true }] } }
  cur.media = [rec]
  cur.tracks[0].clips = [newClip(mediaContent(rec.id), 0, 2, { cursorFX: { highlight: 'ring', highlightColor: rgba(1, 0.85, 0.1, 0.85), click: 'none', autoZoom: true, zoomAmount: 2 } })]
  writeFileSync(join(dir, 'cursor.json'), serializeProject(cur))

  // 3. A transition: a yellow box wipes in from the left over 1 s.
  const w = newProject()
  w.aspect = 'square1x1'
  w.tracks[0].clips = [newClip(solidContent(rgba(0, 0, 0.6)), 0, 2)]
  const wb = newShapeLayer('rectangle'); wb.size = { width: 800, height: 800 }; wb.fill = rgba(1, 0.8, 0)
  w.tracks[1].clips = [newClip(shapeContent(wb), 0, 2, { transitionIn: 'wipeRight', transitionDuration: 1 })]
  writeFileSync(join(dir, 'wipe.json'), serializeProject(w))

  // 4. Effects layers: a logo (top-right), a 3-photo carousel and a bars visualizer on music.
  png(join(dir, 'green.png'), 64, 96, [30, 200, 60]); png(join(dir, 'blue.png'), 64, 96, [40, 80, 230])
  const fx = newProject()
  fx.aspect = 'landscape16x9'
  const logo = { id: uuid(), url: pathToFileURL(join(dir, 'red.png')), kind: 'image' as const, duration: 5 }
  const ph = [logo, { ...logo, id: uuid(), url: pathToFileURL(join(dir, 'green.png')) }, { ...logo, id: uuid(), url: pathToFileURL(join(dir, 'blue.png')) }]
  const bed = { id: uuid(), url: pathToFileURL(join(shared, 'assets/music/upbeat.m4a')), kind: 'audio' as const, duration: 64 }
  fx.media = [...ph, bed]
  fx.tracks[0].clips = [newClip({ carousel: { _0: { imageIDs: ph.map((m) => m.id), layout: 'ring', secondsPerTurn: 6 } } }, 0, 2)]
  fx.tracks[1].clips = [newClip({ visualizer: { _0: { audioID: bed.id, style: 'bars', color: rgba(1, 1, 1) } } }, 0, 2)]
  fx.tracks.splice(2, 0, { ...fx.tracks[1], id: uuid(), name: 'Logo', clips: [newClip({ logo: { _0: { mediaID: logo.id, corner: 'topRight', size: 0.15, margin: 0.04, opacity: 1, intro: 'pop', outro: 'fade' } } }, 0, 2)] })
  fx.tracks[3].clips = [newClip(mediaContent(bed.id), 0, 2)]
  writeFileSync(join(dir, 'effects.json'), serializeProject(fx))

  // 5. Green screen: a green photo keyed out over a blue background.
  const gs = newProject(); gs.aspect = 'square1x1'
  const gimg = { id: uuid(), url: pathToFileURL(join(dir, 'green.png')), kind: 'image' as const, duration: 5 }
  gs.media = [gimg]
  gs.tracks[0].clips = [newClip(solidContent(rgba(0, 0, 0.6)), 0, 1)]
  gs.tracks[1].clips = [newClip(mediaContent(gimg.id), 0, 1, { chromaKey: { keyColor: rgba(0, 1, 0), tolerance: 0.25, softness: 0.1 } })]
  writeFileSync(join(dir, 'chroma.json'), serializeProject(gs))

  const jobs = {
    jobs: [
      { name: 'portrait', project: join(dir, 'portrait.json'), out: aOut, samples: [{ time: 1, x: 540, y: 960 }, { time: 1, x: 60, y: 1700 }],
        regions: [{ time: 1, x: 100, y: 1400, w: 880, h: 200, from: [26, 153, 77] }, { time: 1.9, x: 100, y: 1400, w: 880, h: 200, from: [26, 153, 77] }] },
      // The 9:16 project as a YouTube 16:9 video with a blurred background.
      { name: 'reframed', project: join(dir, 'portrait.json'), out: join(dir, 'reframed.mp4'), preset: 'youtube-1080', reframe: 'blurFill',
        samples: [{ time: 1, x: 960, y: 540 }, { time: 1, x: 100, y: 540 }] },
      // Script to Video with the computer's own voice (say / SAPI), exported.
      { kind: 'script', name: 'script', script: 'Make your first video today.\n\nIt only takes a minute.', project: join(dir, 'script.json'), out: join(dir, 'script.mp4'), samples: [] },
      // Make an ad from a product brief: storyboard, voice, music, sound effects, logo, product photo.
      { kind: 'ad', name: 'ad', project: join(dir, 'ad.json'), out: join(dir, 'ad.mp4'),
        ad: { template: 'product-ad', product: 'Aroma Mug', context: 'Keeps tea hot for six hours, leak-proof lid', price: '$19', oldPrice: '$25', images: [join(dir, 'green.png')], logo: join(dir, 'red.png') },
        samples: [{ time: 1.5, x: 113, y: 113 }, { time: 1.5, x: 540, y: 806 }] },
      { kind: 'ad', name: 'ad-landscape', project: join(dir, 'ad2.json'), out: join(dir, 'ad2.mp4'),
        ad: { template: 'event', product: 'Dhaka Startup Summit', context: 'Forty speakers, investor hour, free workshops', price: '', oldPrice: '', images: [], logo: join(dir, 'red.png'), aspect: 'landscape16x9' },
        samples: [] },
      { name: 'wipe', project: join(dir, 'wipe.json'), out: join(dir, 'wipe.mp4'), samples: [{ time: 0.3, x: 250, y: 540 }, { time: 0.3, x: 850, y: 540 }, { time: 1.5, x: 850, y: 540 }] },
      { name: 'effects', project: join(dir, 'effects.json'), out: join(dir, 'effects.mp4'),
        samples: [{ time: 1, x: 1920 - 43 - 81, y: 43 + 81 }, { time: 1, x: 960, y: 540 }],
        regions: [{ time: 1, x: 192, y: 1080 - 130 - 300, w: 1536, h: 300, from: [0, 0, 0] }] },
      { name: 'cursor', project: join(dir, 'cursor.json'), out: join(dir, 'cursor.mp4'), samples: [{ time: 0.1, x: 300, y: 1440 }, { time: 0.1, x: 800, y: 200 }, { time: 1.0, x: 800, y: 200 }] },
      { name: 'chroma', project: join(dir, 'chroma.json'), out: join(dir, 'chroma.mp4'), samples: [{ time: 0.5, x: 540, y: 540 }] },
      { name: 'landscape', project: join(dir, 'landscape.json'), out: join(dir, 'landscape.mp4'), samples: [{ time: 1.5, x: 960, y: 540 }, { time: 1.5, x: 288, y: 540 }, { time: 1.5, x: 40, y: 540 }, { time: 2.5, x: 960, y: 540 }] }
    ]
  }
  const jobsPath = join(dir, 'jobs.json')
  writeFileSync(jobsPath, JSON.stringify(jobs))
  await new Promise<void>((done, fail) => {
    const child = spawn(electronPath as unknown as string, ['.'], { cwd: appDir, env: { ...process.env, CHALCHITRA_EXPORT_JOBS: jobsPath }, stdio: 'inherit' })
    const timer = setTimeout(() => { child.kill(); fail(new Error('export timed out')) }, 200_000)
    child.on('exit', () => { clearTimeout(timer); done() })
  })
  const report = JSON.parse(readFileSync(join(dir, 'jobs.report.json'), 'utf8')) as { results: Result[] }
  results = Object.fromEntries(report.results.map((r) => [r.name, r]))
  writeFileSync(join(appDir, 'export-report.json'), JSON.stringify(report.results.map(({ pixels: _p, ...r }) => r), null, 2))
  console.log('export report:', JSON.stringify(report.results.map(({ pixels: _p, ...r }) => r)))
})

function ffprobe(path: string): { streams: { codec_type: string; codec_name: string; width?: number; height?: number }[]; format: { duration: string } } | null {
  try { return JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' })) } catch { return null }
}

describe('MP4 export', () => {
  it('draws the logo, carousel and music visualizer', () => {
    const r = results.effects
    expect(r?.error).toBeUndefined()
    expect(near(r.pixels[0].rgba, [230, 30, 40])).toBe(true) // logo in the top-right corner
    expect(r.pixels[1].rgba.slice(0, 3).reduce((a, b) => a + b)).toBeGreaterThan(90) // a carousel card in the middle
    expect(r.regions[0].changed).toBeGreaterThan(0.02) // visualizer bars near the bottom
  })

  it('makes an ad from a product brief', () => {
    const r = results.ad
    expect(r?.error).toBeUndefined()
    expect(r.scenes).toBe(4) // hook, feature, price, call to action
    expect(r.voiceClips).toBe(4)
    expect(r.sfxClips).toBe(3)
    expect(r.musicClips).toBe(1)
    expect(r.cues).toBeGreaterThan(0)
    expect(r.hasAudio).toBe(true)
    expect([r.width, r.height]).toEqual([1080, 1920])
    expect(Math.abs(r.duration - r.projectSeconds!)).toBeLessThan(0.2)
    expect(near(r.pixels[0].rgba, [230, 30, 40]), `logo ${r.pixels[0].rgba}`).toBe(true) // brand logo, top-left in 9:16
    expect(near(r.pixels[1].rgba, [30, 200, 60]), `product ${r.pixels[1].rgba}`).toBe(true) // product photo above the text
  })

  it('makes a 16:9 text-only ad in another template', () => {
    const r = results['ad-landscape']
    expect(r?.error).toBeUndefined()
    expect([r.width, r.height]).toEqual([1920, 1080])
    expect(r.hasAudio).toBe(true)
  })

  it('draws cursor effects on screen recordings (highlight, then auto-zoom after a click)', () => {
    const px = results.cursor.pixels.map((p) => p.rgba)
    expect(results.cursor.error).toBeUndefined()
    expect(px[0][0] > 180 && px[0][2] < 90, `ring ${px[0]}`).toBe(true)
    expect(near(px[1], [26, 153, 77]), `before zoom ${px[1]}`).toBe(true)
    expect(near(px[2], [255, 204, 0]), `zoomed ${px[2]}`).toBe(true)
  })

  it('keys out a green screen', () => {
    const r = results.chroma
    expect(r?.error).toBeUndefined()
    expect(near(r.pixels[0].rgba, [0, 0, 153]), `centre ${r.pixels[0].rgba}`).toBe(true)
  })

  it('draws entry transitions (a wipe reveals from the left)', () => {
    const px = results.wipe.pixels
    expect(near(px[0].rgba, [255, 204, 0])).toBe(true) // left side already revealed
    expect(near(px[1].rgba, [0, 0, 153])).toBe(true) // right side still background mid-wipe
    expect(near(px[2].rgba, [255, 204, 0])).toBe(true) // fully revealed after the transition
  })

  it('makes a video from a script with a built-in voice', () => {
    const r = results.script
    expect(r?.error).toBeUndefined()
    expect(r.ok).toBe(true)
    expect(r.scenes).toBe(2)
    expect(r.cues).toBeGreaterThan(0)
    expect(r.hasAudio).toBe(true)
    expect(r.width).toBe(1080)
    expect(r.height).toBe(1920)
    expect(Math.abs(r.duration - r.projectSeconds!)).toBeLessThan(0.2)
    expect(r.projectSeconds!).toBeGreaterThan(2)
  })

  it('exports 9:16 with shapes and Bangla text', () => {
    const r = results.portrait
    expect(r.ok, r.error).toBe(true)
    expect([r.width, r.height]).toEqual([1080, 1920])
    expect(r.duration).toBeCloseTo(2, 1)
    expect(r.codec).toBe('avc')
    expect(r.hasAudio).toBe(false)
    expect(near(r.pixels[0].rgba, [255, 204, 0]), `box centre ${r.pixels[0].rgba}`).toBe(true)
    expect(near(r.pixels[1].rgba, [26, 153, 77]), `background ${r.pixels[1].rgba}`).toBe(true)
    // Caption drawn while it is on, and gone after it ends.
    expect(r.regions[0].changed).toBeGreaterThan(0.05)
    expect(r.regions[1].changed).toBeLessThan(0.005)
  })

  it('reframes 9:16 into a 16:9 platform size with a blurred background', () => {
    const r = results.reframed
    expect(r.ok, r.error).toBe(true)
    expect([r.width, r.height]).toEqual([1920, 1080])
    expect(near(r.pixels[0].rgba, [255, 204, 0]), `centre ${r.pixels[0].rgba}`).toBe(true)
    // The side is the blurred, darker green background, not black bars.
    const [red, green, blue] = r.pixels[1].rgba
    expect(green > 80 && green > red && green > blue, `side ${r.pixels[1].rgba}`).toBe(true)
  })

  it('exports 16:9 with video, photo and mixed sound', () => {
    const r = results.landscape
    expect(r.ok, r.error).toBe(true)
    expect([r.width, r.height]).toEqual([1920, 1080])
    expect(r.duration).toBeCloseTo(3, 1)
    expect(r.hasAudio).toBe(true)
    expect(r.audioCodec).toBe('aac')
    // The portrait video sits in the middle (fitted), showing its yellow box; the photo is on the left; black outside.
    expect(near(r.pixels[0].rgba, [255, 204, 0]), `video centre ${r.pixels[0].rgba}`).toBe(true)
    expect(near(r.pixels[1].rgba, [230, 30, 40]), `photo ${r.pixels[1].rgba}`).toBe(true)
    expect(near(r.pixels[2].rgba, [0, 0, 0], 20), `outside ${r.pixels[2].rgba}`).toBe(true)
    expect(near(r.pixels[3].rgba, [255, 204, 0]), `second clip ${r.pixels[3].rgba}`).toBe(true)
  })

  it('is a standard MP4 that ffprobe reads (when ffprobe is installed)', () => {
    for (const name of ['portrait', 'landscape']) {
      const info = ffprobe(join(dir, `${name}.mp4`))
      if (!info) { console.warn('ffprobe not installed; skipped'); return }
      const v = info.streams.find((s) => s.codec_type === 'video')!
      expect(v.codec_name).toBe('h264')
      expect(`${v.width}x${v.height}`).toBe(name === 'portrait' ? '1080x1920' : '1920x1080')
      if (name === 'landscape') expect(info.streams.find((s) => s.codec_type === 'audio')?.codec_name).toBe('aac')
    }
  })

  it('left the output files', () => {
    expect(existsSync(join(dir, 'portrait.mp4')) && existsSync(join(dir, 'landscape.mp4'))).toBe(true)
  })
})
