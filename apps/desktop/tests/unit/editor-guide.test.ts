import { expect, it } from 'vitest'
import { answerEditorQuestion } from '@engine/editorGuide'

it('routes everyday editing questions in English and Bangla without a provider', () => {
  for (const [question, action] of [
    ['How do I zoom in on a spot for three seconds and go back?', 'zoom'],
    ['I need to add media', 'add'],
    ['How do I speed up this audio clip?', 'speed'],
    ['পুরো ক্লিপের সাউন্ড মিউট করব কীভাবে?', 'audio'],
    ['ক্লিপের মাঝে ট্রানজিশন দিতে চাই', 'transitions'],
    ['Can I add a shape?', 'effects'],
    ['Can I import my existing audio recording?', 'voice'],
    ['ভিডিওতে কীভাবে ক্যাপশন দেব?', 'captions'],
    ['How do I undo a mistake?', 'timeline'],
    ['YouTube shorts export', 'export']
  ]) expect(answerEditorQuestion(question)[0]?.action, question).toBe(action)
  expect(answerEditorQuestion('What is the weather like?')).toEqual([])
})
