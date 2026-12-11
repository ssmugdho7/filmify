import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MUSIC_BEDS, REELS_TEMPLATES, SOUND_EFFECTS, TEXT_PRESETS, presetClip, soundItem } from '../../src/renderer/src/engine/templates'
import { GRAPHIC_TEMPLATES, PROJECT_TEMPLATES, graphicClips } from '../../src/renderer/src/engine/templateLibrary'
import { contentKind, contentValue, projectDuration, fileURLToPath, parseProject, serializeProject, TEXT_ANIMATIONS } from '../../src/renderer/src/engine/model'

const shared = resolve(__dirname, '../../../../shared')

describe('templates', () => {
  it('has the 20 text presets with valid animations, in both languages', () => {
    expect(TEXT_PRESETS).toHaveLength(20)
    for (const p of TEXT_PRESETS) {
      expect(TEXT_ANIMATIONS).toContain(p.animation)
      expect(p.text.en && p.text.bn).toBeTruthy()
    }
  })
  it('makes a text clip from a preset at the playhead', () => {
    const c = presetClip(TEXT_PRESETS.find((p) => p.id === 'sale')!, 2.5, true)
    const t = contentValue(c.content, 'text')!
    expect(c.start).toBe(2.5)
    expect(t.text).toBe('৫০% ছাড়')
    expect(t.background).toBeDefined()
    expect(c.baseTransform.y).toBeCloseTo(0.3)
  })
  it('keeps text readable on boxed presets', () => {
    const lum = (c: { r: number; g: number; b: number }) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
    for (const p of TEXT_PRESETS.filter((x) => x.box && x.box.a > 0.5)) expect(Math.abs(lum(p.color) - lum(p.box!)), p.id).toBeGreaterThan(0.3)
  })
  it('builds every Reels template as a valid 9:16 project that round-trips', () => {
    for (const r of REELS_TEMPLATES) for (const bn of [false, true]) {
      const p = r.make(bn)
      expect(p.aspect).toBe('portrait9x16')
      expect(p.tracks.flatMap((t) => t.clips).length).toBeGreaterThan(0)
      expect(parseProject(serializeProject(p))).toEqual(parseProject(serializeProject(p)))
    }
  })
  it('round-trips template shot labels and editable graphics in both languages without external assets', () => {
    expect(new Set(PROJECT_TEMPLATES.map((template) => template.id)).size).toBe(PROJECT_TEMPLATES.length)
    expect(PROJECT_TEMPLATES.some((template) => template.aspect === 'landscape16x9')).toBe(true)
    for (const template of PROJECT_TEMPLATES.filter((tpl) => !REELS_TEMPLATES.some((r) => r.id === tpl.id))) {
      for (const lang of ['en', 'bn'] as const) {
        const p = parseProject(serializeProject(template.make(lang)))
        expect(p.aspect).toBe(template.aspect)
        expect(p.media).toEqual([])
        const main = p.tracks[0].clips
        expect(main.length).toBeGreaterThanOrEqual(3)
        expect(main.every((clip) => !!clip.templateSlot)).toBe(true)
        expect(projectDuration(p)).toBeCloseTo(main.at(-1)!.start + main.at(-1)!.duration)
        for (const graphic of GRAPHIC_TEMPLATES) {
          const clips = graphicClips(graphic, p, 5, lang)
          expect(clips.some((clip) => contentKind(clip.content) === 'text')).toBe(true)
          expect(Math.min(...clips.map((clip) => clip.start))).toBe(5)
          expect(clips.every((clip, i) => i === 0 || clip.z! > clips[i - 1].z!)).toBe(true)
        }
      }
    }
  })

  it('points at sound files that exist', () => {
    expect(SOUND_EFFECTS.length).toBe(16)
    expect(MUSIC_BEDS.length).toBe(4)
    for (const s of [...SOUND_EFFECTS, ...MUSIC_BEDS]) expect(existsSync(fileURLToPath(soundItem(s, shared, 1).url)), s.file).toBe(true)
  })
})
