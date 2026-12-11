import { describe, expect, it } from 'vitest'
import { hookIdeas } from '../../src/renderer/src/engine/hookAngles'
import { getHooks, insertHook, parseHooks, ruleHooks } from '../../src/renderer/src/engine/hooks'
import { matchIntent, resolveIntent, INTENTS } from '../../src/renderer/src/engine/intents'
import { contentValue, newProject, parseProject } from '../../src/renderer/src/engine/model'

const model = (reply: string | Error) => ({ name: 'test', complete: async () => { if (reply instanceof Error) throw reply; return reply } })

describe('hooks', () => {
  it('gives five different built-in hooks in each language', () => {
    const en = ruleHooks('cold brew coffee', 'en')
    expect(new Set(en).size).toBe(5)
    expect(en.every((h) => h.includes('cold brew coffee'))).toBe(true)
    expect(ruleHooks('cold brew coffee', 'en')).toEqual(en)
    const bn = ruleHooks('ঈদের শাড়ি', 'bn')
    expect(bn).toHaveLength(5)
    expect(bn[0]).toMatch(/ঈদের শাড়ি/)
  })

  it('reads AI hooks from JSON or lines, and falls back when the AI fails', async () => {
    expect(parseHooks('Here:\n["One hook here", "Two hook here", "Three hook here"]')).toHaveLength(3)
    expect(parseHooks('1. First hook\n2) Second hook\n- Third hook')).toEqual(['First hook', 'Second hook', 'Third hook'])
    expect((await getHooks(model('["A good hook", "Another hook", "Third hook!", "Fourth one", "Fifth one"]'), 'x', 'en')).ai).toBe(true)
    const fell = await getHooks(model(new Error('offline')), 'tea', 'en')
    expect(fell.ai).toBe(false)
    expect(fell.hooks).toHaveLength(5)
    expect((await getHooks(null, 'tea', 'bn')).hooks[0]).toMatch(/tea/)
  })

  it('keeps evidence-driven hooks tied to supplied detail and gives a different first shot for each angle', () => {
    const generic = hookIdeas('Cabinet slides', 'en', 'demo')
    const concrete = hookIdeas('Cabinet slides', 'en', 'demo', 'The drawer closes with one finger')
    expect(generic.some((idea) => idea.id === 'proof')).toBe(false)
    expect(concrete.find((idea) => idea.id === 'proof')?.text).toContain('The drawer closes with one finger')
    expect(new Set(concrete.map((idea) => idea.shot)).size).toBe(concrete.length)
    expect(hookIdeas('ঘরের কাজ', 'bn', 'story', 'তখন দরজা খুলল')[0].text).toBe('তখন দরজা খুলল')
    expect(parseHooks('["First shot", "First shot!", "Next shot"]')).toEqual(['First shot', 'Next shot'])
  })

  it('puts the hook over the first 3 seconds and replaces an earlier one', () => {
    const p = newProject()
    insertHook(p, 'First')
    const id = insertHook(p, 'Second')
    const hooks = p.tracks.flatMap((t) => t.clips).filter((c) => c.isHook)
    expect(hooks).toHaveLength(1)
    expect(hooks[0].id).toBe(id)
    expect(hooks[0].start).toBe(0)
    expect(hooks[0].duration).toBe(3)
    expect(contentValue(hooks[0].content, 'text')!.text).toBe('Second')
    // The marker survives saving and opening.
    expect(parseProject(JSON.stringify(p)).tracks.flatMap((t) => t.clips).some((c) => c.isHook)).toBe(true)
  })
})

describe('start page wishes', () => {
  const cases: [string, string][] = [
    ['I want an ad for my coffee shop offer', 'ad'],
    ['ঈদের অফারের বিজ্ঞাপন বানাতে চাই', 'ad'],
    ['make a tiktok from my trip clips', 'reel'],
    ['রিলস বানাবো', 'reel'],
    ['add subtitles to my vlog', 'captions'],
    ['ভিডিওতে বাংলা সাবটাইটেল দিতে চাই', 'captions'],
    ['record a software tutorial', 'tutorial'],
    ['কিভাবে এক্সেল ব্যবহার করতে হয় তার টিউটোরিয়াল', 'tutorial'],
    ['a music video for my song', 'music'],
    ['I need a voiceover for my presentation', 'voiceover'],
    ['cut and speed up my footage', 'edit'],
    ['a youtube explainer from a script', 'youtube']
  ]
  it.each(cases)('“%s” → %s', (text, id) => { expect(matchIntent(text)).toBe(id) })

  it('does not read "add" as "ad", and returns null for nothing', () => {
    expect(matchIntent('add some text please')).not.toBe('ad')
    expect(matchIntent('hello')).toBeNull()
  })

  it('asks the AI only when the rules are unsure', async () => {
    let asked = 0
    const m = { name: 't', complete: async () => { asked++; return 'music' } }
    expect(await resolveIntent('an ad for my shop', m)).toBe('ad')
    expect(asked).toBe(0)
    expect(await resolveIntent('something for my band', m)).toBe('music')
    expect(asked).toBe(1)
    expect(await resolveIntent('something', model(new Error('x')))).toBeNull()
  })

  it('every choice has 3–5 steps and a page', () => {
    for (const i of INTENTS) { expect(i.steps.length).toBeGreaterThanOrEqual(3); expect(i.steps.length).toBeLessThanOrEqual(5); expect(i.page).toBeTruthy() }
  })
})

import { addClips, emojiClip, MOTIONS, motionClips } from '../../src/renderer/src/engine/stickers'
import { removeBackground } from '../../src/renderer/src/engine/bgremove'

describe('stickers and motion graphics', () => {
  it('builds every motion graphic with its layers stacked bottom to top', () => {
    for (const m of MOTIONS) {
      const p = newProject()
      const clips = motionClips(m.id, p, 2, 'en')
      expect(clips.length).toBeGreaterThan(0)
      expect(clips.every((c) => c.start >= 2)).toBe(true)
      const ids = addClips(p, clips)
      const track = (id: string) => p.tracks.findIndex((t) => t.clips.some((c) => c.id === id))
      for (let i = 1; i < ids.length; i++) if (clips[i].start < clips[i - 1].start + clips[i - 1].duration) expect(track(ids[i])).toBeGreaterThan(track(ids[i - 1]))
      expect(parseProject(JSON.stringify(p)).tracks.flatMap((t) => t.clips)).toHaveLength(clips.length)
    }
  })
  it('scales to a 9:16 canvas and has Bangla text', () => {
    const p = newProject(); p.aspect = 'portrait9x16'
    const [c] = motionClips('bigTitle', p, 0, 'bn')
    expect(contentValue(c.content, 'text')!.text).toBe('বড় শিরোনাম')
    expect(emojiClip('🔥', 1, p).duration).toBe(3)
  })
})

describe('background removal', () => {
  const image = (w: number, h: number, f: (x: number, y: number) => number[]) => {
    const px = new Uint8ClampedArray(w * h * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([...f(x, y), 255], (y * w + x) * 4)
    return px
  }
  it('clears a plain backdrop and keeps the product, even where it is white inside', () => {
    // White backdrop, a red box with a white label in the middle of it.
    const px = image(40, 40, (x, y) => (x >= 10 && x < 30 && y >= 10 && y < 30 ? (x >= 16 && x < 24 && y >= 16 && y < 24 ? [250, 250, 250] : [200, 30, 30]) : [248, 248, 246]))
    const r = removeBackground(px, 40, 40)
    expect(r.ok).toBe(true)
    expect(px[3]).toBe(0)
    expect(px[(20 * 40 + 20) * 4 + 3]).toBe(255) // the white label is not connected to the edge
    expect(px[(12 * 40 + 12) * 4 + 3]).toBe(255)
    expect(r.removed).toBe(40 * 40 - 20 * 20)
  })
  it('leaves a busy photo alone', () => {
    let s = 7
    const px = image(30, 30, () => { s = (s * 16807) % 2147483647; return [s % 256, (s >> 8) % 256, (s >> 16) % 256] })
    expect(removeBackground(px, 30, 30).ok).toBe(false)
    expect(px[3]).toBe(255)
  })
})
