import type { HookLang } from './hooks'

export const HOOK_GOALS = ['all', 'teach', 'demo', 'story', 'promo'] as const
export type HookGoal = (typeof HOOK_GOALS)[number]
type Goal = Exclude<HookGoal, 'all'>
type Locale<T> = Record<HookLang, T>
type Line = (topic: string, detail: string) => string

interface Angle {
  id: string
  goals: readonly Goal[]
  label: Locale<string>
  shot: Locale<string>
  line: Locale<Line>
  needsDetail?: true
}

const angles: readonly Angle[] = [
  { id: 'result', goals: ['teach', 'demo', 'promo'], label: { en: 'Result first', bn: 'ফলাফল আগে' },
    shot: { en: 'Open on the finished result, then cut back to the process.', bn: 'শেষ ফলাফল দেখিয়ে শুরু করুন, তারপর প্রক্রিয়ায় ফিরুন।' },
    line: { en: (t) => `See how ${t} turns out`, bn: (t) => `${t} শেষে কেমন হয়, দেখুন` } },
  { id: 'detail', goals: ['teach', 'demo', 'story'], label: { en: 'One detail', bn: 'একটি ডিটেইল' },
    shot: { en: 'Fill the frame with the detail you will explain.', bn: 'যে ডিটেইলটি ব্যাখ্যা করবেন, প্রথম শটে সেটি বড় করে দেখান।' },
    line: { en: (t) => `Look closely at this part of ${t}`, bn: (t) => `${t}-এর এই অংশটা ভালো করে দেখুন` } },
  { id: 'moment', goals: ['story'], label: { en: 'Mid-story', bn: 'ঘটনার মাঝখানে' },
    shot: { en: 'Begin at the decision or turning point. Explain the setup after the cut.', bn: 'সিদ্ধান্ত বা মোড় ঘোরানো মুহূর্ত দিয়ে শুরু করুন। পরের কাটে পটভূমি দিন।' },
    line: { en: (t) => `Back to the moment ${t} changed`, bn: (t) => `যে মুহূর্তে ${t} বদলে গেল` } },
  { id: 'inside', goals: ['demo', 'promo', 'story'], label: { en: 'Behind the scenes', bn: 'পর্দার পেছনে' },
    shot: { en: 'Open on a step, tool or person viewers rarely see.', bn: 'দর্শক সচরাচর দেখেন না এমন ধাপ, টুল বা মানুষ দিয়ে শুরু করুন।' },
    line: { en: (t) => `Inside the making of ${t}`, bn: (t) => `${t} বানানোর পেছনের গল্প` } },
  { id: 'first-check', goals: ['teach', 'demo'], label: { en: 'First check', bn: 'প্রথম যাচাই' },
    shot: { en: 'Show what to inspect and what a good result looks like.', bn: 'কী যাচাই করবেন এবং ভালো ফল দেখতে কেমন, দেখান।' },
    line: { en: (t) => `Check this before you try ${t}`, bn: (t) => `${t} চেষ্টা করার আগে এটা দেখুন` } },
  { id: 'walkthrough', goals: ['teach', 'demo'], label: { en: 'Demo in action', bn: 'কাজের ডেমো' },
    shot: { en: 'Start with your hands, screen or tool already in motion.', bn: 'হাত, স্ক্রিন বা টুল চলতে থাকা অবস্থায় শুরু করুন।' },
    line: { en: (t) => `Watch ${t} from the first step`, bn: (t) => `প্রথম ধাপ থেকে ${t} দেখুন` } },
  { id: 'decision', goals: ['story', 'teach'], label: { en: 'Viewer choice', bn: 'দর্শকের সিদ্ধান্ত' },
    shot: { en: 'Show the alternatives before revealing the choice and why it mattered.', bn: 'সিদ্ধান্ত ও তার কারণ বলার আগে বিকল্পগুলো দেখান।' },
    line: { en: (t) => `What would you do here with ${t}?`, bn: (t) => `${t} নিয়ে এই জায়গায় আপনি কী করতেন?` } },
  { id: 'comparison', goals: ['demo', 'promo'], label: { en: 'Before and after', bn: 'আগে ও পরে' },
    shot: { en: 'Use matched framing so the viewer can spot what changed.', bn: 'একই ফ্রেমিং রাখুন, যাতে বদলটা চোখে পড়ে।' },
    line: { en: (t) => `${t}: before and after`, bn: (t) => `${t} · আগে ও পরে` } },
  { id: 'fit', goals: ['promo', 'demo'], label: { en: 'Buyer question', bn: 'ক্রেতার প্রশ্ন' },
    shot: { en: 'Show it in the situation a buyer would actually use it in.', bn: 'ক্রেতা যে পরিস্থিতিতে ব্যবহার করবেন, সেখানে দেখান।' },
    line: { en: (t) => `Would ${t} fit your setup?`, bn: (t) => `${t} আপনার কাজে মানাবে কি?` } },
  { id: 'check-test', goals: ['demo', 'teach'], label: { en: 'Put it to the test', bn: 'টেস্ট করে দেখি' },
    shot: { en: 'Show the test conditions before the result. Keep the result in the cut.', bn: 'ফলাফলের আগে টেস্টের শর্ত দেখান। ফলাফলটি কাটে রাখুন।' },
    line: { en: (t) => `What happens when we test ${t}?`, bn: (t) => `${t} টেস্ট করলে কী হয়?` } },
  { id: 'small-moment', goals: ['story'], label: { en: 'Small moment', bn: 'ছোট একটি মুহূর্ত' },
    shot: { en: 'Open on an ordinary object or sound that matters later in the story.', bn: 'গল্পে পরে গুরুত্বপূর্ণ হবে এমন সাধারণ বস্তু বা শব্দ দিয়ে খুলুন।' },
    line: { en: (t) => `It started with ${t}`, bn: (t) => `শুরুটা হয়েছিল ${t} দিয়ে` } },
  { id: 'in-the-box', goals: ['promo', 'demo'], label: { en: 'What you get', bn: 'যা পাবেন' },
    shot: { en: 'Show the actual contents or deliverables together in the first shot.', bn: 'প্রথম শটে যা যা পাওয়া যাবে, একসঙ্গে দেখান।' },
    line: { en: (t) => `Here’s what comes with ${t}`, bn: (t) => `${t}-এর সঙ্গে যা যা পাবেন` } },
  { id: 'proof', goals: ['demo', 'promo'], label: { en: 'Show the proof', bn: 'প্রমাণ দেখান' }, needsDetail: true,
    shot: { en: 'Put the evidence on screen in the opening shot and leave time to read it.', bn: 'শুরুর শটেই প্রমাণ দেখান এবং পড়ার সময় দিন।' },
    line: { en: (t, d) => `${d} · A closer look at ${t}`, bn: (t, d) => `${d} · ${t} কাছ থেকে দেখি` } },
  { id: 'caveat', goals: ['teach', 'promo'], label: { en: 'Practical caveat', bn: 'ব্যবহারের আগে খেয়াল' }, needsDetail: true,
    shot: { en: 'Show where the caveat matters and how to handle it.', bn: 'কোথায় বিষয়টি কাজে লাগে এবং কী করবেন, দেখান।' },
    line: { en: (t, d) => `Using ${t}? Start with this: ${d}`, bn: (t, d) => `${t} ব্যবহার করবেন? আগে ${d} দেখুন` } },
  { id: 'cold-open', goals: ['story'], label: { en: 'Cold open', bn: 'কোল্ড ওপেন' }, needsDetail: true,
    shot: { en: 'Use the actual event, line or sound before the context.', bn: 'পটভূমি বলার আগে আসল ঘটনা, সংলাপ বা শব্দটি দিন।' },
    line: { en: (_, d) => d, bn: (_, d) => d } },
  { id: 'step-preview', goals: ['teach', 'demo'], label: { en: 'Show the first step', bn: 'প্রথম ধাপ দেখান' }, needsDetail: true,
    shot: { en: 'Show the step while the line is on screen.', bn: 'লাইনটি স্ক্রিনে থাকার সময়ই ধাপটি দেখান।' },
    line: { en: (t, d) => `${t} starts here: ${d}`, bn: (t, d) => `${t} শুরু করুন এখান থেকে · ${d}` } }
]

export interface HookIdea { id: string; label: string; text: string; shot: string }
export const hookInput = (s: string, limit: number): string => {
  const clean = s.trim().replace(/\s+/g, ' ').replace(/[.!?।]+$/u, '')
  const chars = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(clean)]
  return chars.length > limit ? chars.slice(0, limit - 1).map((p) => p.segment).join('').trimEnd() + '…' : clean
}

/** The catalog is available offline. Evidence-specific angles appear only when the creator enters a detail. */
export function hookIdeas(topic: string, lang: HookLang, goal: HookGoal = 'all', detail = ''): HookIdea[] {
  const t = hookInput(topic, 50) || (lang === 'bn' ? 'এই বিষয়' : 'this topic')
  const d = hookInput(detail, 64)
  return angles
    .filter((a) => (goal === 'all' || a.goals.includes(goal)) && (!a.needsDetail || d))
    .sort((a, b) => Number(Boolean(b.needsDetail)) - Number(Boolean(a.needsDetail)))
    .map((a) => ({ id: a.id, label: a.label[lang], text: a.line[lang](t, d), shot: a.shot[lang] }))
}
