// Stickers and motion graphics, built from the layer types the project already has (text, shape), so they render the
// same in the preview, the export and the macOS app, and stay editable afterwards. Emoji stickers are drawn by the
// system's own emoji font. Nothing here is copied from another app's template packs.
import type { Clip, Keyframe, Project, RGBA, ShapeKind, TextAnimation, Transform } from './model'
import { canvasSize, newClip, newShapeLayer, newTextLayer, rgba, shapeContent, textContent, uuid, WHITE } from './model'
import { addOverlayClip } from './edit'

export const EMOJI_STICKERS = ['🔥', '😂', '😍', '👍', '👏', '🎉', '💯', '⭐', '❤️', '😮', '🤯', '👀', '✅', '❌', '⚡', '🚀', '💰', '🛒', '📣', '🎁', '👉', '👇', '💡', '🙏']

export type MotionID = 'subscribe' | 'follow' | 'lowerThird' | 'sale' | 'newBadge' | 'arrow' | 'countdown' | 'bigTitle' | 'checklist' | 'like'
export const MOTIONS: { id: MotionID; en: string; bn: string }[] = [
  { id: 'subscribe', en: 'Subscribe button', bn: 'সাবস্ক্রাইব বাটন' },
  { id: 'follow', en: 'Follow for more', bn: 'ফলো করুন' },
  { id: 'like', en: 'Like + comment', bn: 'লাইক + কমেন্ট' },
  { id: 'lowerThird', en: 'Name lower third', bn: 'নামের ব্যানার' },
  { id: 'sale', en: 'Sale badge', bn: 'সেল ব্যাজ' },
  { id: 'newBadge', en: '“New” badge', bn: '“নতুন” ব্যাজ' },
  { id: 'arrow', en: 'Pointing arrow', bn: 'তীর চিহ্ন' },
  { id: 'countdown', en: '3-2-1 countdown', bn: '৩-২-১ কাউন্টডাউন' },
  { id: 'bigTitle', en: 'Big title', bn: 'বড় শিরোনাম' },
  { id: 'checklist', en: 'Checklist', bn: 'চেকলিস্ট' }
]

const RED = rgba(0.93, 0.13, 0.2), YELLOW = rgba(1, 0.8, 0.05), DARK = rgba(0.08, 0.09, 0.13, 0.9)
const at = (c: Clip, x: number, y: number, scale = 1, rotation = 0): Clip => ({ ...c, baseTransform: { ...c.baseTransform, x, y, scale, rotation } })
/** Shapes have no text animations, so they pop in with keyframes: 0 → 110 % → 100 %. */
function popIn(c: Clip): Clip {
  const b = c.baseTransform, k = (time: number, scale: number, opacity = 1): Keyframe => ({ id: uuid(), time, transform: { ...b, scale: b.scale * scale, opacity } as Transform, easing: 'easeOut' })
  return { ...c, keyframes: [k(0, 0.01, 0), k(0.22, 1.1), k(0.36, 1)] }
}
const text = (s: string, start: number, d: number, o: { size?: number; color?: RGBA; bg?: RGBA; anim?: TextAnimation; stroke?: boolean } = {}) =>
  newClip(textContent(newTextLayer(s, { fontName: 'Hind Siliguri Bold', fontSize: o.size ?? 64, color: o.color ?? { ...WHITE }, background: o.bg, animation: o.anim ?? 'popIn',
    stroke: o.stroke ? rgba(0, 0, 0) : undefined, strokeWidth: o.stroke ? 6 : 0 })), start, d)
const shape = (kind: ShapeKind, w: number, h: number, fill: RGBA, start: number, d: number) => newClip(shapeContent({ ...newShapeLayer(kind), size: { width: w, height: h }, fill }), start, d)

/** The clips of one motion graphic at `start`, bottom layer first. Sizes follow the canvas so 9:16 looks right too. */
export function motionClips(id: MotionID, p: Project, start: number, lang: 'en' | 'bn'): Clip[] {
  const { width: W, height: H } = canvasSize(p)
  const u = Math.min(W, H) / 1080 // 1 at 1080p
  const bn = lang === 'bn'
  switch (id) {
    case 'subscribe': return [
      popIn(at(shape('roundedRect', 520 * u, 130 * u, RED, start, 4), 0.5, 0.82)),
      at(text(bn ? '🔔 সাবস্ক্রাইব' : '🔔 SUBSCRIBE', start + 0.15, 3.85, { size: 60 * u, anim: 'popIn' }), 0.5, 0.82)
    ]
    case 'follow': return [at(text(bn ? 'আরও পেতে ফলো করুন 👉' : 'Follow for more 👉', start, 3, { size: 64 * u, bg: DARK, anim: 'slideUp' }), 0.5, 0.8)]
    case 'like': return [
      at(text('👍', start, 3, { size: 120 * u, anim: 'bounce' }), 0.38, 0.8),
      at(text('💬', start + 0.3, 2.7, { size: 120 * u, anim: 'bounce' }), 0.62, 0.8)
    ]
    case 'lowerThird': return [
      at(shape('rectangle', 760 * u, 150 * u, DARK, start, 5), 0.06 + (380 * u) / W, 0.84),
      at(shape('rectangle', 14 * u, 150 * u, YELLOW, start, 5), 0.06, 0.84),
      at(text(bn ? 'আপনার নাম' : 'Your Name', start + 0.2, 4.8, { size: 56 * u, anim: 'slideIn' }), 0.06 + (380 * u) / W, 0.83)
    ]
    case 'sale': return [
      popIn(at(shape('star', 340 * u, 340 * u, YELLOW, start, 4), 0.78, 0.2, 1, 12)),
      at(text(bn ? 'সেল\n৫০% ছাড়' : 'SALE\n50% OFF', start + 0.2, 3.8, { size: 52 * u, color: rgba(0.1, 0.1, 0.1), anim: 'popIn' }), 0.78, 0.2)
    ]
    case 'newBadge': return [
      popIn(at(shape('circle', 220 * u, 220 * u, RED, start, 4), 0.82, 0.18)),
      at(text(bn ? 'নতুন' : 'NEW', start + 0.2, 3.8, { size: 64 * u, anim: 'popIn' }), 0.82, 0.18)
    ]
    case 'arrow': return [popIn(at(shape('arrow', 360 * u, 160 * u, YELLOW, start, 3), 0.5, 0.5, 1, -30))]
    case 'countdown': return ['3', '2', '1'].map((n, i) => at(text(bn ? '৩২১'[i] : n, start + i, 1, { size: 300 * u, anim: 'slam', stroke: true }), 0.5, 0.5))
    case 'bigTitle': return [at(text(bn ? 'বড় শিরোনাম' : 'BIG TITLE', start, 3, { size: 140 * u, anim: 'slam', stroke: true }), 0.5, 0.45)]
    case 'checklist': return (bn ? ['✅ প্রথম কথা', '✅ দ্বিতীয় কথা', '✅ তৃতীয় কথা'] : ['✅ First point', '✅ Second point', '✅ Third point'])
      .map((s, i) => at(text(s, start + i * 0.6, 4 - i * 0.6, { size: 60 * u, bg: DARK, anim: 'slideIn' }), 0.5, 0.35 + i * 0.13))
  }
}

export function emojiClip(emoji: string, start: number, p: Project, x = 0.5, y = 0.5): Clip {
  const u = Math.min(canvasSize(p).width, canvasSize(p).height) / 1080
  return at(text(emoji, start, 3, { size: 200 * u, anim: 'bounce' }), x, y)
}

/** Adds the clips on overlay tracks (each layer above the one before) and returns their ids. */
export function addClips(p: Project, clips: Clip[]): string[] {
  let last = -1
  for (const c of clips) {
    // Later layers of the same graphic go on a track above the earlier ones so they draw on top.
    let ti = addOverlayClip(p, c)
    if (ti <= last) {
      p.tracks[ti].clips.pop()
      const free = p.tracks.findIndex((t, i) => i > last && t.kind === 'visual' && !t.isHidden && t.clips.every((x) => x.start + x.duration <= c.start || x.start >= c.start + c.duration))
      if (free >= 0) { p.tracks[free].clips.push(c); ti = free }
      else { p.tracks.splice(last + 1, 0, { id: uuid(), kind: 'visual', name: `Overlay ${p.tracks.filter((t) => t.kind === 'visual').length}`, clips: [c], isMuted: false, isHidden: false }); ti = last + 1 }
    }
    last = ti
  }
  return clips.map((c) => c.id)
}
