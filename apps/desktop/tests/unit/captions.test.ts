import { describe, expect, it } from 'vitest'
import { CAPTION_STYLES, cueEnd, cueStart, cueText } from '@engine/model'
import { CAPTION_STYLE_LIST, activeCue, captionEdits, captionStyle, captionWords, chunkCues, toSRT } from '@engine/captions'

const words = (text: string, each = 0.5, gapAfter = -1) =>
  text.split(' ').map((w, i) => ({ text: w, start: i * each + (gapAfter >= 0 && i > gapAfter ? 1 : 0), end: (i + 1) * each + (gapAfter >= 0 && i > gapAfter ? 1 : 0) }))

describe('captions', () => {
  it('has the same 10 styles as the macOS app', () => {
    expect(CAPTION_STYLE_LIST.map((s) => s.id)).toEqual([...CAPTION_STYLES])
    expect(captionStyle('bounce').mode).toBe('oneWord')
  })

  it('groups words into cues by count and pauses', () => {
    const cues = chunkCues(words('এক দুই তিন চার পাঁচ ছয়', 0.5, 1), 3)
    expect(cues.map(cueText)).toEqual(['এক দুই', 'তিন চার পাঁচ', 'ছয়'])
  })

  it('writes SRT', () => {
    const srt = toSRT(chunkCues(words('hello world again'), 2))
    expect(srt).toBe('1\n00:00:00,000 --> 00:00:01,000\nhello world\n\n2\n00:00:01,000 --> 00:00:01,500\nagain\n')
  })

  it('picks words per style mode', () => {
    const [cue] = chunkCues(words('make videos faster'), 5)
    expect(captionWords(cue, 0.6, captionStyle('karaoke')).map((w) => w.active)).toEqual([false, true, false])
    expect(captionWords(cue, 0.6, captionStyle('typewriter')).map((w) => w.text)).toEqual(['make', 'videos'])
    expect(captionWords(cue, 1.2, captionStyle('bounce'))).toEqual([{ text: 'FASTER', active: true }])
    expect(activeCue([cue], 1.6)).toBe(cue)
    expect(activeCue([cue], 1.7)).toBeUndefined()
  })

  it('shows the next cue immediately and keeps word timings during a correction', () => {
    const [first, second] = chunkCues(words('one two three four'), 2)
    expect(activeCue([first, second], 1)).toBe(second)
    const [edited] = captionEdits.setText([first], first.id, 'Someone spoke')
    expect(edited.words).toEqual([
      { text: 'Someone', start: 0, end: 0.5 },
      { text: 'spoke', start: 0.5, end: 1 }
    ])
  })

  it('edits like the macOS app', () => {
    let cues = chunkCues(words('one two three four'), 2)
    const [a, b] = cues
    cues = captionEdits.setText(cues, a.id, 'uno dos tres')
    expect(cueText(cues[0])).toBe('uno dos tres')
    expect(cueStart(cues[0])).toBe(0); expect(cueEnd(cues[0])).toBeCloseTo(1)
    cues = captionEdits.mergeWithNext(cues, a.id)
    expect(cues).toHaveLength(1)
    cues = captionEdits.split(cues, a.id)
    expect(cues.map(cueText)).toEqual(['uno dos', 'tres three four'])
    cues = captionEdits.shift(cues, cues[0].id, -5)
    expect(cueStart(cues[0])).toBe(0)
    cues = captionEdits.add(cues, 0.5, 'new line')
    expect(cueStart(cues[cues.length - 1])).toBeCloseTo(2)
    expect(captionEdits.setText(cues, cues[0].id, '  ')).toHaveLength(cues.length - 1)
    expect(b).toBeDefined()
  })
})
