// "Get hook ideas": five opening lines for the first 3 seconds. With an AI text model they are written for the topic;
// without one (or if it fails) they offer angles the creator can substantiate with their video.
// A chosen hook goes in as a big animated title over the first 3 seconds.
import type { TextModel } from './ai'
import type { Clip, Project, TextAnimation } from './model'
import { clipEnd, newClip, newTextLayer, newTrack, rgba, textContent } from './model'

export type HookLang = 'en' | 'bn'

const PATTERNS: Record<HookLang, ((topic: string) => string)[]> = {
  en: [
    (t) => `Where do you start with ${t}?`,
    (t) => `What matters most about ${t}?`,
    (t) => `What does ${t} look like in practice?`,
    (t) => `What should you look for in ${t}?`,
    (t) => `Let's look closer at ${t}`,
    (t) => `What can ${t} teach us?`,
    (t) => `A closer look at ${t}`,
    (t) => `What makes ${t} worth a closer look?`
  ],
  bn: [
    (t) => `${t} নিয়ে কোথা থেকে শুরু করবেন?`,
    (t) => `${t} নিয়ে কোন বিষয়টা সবচেয়ে জরুরি?`,
    (t) => `বাস্তবে ${t} কেমন দেখায়?`,
    (t) => `${t} দেখার সময় কী খেয়াল করবেন?`,
    (t) => `চলুন ${t} একটু কাছ থেকে দেখি`,
    (t) => `${t} থেকে কী শেখা যায়?`,
    (t) => `${t} নিয়ে একবার বিস্তারিত দেখি`,
    (t) => `${t} কেন আরও ভালো করে দেখার মতো?`
  ]
}

/** Built-in hooks: five different patterns, picked so the same topic always gives the same list. */
export function ruleHooks(topic: string, lang: HookLang, n = 5): string[] {
  const t = topic.trim().replace(/[.!?।]+$/, '') || (lang === 'bn' ? 'এই ভিডিও' : 'this')
  const list = PATTERNS[lang]
  let seed = 0
  for (const ch of t) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0
  const start = seed % list.length
  return Array.from({ length: Math.min(n, list.length) }, (_, i) => list[(start + i) % list.length](t))
}

export function hookPrompt(topic: string, lang: HookLang): string {
  return `Write 5 distinct opening lines for a short video about: ${topic}
Language: ${lang === 'bn' ? 'Bangla (Bengali script)' : 'English'}. Each at most 10 words, spoken in under 3 seconds.
Use concrete questions or payoffs the creator can show. Use supplied facts. Avoid invented numbers, claims and personal experience.
Reply with a JSON array of 5 strings only.`
}

/** Reads the model's reply: a JSON array, or one hook per line. */
export function parseHooks(reply: string): string[] {
  const m = reply.match(/\[[\s\S]*\]/)
  let list: unknown[] = []
  if (m) { try { list = JSON.parse(m[0]) } catch { list = [] } }
  if (!list.length) list = reply.split('\n')
  return list
    .filter((x): x is string => typeof x === 'string')
    .map((s) => s.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').replace(/^["“]|["”]$/g, '').trim())
    .filter((s) => s.length > 2 && s.length < 120)
    .slice(0, 5)
}

/** AI hooks when a model is set up; the built-in ones otherwise or if anything goes wrong. */
export async function getHooks(m: TextModel | null, topic: string, lang: HookLang): Promise<{ hooks: string[]; ai: boolean }> {
  if (m && topic.trim()) {
    try {
      const hooks = parseHooks(m.tokenSaver
        ? await m.complete('5 distinct hooks as JSON strings. Use only supplied facts.', `${lang} · ≤10 words each\n${topic.trim()}`, lang === 'bn' ? 280 : 150)
        : await m.complete('Write short video openings the creator can deliver.', hookPrompt(topic, lang), 400))
      if (hooks.length >= 3) return { hooks, ai: true }
    } catch { /* fall through */ }
  }
  return { hooks: ruleHooks(topic, lang), ai: false }
}

/** The hook as a title clip: big, boxed, near the top third, animated in, for the first 3 seconds. */
export function hookClip(text: string, animation: TextAnimation = 'slam', seconds = 3): Clip {
  const layer = newTextLayer(text, { fontName: 'Hind Siliguri Bold', fontSize: 84, background: rgba(0, 0, 0, 0.55), animation, wrap: 0.8 })
  const c = newClip(textContent(layer), 0, seconds)
  c.baseTransform = { ...c.baseTransform, y: 0.3 }
  c.fadeOut = 0.2
  return c
}

/** Puts a clip on the first overlay track that is free at its time (a new one if none is). Returns the track index. */
export function placeOverlay(p: Project, clip: Clip): number {
  const free = (i: number) => p.tracks[i].clips.every((c) => clipEnd(c) <= clip.start || c.start >= clipEnd(clip))
  const first = p.tracks.findIndex((t) => t.kind === 'visual')
  let ti = p.tracks.findIndex((t, i) => t.kind === 'visual' && i !== first && free(i))
  if (ti < 0) {
    const lastVisual = p.tracks.map((t) => t.kind).lastIndexOf('visual')
    const n = p.tracks.filter((t) => t.kind === 'visual').length
    p.tracks.splice(lastVisual + 1, 0, newTrack('visual', `Overlay ${n}`))
    ti = lastVisual + 1
  }
  p.tracks[ti].clips.push(clip)
  return ti
}

/** Adds the hook over the start of the video; any earlier hook title is replaced. Returns the new clip's id. */
export function insertHook(p: Project, text: string, animation: TextAnimation = 'slam'): string {
  for (const t of p.tracks) t.clips = t.clips.filter((c) => !c.isHook)
  const c = { ...hookClip(text, animation), isHook: true }
  placeOverlay(p, c)
  return c.id
}
