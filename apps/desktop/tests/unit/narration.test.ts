import { describe, expect, it } from 'vitest'
import { planNarration } from '../../src/renderer/src/engine/narrationPlan'

describe('narration delivery', () => {
  it('keeps Bangla punctuation, including a short comma phrase and a question ending in a quote', () => {
    const beats = planNarration('শুনুন, আজ ৩.৫%। “আপনি আসবেন?” দারুণ!', 'bn', 'story')
    expect(beats.map((beat) => beat.text)).toEqual(['শুনুন,', 'আজ ৩.৫%।', '“আপনি আসবেন?”', 'দারুণ!'])
    expect(beats[1].spoken).toContain('তিন দশমিক পাঁচ শতাংশ')
    expect(beats[0].pause).toBeLessThan(beats[1].pause)
    expect(beats[2].tail).toBeGreaterThan(0)
    expect(beats[3].pitch).toBeGreaterThan(beats[1].pitch)
  })

  it('applies different delivery to the same voice script in both languages', () => {
    for (const [language, script] of [['en', 'Ready? Let us begin!'], ['bn', 'প্রস্তুত? চলুন শুরু করি!']] as const) {
      const story = planNarration(script, language, 'story')
      const energetic = planNarration(script, language, 'energetic')
      expect(story.map((beat) => beat.text)).toEqual(energetic.map((beat) => beat.text))
      expect(story[0].rate).toBeLessThan(energetic[0].rate)
      expect(story[0].pause).toBeGreaterThan(energetic[0].pause)
      expect(story[0].tail).toBeGreaterThan(0)
    }
  })
})
