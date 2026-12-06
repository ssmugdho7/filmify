import { describe, expect, it } from 'vitest'
import {
  AD_TEMPLATES, adTemplate, buildAd, contactLine, ctaButton, defaultBrandKit, fitScale, parseStoryboard, ruleBasedStoryboard,
  sampleStoryboard, type AdBrief, type AdRequest
} from '../../src/renderer/src/engine/ads'
import { contentKind, contentValue, TEXT_ANIMATIONS, TRANSITIONS, type MediaItem } from '../../src/renderer/src/engine/model'
import { SOUND_EFFECTS } from '../../src/renderer/src/engine/templates'

const brief = (b: Partial<AdBrief> = {}): AdBrief => ({
  product: 'Aroma Mug', context: '', script: '', price: '', oldPrice: '', cta: '', bangla: false, tone: 'promotional', seconds: 30, imageCount: 0, ...b
})

describe('templates', () => {
  it('has 22 templates whose looks the renderer knows', () => {
    expect(AD_TEMPLATES).toHaveLength(22)
    const sfx = new Set(SOUND_EFFECTS.map((s) => s.id))
    for (const t of AD_TEMPLATES) {
      expect(TRANSITIONS).toContain(t.transition)
      expect(TEXT_ANIMATIONS).toContain(t.headlineAnimation)
      if (t.sceneSfx) expect(sfx.has(t.sceneSfx)).toBe(true)
      expect(t.sample.en.length).toBeGreaterThan(0)
      expect(t.sample.bn.length).toBe(t.sample.en.length)
    }
  })
})

describe('rule-based writer', () => {
  it('turns a script into hook, price and call to action', () => {
    const sb = ruleBasedStoryboard(brief({ script: 'Tired of cold tea? The Aroma Mug keeps it hot. Now only ৳ 890. Order now on our page!', imageCount: 2 }))
    expect(sb.scenes.map((s) => s.kind)).toEqual(['hook', 'product', 'price', 'cta'])
    expect(sb.scenes[2].price).toBe('৳ 890')
    expect(sb.scenes[0].imageIndex).toBe(0)
    expect(sb.scenes[1].imageIndex).toBe(1)
    expect(sb.scenes[2].imageIndex).toBe(0)
    expect(sb.scenes[3].voice).toBe('Order now on our page!')
  })

  it('writes an ad from details in Bangla', () => {
    const sb = ruleBasedStoryboard(brief({ product: 'অ্যারোমা মগ', context: 'চা গরম থাকে ৬ ঘণ্টা, লিক-প্রুফ ঢাকনা', price: '৳ ৮৯০', oldPrice: '৳ ১২০০', bangla: true }))
    expect(sb.language).toBe('bn')
    expect(sb.scenes.map((s) => s.kind)).toEqual(['hook', 'feature', 'price', 'cta'])
    expect(sb.scenes[2].voice).toContain('আগে ছিল ৳ ১২০০')
    expect(sb.scenes[3].headline).toBe('এখনই অর্ডার করুন')
  })
})

describe('AI storyboard parsing', () => {
  it('reads JSON inside code fences and cleans it up', () => {
    const raw = '```json\n' + JSON.stringify({
      title: 'Mug', language: 'xx', musicMood: 'loud',
      scenes: [
        { kind: 'hook', headline: 'one two three four five six seven eight nine ten eleven', imageIndex: 5, seconds: 99 },
        { kind: 'weird', headline: 'Buy', bullets: ['a', 'b', 'c', 'd'] },
        { kind: 'cta', headline: '   ' }
      ]
    }) + '\n```'
    const sb = parseStoryboard(raw, 2)
    expect(sb.language).toBe('en')
    expect(sb.musicMood).toBe('upbeat')
    expect(sb.scenes).toHaveLength(2)
    expect(sb.scenes[0].headline.endsWith('…')).toBe(true)
    expect(sb.scenes[0].imageIndex).toBe(1)
    expect(sb.scenes[0].seconds).toBe(15)
    expect(sb.scenes[1].kind).toBe('feature')
    expect(sb.scenes[1].bullets).toHaveLength(3)
  })

  it('rejects replies without scenes', () => {
    expect(() => parseStoryboard('sorry, I cannot', 0)).toThrow()
    expect(() => parseStoryboard('{"scenes": []}', 0)).toThrow()
  })
})

describe('brand', () => {
  it('picks the CTA half in the right language and joins contact details', () => {
    expect(ctaButton('Order now · এখনই অর্ডার করুন', true)).toBe('এখনই অর্ডার করুন')
    expect(ctaButton('Order now · এখনই অর্ডার করুন', false)).toBe('Order now')
    expect(contactLine({ ...defaultBrandKit(), handle: '@shop', phone: '017' })).toBe('@shop  ·  017')
  })

  it('fits a picture into its box', () => {
    // A square photo on a 1080×1920 canvas is first fitted to 1080 wide; a 0.7×0.3 box allows 576 px tall.
    expect(fitScale({ width: 1000, height: 1000 }, { width: 1080, height: 1920 }, { w: 0.7, h: 0.3 })).toBeCloseTo(576 / 1080, 5)
  })
})

describe('building the timeline', () => {
  const base = (over: Partial<AdRequest> = {}): AdRequest => {
    const tpl = adTemplate('product-ad')
    return {
      storyboard: sampleStoryboard(tpl, false), template: tpl, brand: { ...defaultBrandKit(), logoPath: '/tmp/logo.png', handle: '@aroma' },
      aspect: 'portrait9x16', images: [{ id: 'IMG', url: 'file:///tmp/mug.png', kind: 'image', duration: 5 } as MediaItem],
      sizes: new Map([['IMG', { width: 800, height: 800 }]]), speak: null,
      musicBed: (mood) => ({ path: `/shared/${mood}.m4a`, seconds: 64 }), sfx: (id) => ({ path: `/shared/${id}.wav`, seconds: 0.5 }),
      useMusic: true, durationOf: async () => 2, ...over
    }
  }

  it('lays out scenes, music, sound effects, logo and contact line without a voice', async () => {
    const p = await buildAd(base())
    const names = p.tracks.map((t) => t.name)
    expect(names).toEqual(['Video 1', 'Overlay', 'Music', 'Text', 'Logo', 'Voice', 'SFX', 'Captions'])
    const bg = p.tracks[0].clips
    expect(bg).toHaveLength(4)
    expect(bg.map((c) => c.duration)).toEqual([3, 2.5, 3, 3])
    expect(bg[1].transitionIn).toBe('slideLeft')
    const music = p.tracks[2].clips
    expect(music).toHaveLength(1)
    expect(music[0].duration).toBeCloseTo(11.5)
    expect(p.tracks[6].clips).toHaveLength(3) // whoosh on each scene change
    expect(contentKind(p.tracks[4].clips[0].content)).toBe('logo')
    const texts = p.tracks[3].clips.map((c) => contentValue(c.content, 'text')?.text).filter(Boolean)
    expect(texts).toContain('৳ 890')
    expect(texts).toContain('@aroma')
    expect(p.captions).toHaveLength(0)
  })

  it('times scenes to the voice and adds captions', async () => {
    const spoken: string[] = []
    const tpl = adTemplate('three-tips')
    const sb = sampleStoryboard(tpl, true)
    sb.scenes.forEach((s) => { s.voice = s.headline })
    const p = await buildAd(base({ template: tpl, storyboard: sb, speak: async (t) => { spoken.push(t); return `/tmp/v${spoken.length}.wav` }, durationOf: async () => 4 }))
    expect(spoken).toHaveLength(5)
    expect(p.tracks.find((t) => t.name === 'Voice')!.clips).toHaveLength(5)
    expect(p.tracks[0].clips[0].duration).toBeCloseTo(4.5)
    expect(p.captions.length).toBeGreaterThan(0)
    expect(p.duckLevel).toBeCloseTo(0.22)
  })

  it('loops the music bed for long ads and adds a visualizer for podcast clips', async () => {
    const tpl = adTemplate('podcast-clip')
    const sb = sampleStoryboard(tpl, false)
    sb.scenes[0].seconds = 15
    const p = await buildAd(base({ template: tpl, storyboard: sb, musicBed: () => ({ path: '/m.m4a', seconds: 6 }) }))
    expect(p.tracks[2].clips.map((c) => c.duration)).toEqual([6, 6, 3])
    expect(p.tracks[1].clips.some((c) => contentKind(c.content) === 'visualizer')).toBe(true)
  })
})

describe('layers', async () => {
  const { addLogo, carouselClip, logoTrackIndex, musicVideoProject } = await import('../../src/renderer/src/engine/layers')
  const { newProject, projectDuration } = await import('../../src/renderer/src/engine/model')

  it('adds a logo or watermark for the whole video on a Logo track above the others', () => {
    const p = newProject()
    const c = addLogo(p, '/tmp/logo.png')
    expect(p.tracks[logoTrackIndex(p)].name).toBe('Logo')
    expect(p.tracks.filter((t) => t.name === 'Logo')).toHaveLength(1)
    expect(c.duration).toBe(3)
    const w = addLogo(p, '/tmp/logo.png', true)
    expect(contentValue(w.content, 'logo')!.corner).toBe('bottomRight')
    expect(p.tracks.filter((t) => t.name === 'Logo')).toHaveLength(1)
  })

  it('builds a carousel from the project photos and a music video from a photo and a song', () => {
    const p = newProject()
    expect(carouselClip(p, 0)).toBeNull()
    const mv = musicVideoProject('/tmp/a.jpg', '/tmp/song.mp3', 30, 'circle', 'portrait9x16')
    expect(mv.name).toBe('song')
    expect(projectDuration(mv)).toBe(30)
    expect(contentValue(mv.tracks[1].clips[0].content, 'visualizer')!.audioID).toBe(mv.media[1].id)
    expect(carouselClip(mv, 2)!.start).toBe(2)
  })
})
