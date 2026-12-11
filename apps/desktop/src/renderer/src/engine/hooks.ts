// "Get hook ideas": five opening lines for the first 3 seconds. With an AI text model they are written for the topic;
// without one (or if it fails) they offer angles the creator can substantiate with their video.
// A chosen hook goes in as a big animated title over the first 3 seconds.
import type { TextModel } from './ai'
import type { Clip, Project, TextAnimation } from './model'
import { canvasSize, newClip, newTextLayer, rgba, textContent } from './model'
import { addOverlayClip } from './edit'
import { hookIdeas, hookInput, type HookGoal } from './hookAngles'

export type HookLang = 'en' | 'bn'

/** Five local suggestions for callers that only need the copy. */
export function ruleHooks(topic: string, lang: HookLang, n = 5, goal: HookGoal = 'all', detail = ''): string[] {
  return hookIdeas(topic, lang, goal, detail).slice(0, n).map((idea) => idea.text)
}

export function hookPrompt(topic: string, lang: HookLang, goal: HookGoal = 'all', detail = ''): string {
  return `Topic: ${topic}
Goal: ${goal}
Language: ${lang === 'bn' ? 'Bangla (Bengali script)' : 'English'}${detail ? '\nCreator detail: ' + detail : ''}`
}

const HOOK_SYSTEM = 'Write five short, distinct video openings, as a JSON array of strings. Use result, visual detail, question, process or story angles appropriate to the goal. Use only supplied facts. Do not invent a claim, number, quote or personal experience. Keep each under 12 words. The video should be able to show what the hook promises.'

/** Reads the model's reply: a JSON array, or one hook per line. */
export function parseHooks(reply: string): string[] {
  const m = reply.match(/\[[\s\S]*\]/)
  let list: unknown[] = []
  if (m) { try { list = JSON.parse(m[0]) } catch { list = [] } }
  if (!list.length) list = reply.split('\n')
  const clean = list.filter((x): x is string => typeof x === 'string')
    .map((s) => s.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').replace(/^["“]|["”]$/g, '').trim())
    .filter((s) => s.length > 2 && s.length < 120)
  const seen = new Set<string>()
  return clean.filter((s) => {
    const key = s.toLocaleLowerCase().replace(/[.!?।]+$/u, '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 5)
}

/** AI hooks when a model is set up; the built-in ones otherwise or if anything goes wrong. */
export async function getHooks(m: TextModel | null, topic: string, lang: HookLang, goal: HookGoal = 'all', detail = ''): Promise<{ hooks: string[]; ai: boolean }> {
  if (m && topic.trim()) {
    try {
      const hooks = parseHooks(m.tokenSaver
        ? await m.complete('Five distinct hooks as JSON strings. ≤12 words each. Use only supplied facts.', hookPrompt(hookInput(topic, 80), lang, goal, hookInput(detail, 120)), lang === 'bn' ? 280 : 150)
        : await m.complete(HOOK_SYSTEM, hookPrompt(hookInput(topic, 140), lang, goal, hookInput(detail, 240)), 400))
      if (hooks.length >= 3) return { hooks, ai: true }
    } catch { /* fall through */ }
  }
  return { hooks: ruleHooks(topic, lang, 5, goal, detail), ai: false }
}

/** The hook as a title clip: big, boxed, near the top third, animated in, for the first 3 seconds. */
export const HOOK_LOOKS = ['boxed', 'headline', 'quiet'] as const
export type HookLook = (typeof HOOK_LOOKS)[number]

export function hookClip(text: string, animation: TextAnimation = 'slam', seconds = 3, look: HookLook = 'boxed', width = 1080): Clip {
  const base = Math.max(12, Math.min(112, Math.round(width * 0.078)))
  const layer = newTextLayer(text, {
    fontName: 'Hind Siliguri Bold', fontSize: look === 'quiet' ? base * 0.76 : base,
    background: look === 'headline' ? undefined : look === 'quiet' ? rgba(0.06, 0.08, 0.14, 0.78) : rgba(0.03, 0.04, 0.08, 0.88),
    stroke: look === 'headline' ? rgba(0, 0, 0, 0.9) : undefined, strokeWidth: look === 'headline' ? Math.max(1, base * 0.035) : 0,
    animation: look === 'quiet' ? 'fadeUp' : animation, wrap: 0.78
  })
  const c = newClip(textContent(layer), 0, seconds)
  c.baseTransform = { ...c.baseTransform, y: look === 'quiet' ? 0.68 : 0.3 }
  return c
}

/** Adds the hook over the start of the video; any earlier hook title is replaced. Returns the new clip's id. */
export function insertHook(p: Project, text: string, animation: TextAnimation = 'slam', look: HookLook = 'boxed', seconds = 3): string {
  for (const t of p.tracks) t.clips = t.clips.filter((c) => !c.isHook)
  const z = p.tracks.reduce((top, track) => track.clips.reduce((n, clip) => Math.max(n, clip.z ?? 0), top), 0)
  const c = { ...hookClip(text, animation, seconds, look, canvasSize(p).width), isHook: true, z: z + 1 }
  addOverlayClip(p, c)
  return c.id
}
