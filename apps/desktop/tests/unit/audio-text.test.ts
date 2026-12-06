import { describe, expect, it } from 'vitest'
import { mediaContent, newClip } from '@engine/model'
import { envelope, gainAt, mergedSpeech } from '@engine/audio'
import { cssFont, resolveFont } from '@engine/fonts'
import { visibleText, wrapLines } from '@engine/render'

describe('audio envelope', () => {
  it('merges speech with gaps under a second', () => {
    expect(mergedSpeech([{ start: 5, end: 6 }, { start: 0, end: 2 }, { start: 2.5, end: 3 }])).toEqual([{ start: 0, end: 3 }, { start: 5, end: 6 }])
  })

  it('ducks music under voice with attack and release', () => {
    const music = newClip(mediaContent('m'), 0, 20)
    const speech = [{ start: 5, end: 8 }]
    expect(gainAt(music, 2, speech, 0.25)).toBe(1)
    expect(gainAt(music, 6, speech, 0.25)).toBe(0.25)
    expect(gainAt(music, 4.85, speech, 0.25)).toBeCloseTo(0.625)
    expect(gainAt(music, 8.25, speech, 0.25)).toBeCloseTo(0.625)
    const pts = envelope(music, speech, 0.25).map((p) => p.time)
    expect(pts).toEqual([0, 4.7, 5, 8, 8.5, 20])
  })

  it('fades in and out', () => {
    const c = newClip(mediaContent('m'), 10, 10, { fadeIn: 2, fadeOut: 4, volume: 0.8 })
    expect(gainAt(c, 11, [], undefined)).toBeCloseTo(0.4)
    expect(gainAt(c, 18, [], undefined)).toBeCloseTo(0.4)
  })
})

describe('text', () => {
  it('maps the font names projects use', () => {
    expect(resolveFont('Hind Siliguri Bold')).toEqual({ family: 'Hind Siliguri', weight: 700, known: true })
    expect(resolveFont('HindSiliguri-SemiBold')).toEqual({ family: 'Hind Siliguri', weight: 600, known: true })
    expect(resolveFont('AnekBangla-Medium_Bold').weight).toBe(700)
    expect(resolveFont('BebasNeue-Regular').family).toBe('Bebas Neue')
    expect(resolveFont('Helvetica-Bold')).toEqual({ family: 'Helvetica', weight: 700, known: false })
    expect(cssFont('Poppins', 40)).toMatch(/^400 40px "Poppins", "Hind Siliguri"/)
  })

  it('wraps words, breaks long words and keeps newlines', () => {
    const measure = (s: string) => s.length * 10
    expect(wrapLines('aaa bbb ccc', 75, measure)).toEqual(['aaa bbb', 'ccc'])
    expect(wrapLines('abcdefghij', 40, measure)).toEqual(['abcd', 'efgh', 'ij'])
    expect(wrapLines('one\ntwo', 1000, measure)).toEqual(['one', 'two'])
  })

  it('types text out and reveals words', () => {
    const layer = { text: 'আমার সোনার বাংলা', fontName: 'x', fontSize: 10, color: { r: 1, g: 1, b: 1, a: 1 }, strokeWidth: 0, animation: 'wordByWord' as const }
    expect(visibleText(layer, 0)).toBe('আমার')
    expect(visibleText(layer, 0.4)).toBe('আমার সোনার')
    // 4 user-perceived characters: আ, মা, র, space (a vowel sign never appears without its letter)
    expect(visibleText({ ...layer, animation: 'typewriter' }, 0.25)).toBe('আমার ')
    expect(visibleText({ ...layer, animation: 'typewriter' }, 0.12)).toBe('আমা')
  })
})
