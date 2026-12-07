import { describe, expect, it, vi } from 'vitest'
import { buildAd, defaultBrandKit, SceneDurationError, SparseContentError, type AdRequest } from '../../src/renderer/src/engine/ads'
import { CONTENT_FORMATS, CONTENT_GENRES, contentDraftRequest, contentStoryboard, contentTemplate, narrationFromNotes } from '../../src/renderer/src/engine/content'
import { audibleClips } from '../../src/renderer/src/engine/audio'
import { clipEnd, projectDuration, type MediaItem } from '../../src/renderer/src/engine/model'

const script = 'Start with the marked trail.\n\nFollow the river to the footbridge.\n\nThe path ends at the lookout.'
const storyboard = (narration = script, imageCount = 0) => contentStoryboard({
  genre: CONTENT_GENRES[0], title: 'Follow the trail', narration, lang: 'en', format: 'reel', imageCount
})
const request = (extra: Partial<AdRequest> = {}): AdRequest => ({
  storyboard: storyboard(), template: contentTemplate(CONTENT_GENRES[0]), brand: defaultBrandKit(),
  aspect: CONTENT_FORMATS.reel.aspect, images: [], sizes: new Map(), speak: null, captions: true,
  useMusic: false, musicBed: () => null, sfx: () => null, durationOf: async () => 1, targetSeconds: 30,
  ...extra
})

describe('repeatable content presets', () => {
  it('keeps ten chart-backed genres and two additional presets with distinct visual directions', () => {
    expect(CONTENT_GENRES.filter((genre) => genre.viewsMillions !== undefined)).toHaveLength(10)
    expect(CONTENT_GENRES.filter((genre) => genre.viewsMillions === undefined).map((genre) => genre.id)).toEqual(['islamic', 'storytelling'])
    expect(new Set(CONTENT_GENRES.map((genre) => JSON.stringify(contentTemplate(genre).background))).size).toBe(CONTENT_GENRES.length)
    const voice = storyboard().scenes.map((scene) => scene.voice).join(' ')
    expect(voice).toBe(script.replace(/\s+/g, ' '))
    expect(narrationFromNotes('- ডান দিকের রাস্তায় যান\n• সামনে নদী।', 'bn')).toBe('ডান দিকের রাস্তায় যান।\n\nসামনে নদী।')
  })

  it('creates both formats with exact duration, captions and no cloud dependencies', async () => {
    for (const [format, target] of [['reel', 60], ['medium', 300]] as const) {
      const project = await buildAd(request({ aspect: CONTENT_FORMATS[format].aspect, targetSeconds: target }))
      expect(project.aspect).toBe(CONTENT_FORMATS[format].aspect)
      expect(projectDuration(project)).toBeCloseTo(target, 5)
      expect(project.captions.flatMap((cue) => cue.words).map((word) => word.text).join(' ')).toBe(script.replace(/\s+/g, ' '))
    }
  })

  it('keeps narration intact and clamps short B-roll to its source length', async () => {
    const item: MediaItem = { id: 'b-roll', url: 'file:///tmp/river.mp4', duration: 0.5, kind: 'video' }
    const speak = vi.fn(async () => '/tmp/narration.wav')
    const project = await buildAd(request({ storyboard: storyboard(script, 1), images: [item], speak, durationOf: async () => 3 }))
    expect(speak.mock.calls).toHaveLength(3)
    const voice = project.tracks.find((track) => track.name === 'Voice')!.clips
    const background = project.tracks[0].clips
    const footage = project.tracks[1].clips.filter((clip) => 'media' in clip.content)
    expect(voice.every((clip, i) => clip.duration === 3 && clipEnd(clip) < clipEnd(background[i]))).toBe(true)
    expect(footage).toHaveLength(1)
    expect(footage.every((clip) => clip.duration === 0.5 && clip.volume === 0)).toBe(true)
    expect(audibleClips(project).some((entry) => entry.item.id === item.id)).toBe(false)
    expect(projectDuration(project)).toBeCloseTo(30, 5)
  })

  it('rejects a duration that would cut the spoken audio', async () => {
    await expect(buildAd(request({ targetSeconds: 15, speak: async () => '/tmp/full.wav', durationOf: async () => 7 }))).rejects.toBeInstanceOf(SceneDurationError)
  })

  it('opens on the first source sentence and keeps template directions out of the visual copy', () => {
    const narration = 'Where does the trail start? Follow the river to the footbridge.\n\nThe path ends at the lookout.'
    for (const genre of CONTENT_GENRES) {
      const plan = contentStoryboard({ genre, title: 'Follow the trail', narration, lang: 'en', format: 'medium', imageCount: 1 })
      expect(plan.scenes[0].headline).toBe('Where does the trail start?')
      expect(plan.scenes.map((scene) => scene.voice).join(' ')).toBe(narration.replace(/\s+/g, ' '))
      expect(plan.scenes.filter((scene) => scene.imageIndex === 0)).toHaveLength(1)
      expect(plan.scenes.slice(1).every((scene) => !genre.beats.some((beat) => beat.en === scene.subhead))).toBe(true)
    }
  })

  it('trims excess holds without cutting speech, with at most two system jobs at once', async () => {
    let peak = 0, active = 0
    const speak = async (_line: string) => {
      peak = Math.max(peak, ++active)
      await Promise.resolve()
      active--
      return '/tmp/voice.wav'
    }
    const project = await buildAd(request({
      speak, parallelVoices: true, durationOf: async () => 3, contentPacing: CONTENT_FORMATS.reel
    }))
    const main = project.tracks[0].clips
    expect(peak).toBe(2)
    expect(projectDuration(project)).toBeLessThan(30)
    expect(main[0].duration).toBeLessThan(4.1)
    const voice = project.tracks.find((track) => track.name === 'Voice')!.clips
    expect(voice.every((clip, i) => clip.duration === 3 && clipEnd(clip) <= clipEnd(main[i]))).toBe(true)
  })

  it('offers an explicit exact-length override when a medium script is too thin', async () => {
    await expect(buildAd(request({ targetSeconds: 120, contentPacing: CONTENT_FORMATS.medium }))).rejects.toBeInstanceOf(SparseContentError)
    const exact = await buildAd(request({ targetSeconds: 120 }))
    expect(projectDuration(exact)).toBeCloseTo(120, 5)
  })

  it('reserves more output for Bangla than English while preserving input in both request modes', () => {
    const genre = CONTENT_GENRES.find((item) => item.id === 'islamic')!
    const note = 'Use the supplied quote and citation, with one everyday example.'
    const full = contentDraftRequest(genre, 'Gratitude', note, 'bn', 120, false)
    const compact = contentDraftRequest(genre, 'Gratitude', note, 'bn', 120, true)
    const english = contentDraftRequest(genre, 'Gratitude', note, 'en', 120, true)
    expect(compact.system).toContain(genre.draftGuidance)
    expect(full.prompt).toContain(note)
    expect(compact.prompt).toContain(note)
    expect(compact.system.length + compact.prompt.length).toBeLessThan(full.system.length + full.prompt.length)
    expect(compact.maxTokens).toBeLessThan(full.maxTokens)
    expect(compact.maxTokens).toBeGreaterThan(english.maxTokens)
  })
})
