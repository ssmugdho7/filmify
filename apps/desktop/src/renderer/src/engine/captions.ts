// Captions: the 10 styles (shared/styles/caption-styles.json, same as the macOS app), grouping words into cues,
// SRT export, and drawing the cue on screen. Bangla and English.
import stylesJson from '@shared/styles/caption-styles.json'
import type { CaptionCue, CaptionStyleID, CaptionWord, RGBA } from './model'
import { cueEnd, cueStart, cueText, uuid } from './model'
import { ease } from './timing'
import { cssFont } from './fonts'
import { wrapLines } from './render'

export type WordMode = 'wholeLine' | 'highlightActive' | 'revealWords' | 'oneWord'

export interface CaptionStyle {
  id: CaptionStyleID
  titleKey: string
  font: string
  /** At 1080 px on the short side. */
  fontSize: number
  textColor: RGBA
  activeColor: RGBA
  strokeColor: RGBA | null
  strokeWidth: number
  boxColor: RGBA | null
  shadow: boolean
  uppercase: boolean
  mode: WordMode
  /** 0 = top, 1 = bottom. */
  verticalPosition: number
  maxWordsPerLine: number
}

export const CAPTION_STYLE_LIST = stylesJson as CaptionStyle[]
const byId = new Map(CAPTION_STYLE_LIST.map((s) => [s.id, s]))
export const captionStyle = (id: CaptionStyleID): CaptionStyle => byId.get(id) ?? CAPTION_STYLE_LIST[0]

/** Groups word timings into on-screen cues: at most `maxWords`, and a new cue after a pause longer than `maxGap`. */
export function chunkCues(words: CaptionWord[], maxWords: number, maxGap = 0.6): CaptionCue[] {
  const cues: CaptionCue[] = []
  let current: CaptionWord[] = []
  for (const w of words) {
    const last = current[current.length - 1]
    if (last && (current.length >= maxWords || w.start - last.end > maxGap)) { cues.push({ id: uuid(), words: current }); current = [] }
    current.push(w)
  }
  if (current.length) cues.push({ id: uuid(), words: current })
  return cues
}

export function toSRT(cues: CaptionCue[]): string {
  const ts = (t: number) => {
    const ms = Math.round(t * 1000)
    const p = (n: number, w = 2) => String(n).padStart(w, '0')
    return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`
  }
  return cues.map((c, i) => `${i + 1}\n${ts(cueStart(c))} --> ${ts(cueEnd(c))}\n${cueText(c)}\n`).join('\n')
}

/** The cue on screen at `time` (cues linger 0.15 s after their last word, like the macOS app). */
export const activeCue = (cues: CaptionCue[], time: number) =>
  cues.findLast((c) => time >= cueStart(c) && time < cueEnd(c)) ??
  cues.findLast((c) => time >= cueEnd(c) && time < cueEnd(c) + 0.15)

const css = (c: RGBA) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})`

/** The words to show at `time` for the style's mode, each with whether it is the highlighted one. */
export function captionWords(cue: CaptionCue, time: number, style: CaptionStyle): { text: string; active: boolean }[] {
  let activeIndex = 0
  cue.words.forEach((w, i) => { if (time >= w.start) activeIndex = i })
  const up = (s: string) => (style.uppercase ? s.toLocaleUpperCase() : s)
  switch (style.mode) {
    case 'wholeLine': return cue.words.map((w) => ({ text: up(w.text), active: false }))
    case 'highlightActive': return cue.words.map((w, i) => ({ text: up(w.text), active: i === activeIndex }))
    case 'revealWords': return cue.words.slice(0, activeIndex + 1).map((w) => ({ text: up(w.text), active: false }))
    case 'oneWord': return [{ text: up(cue.words[activeIndex]?.text ?? ''), active: true }]
  }
}

/**
 * Draws the caption for `time` onto a canvas of width W × height H, centered at the style's height.
 * `scale` is min(W, H) / 1080 so captions look the same size on every canvas.
 */
export function drawCaption(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, cue: CaptionCue, time: number, style: CaptionStyle, W: number, H: number, bounds?: (width: number, height: number) => void): void {
  const scale = Math.min(W, H) / 1080
  const size = style.fontSize * scale
  const words = captionWords(cue, time, style)
  if (!words.length) return
  ctx.save()
  ctx.font = cssFont(style.font, size)
  const space = ctx.measureText(' ').width
  const maxWidth = W * 0.86
  // Wrap by words, keeping each word's highlight.
  const lines: { text: string; active: boolean }[][] = []
  const text = words.map((w) => w.text).join(' ')
  const wrapped = wrapLines(text, maxWidth, (s) => ctx.measureText(s).width)
  let wi = 0
  for (const line of wrapped) {
    const n = line.split(' ').filter(Boolean).length
    lines.push(words.slice(wi, wi + n)); wi += n
  }
  const m = ctx.measureText('Hgবাংলা')
  const ascent = m.fontBoundingBoxAscent || size * 0.9, descent = m.fontBoundingBoxDescent || size * 0.3
  const lineH = ascent + descent
  const stroke = style.strokeColor && style.strokeWidth > 0 ? style.strokeWidth * scale : 0
  const pad = (style.boxColor ? 28 : 12) + stroke
  const widths = lines.map((l) => l.reduce((s, w, i) => s + ctx.measureText(w.text).width + (i ? space : 0), 0))
  const boxW = Math.max(...widths) + pad * 2, boxH = lineH * lines.length + pad * 2
  const cx = W / 2, cy = style.verticalPosition * H
  ctx.translate(cx, cy)
  if (style.id === 'bounce') {
    // The word pops in.
    const w = cue.words.filter((x) => time >= x.start).pop()
    const p = w ? Math.min(Math.max((time - w.start) / 0.18, 0), 1) : 1
    const s = 0.6 + 0.4 * ease('easeOut', p)
    ctx.scale(s, s)
  }
  bounds?.(boxW, boxH)
  if (style.boxColor) {
    ctx.fillStyle = css(style.boxColor)
    ctx.beginPath(); ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 16); ctx.fill()
  }
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'
  lines.forEach((line, li) => {
    let x = -widths[li] / 2
    const y = -boxH / 2 + pad + li * lineH + ascent
    for (const w of line) {
      const ww = ctx.measureText(w.text).width
      if (stroke) {
        ctx.save()
        if (style.shadow) { ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = size * 0.12; ctx.shadowOffsetY = size * 0.05 }
        ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = stroke * 2; ctx.strokeStyle = css(style.strokeColor!)
        ctx.strokeText(w.text, x, y)
        ctx.restore()
      }
      ctx.save()
      if (style.shadow && !stroke) { ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = size * 0.12; ctx.shadowOffsetY = size * 0.05 }
      ctx.fillStyle = css(w.active ? style.activeColor : style.textColor)
      ctx.fillText(w.text, x, y)
      ctx.restore()
      x += ww + space
    }
  })
  ctx.restore()
}

// MARK: - Editing (same rules as the macOS app's CaptionEditing.swift)

export const MIN_CUE = 0.2
const sortCues = (cues: CaptionCue[]) => cues.sort((a, b) => cueStart(a) - cueStart(b))

/** Word timings spread over a span in proportion to word length. */
export function spreadWords(words: string[], start: number, end: number): CaptionWord[] {
  const weights = words.map((w) => Math.max([...w].length, 1)), total = weights.reduce((a, b) => a + b, 0)
  let t = start
  return words.map((text, i) => { const len = ((end - start) * weights[i]) / total; const w = { text, start: t, end: t + len }; t += len; return w })
}

export const captionEdits = {
  setText(cues: CaptionCue[], id: string, text: string): CaptionCue[] {
    const words = text.split(/\s+/).filter(Boolean)
    return cues.flatMap((c) => {
      if (c.id !== id) return [c]
      if (!words.length) return []
      const timedWords = words.length === c.words.length
        ? c.words.map((word, i) => ({ ...word, text: words[i] }))
        : spreadWords(words, cueStart(c), Math.max(cueEnd(c), cueStart(c) + MIN_CUE))
      return [{ ...c, words: timedWords }]
    })
  },
  shift(cues: CaptionCue[], id: string, delta: number): CaptionCue[] {
    return sortCues(cues.map((c) => {
      if (c.id !== id) return c
      const d = Math.max(delta, -cueStart(c))
      return { ...c, words: c.words.map((w) => ({ ...w, start: w.start + d, end: w.end + d })) }
    }))
  },
  trim(cues: CaptionCue[], id: string, ds: number, de: number): CaptionCue[] {
    return sortCues(cues.map((c) => {
      if (c.id !== id) return c
      const s0 = cueStart(c), e0 = cueEnd(c), s1 = Math.max(0, s0 + ds), e1 = Math.max(s1 + MIN_CUE, e0 + de)
      const k = (e1 - s1) / Math.max(e0 - s0, 0.001)
      return { ...c, words: c.words.map((w) => ({ ...w, start: s1 + (w.start - s0) * k, end: s1 + (w.end - s0) * k })) }
    }))
  },
  mergeWithNext(cues: CaptionCue[], id: string): CaptionCue[] {
    const out = sortCues([...cues])
    const i = out.findIndex((c) => c.id === id)
    if (i < 0 || i + 1 >= out.length) return out
    out[i] = { ...out[i], words: [...out[i].words, ...out[i + 1].words] }
    out.splice(i + 1, 1)
    return out
  },
  split(cues: CaptionCue[], id: string, beforeWord?: number): CaptionCue[] {
    const i = cues.findIndex((c) => c.id === id)
    if (i < 0 || cues[i].words.length < 2) return cues
    const words = cues[i].words
    const k = Math.min(Math.max(beforeWord ?? Math.floor(words.length / 2), 1), words.length - 1)
    const out = [...cues]
    out.splice(i, 1, { ...cues[i], words: words.slice(0, k) }, { id: uuid(), words: words.slice(k) })
    return out
  },
  remove: (cues: CaptionCue[], id: string) => cues.filter((c) => c.id !== id),
  /** A new cue at `time`, in the first gap at or after it. */
  add(cues: CaptionCue[], time: number, text: string, length = 2): CaptionCue[] {
    const out = sortCues([...cues])
    let start = Math.max(time, 0)
    for (const c of out) if (cueEnd(c) > start && cueStart(c) < start + length) start = Math.max(start, cueEnd(c))
    out.push({ id: uuid(), words: spreadWords(text.split(' ').filter(Boolean), start, start + length) })
    return sortCues(out)
  }
}
