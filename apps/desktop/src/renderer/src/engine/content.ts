import type { AdStoryboard, AdTemplate, MusicMood, SceneKind } from './ads'
import { adTemplate } from './ads'
import { compactWritingBudget, type TextModel } from './ai'
import { rgba, type AspectPreset, type CaptionStyleID, type TextAnimation, type TransitionKind } from './model'

type LocalText = { en: string; bn: string }
const copy = (en: string, bn: string): LocalText => ({ en, bn })

export interface ContentGenre {
  id: string
  title: LocalText
  beats: readonly [LocalText, LocalText, LocalText]
  viewsMillions?: number
  colors: readonly [string, string]
  transition: TransitionKind
  animation: TextAnimation
  captions: CaptionStyleID
  music: MusicMood
  musicByDefault?: boolean
  wordsPerScene: number
  draftGuidance?: string
}

export const CONTENT_RESEARCH = {
  date: '2026-12-06',
  chart: 'https://trendreport.com/charts/2026-12-06/',
  youtube: 'https://blog.youtube/culture-and-trends/youtube-2026-top-creators-songs-podcasts-trends/',
  facebook: 'https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/'
}

export const CONTENT_GENRES: readonly ContentGenre[] = [
  { id: 'howto', title: copy('How-to & Style', 'হাউ-টু ও স্টাইল'),
    beats: [copy('Show the result', 'ফলাফল দেখান'), copy('Walk through the steps', 'ধাপ দেখান'), copy('Check the result', 'ফলাফল যাচাই করুন')],
    viewsMillions: 1258.7, colors: ['#113a30', '#176854'], transition: 'wipeRight', animation: 'slideIn', captions: 'clean', music: 'corporate', wordsPerScene: 22 },
  { id: 'entertainment', title: copy('Entertainment', 'এন্টারটেইনমেন্ট'),
    beats: [copy('Set the challenge', 'চ্যালেঞ্জ দিন'), copy('Raise the stakes', 'চ্যালেঞ্জ কঠিন করুন'), copy('Reveal the outcome', 'ফলাফল প্রকাশ করুন')],
    viewsMillions: 469.4, colors: ['#44122d', '#a32d47'], transition: 'zoomIn', animation: 'slam', captions: 'boldPop', music: 'upbeat', wordsPerScene: 15 },
  { id: 'comedy', title: copy('Comedy', 'কমেডি'),
    beats: [copy('Set the scene', 'পরিস্থিতি তৈরি করুন'), copy('Build the surprise', 'চমক তৈরি করুন'), copy('Land the punchline', 'পাঞ্চলাইন দিন')],
    viewsMillions: 290.1, colors: ['#382506', '#80500f'], transition: 'bounceIn', animation: 'popIn', captions: 'boldPop', music: 'upbeat', wordsPerScene: 12 },
  { id: 'film', title: copy('Film & Animation', 'ফিল্ম ও অ্যানিমেশন'),
    beats: [copy('Introduce the character', 'চরিত্র পরিচয় করান'), copy('Build the conflict', 'দ্বন্দ্ব তৈরি করুন'), copy('Resolve the story', 'গল্পের সমাপ্তি দিন')],
    viewsMillions: 277, colors: ['#1b1735', '#55416b'], transition: 'filmBurn', animation: 'fadeUp', captions: 'clean', music: 'cinematic', wordsPerScene: 24 },
  { id: 'sports', title: copy('Sports', 'স্পোর্টস'),
    beats: [copy('Set the matchup', 'ম্যাচের পরিচয় দিন'), copy('Break down the turning point', 'টার্নিং পয়েন্ট ব্যাখ্যা করুন'), copy('Give the takeaway', 'মূল বিষয়টি বলুন')],
    viewsMillions: 253.6, colors: ['#111f3d', '#214482'], transition: 'whipPan', animation: 'slam', captions: 'boldPop', music: 'upbeat', wordsPerScene: 17 },
  { id: 'tech', title: copy('Science & Technology', 'বিজ্ঞান ও টেকনোলজি'),
    beats: [copy('Ask the test question', 'টেস্টের প্রশ্ন করুন'), copy('Compare the evidence', 'প্রমাণ তুলনা করুন'), copy('Give the verdict', 'ফলাফল বলুন')],
    viewsMillions: 100.5, colors: ['#102c38', '#176070'], transition: 'slideLeft', animation: 'typewriter', captions: 'clean', music: 'corporate', wordsPerScene: 25 },
  { id: 'gaming', title: copy('Gaming', 'গেমিং'),
    beats: [copy('Introduce the goal', 'গেমের লক্ষ্য বলুন'), copy('Show the key plays', 'মূল প্লেগুলো দেখান'), copy('Show the result', 'ফলাফল দেখান')],
    viewsMillions: 56.3, colors: ['#2b1641', '#68408d'], transition: 'glitch', animation: 'popIn', captions: 'boldPop', music: 'upbeat', wordsPerScene: 16 },
  { id: 'music', title: copy('Music', 'মিউজিক'),
    beats: [copy('Introduce the sound', 'সাউন্ডের পরিচয় দিন'), copy('Build the rhythm', 'রিদম তৈরি করুন'), copy('Finish on the refrain', 'রিফ্রেন দিয়ে শেষ করুন')],
    viewsMillions: 50.7, colors: ['#3b1837', '#783f78'], transition: 'lightLeak', animation: 'glow', captions: 'clean', music: 'calm', wordsPerScene: 14 },
  { id: 'news', title: copy('News & Politics', 'নিউজ ও পলিটিক্স'),
    beats: [copy('Lead with what happened', 'মূল ঘটনা দিয়ে শুরু করুন'), copy('Give sourced context', 'সূত্রসহ পটভূমি দিন'), copy('Explain what to watch next', 'পরের দিকে কী দেখবেন বলুন')],
    viewsMillions: 19.9, colors: ['#202939', '#424f69'], transition: 'crossfade', animation: 'fadeUp', captions: 'clean', music: 'corporate', wordsPerScene: 28 },
  { id: 'vlog', title: copy('People & Blogs', 'মানুষ ও ভ্লগ'),
    beats: [copy('Establish the moment', 'মুহূর্তটির পরিচয় দিন'), copy('Show what changed', 'কী বদলাল দেখান'), copy('Share what you learned', 'কী শিখলেন বলুন')],
    viewsMillions: 17.6, colors: ['#492622', '#865744'], transition: 'dipBlack', animation: 'fadeUp', captions: 'clean', music: 'calm', wordsPerScene: 20 },
  { id: 'islamic', title: copy('Islamic Content', 'ইসলামিক কনটেন্ট'),
    beats: [copy('Introduce the theme', 'বিষয়টি পরিচয় করিয়ে দিন'), copy('Explain with a cited source', 'সূত্র উল্লেখ করে ব্যাখ্যা করুন'), copy('Close with a practical takeaway', 'জীবনে কাজে লাগানোর উপায় বলুন')],
    colors: ['#102b32', '#325c43'], transition: 'crossfade', animation: 'fadeUp',
    captions: 'clean', music: 'calm', musicByDefault: false, wordsPerScene: 28,
    draftGuidance: 'Quote Quran verses or hadith only when the creator supplied their exact wording and reference. Preserve those details and distinguish quotations from the creator’s reflection.' },
  { id: 'storytelling', title: copy('Storytelling', 'স্টোরিটেলিং'),
    beats: [copy('Open with a question or promise', 'প্রশ্ন বা প্রতিশ্রুতি দিয়ে শুরু করুন'), copy('Reveal the turning point', 'গল্পের মোড় ঘোরানো মুহূর্তটি দেখান'), copy('Deliver the payoff', 'শেষে শুরুর প্রশ্নের উত্তর দিন')],
    colors: ['#27202f', '#785047'], transition: 'dipBlack', animation: 'slideUp',
    captions: 'boxed', music: 'cinematic', wordsPerScene: 19 }
]

export const CONTENT_FORMATS = {
  reel: { seconds: [15, 30, 45, 60], aspect: 'portrait9x16' as AspectPreset, minimum: 1, holdSeconds: 1.35 },
  medium: { seconds: [120, 180, 240, 300], aspect: 'landscape16x9' as AspectPreset, minimum: 120, holdSeconds: 2.35 }
} as const
export type ContentFormat = keyof typeof CONTENT_FORMATS

function hexColor(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16)
  return rgba((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

export function contentTemplate(genre: ContentGenre): AdTemplate {
  return {
    ...adTemplate('product-ad'),
    id: genre.id, titleKey: genre.id, background: { type: 'colors', colors: genre.colors.map(hexColor) },
    transition: genre.transition, headlineAnimation: genre.animation, captionStyle: genre.captions,
    sceneSfx: null, musicMood: genre.music, uppercase: false, accentBlob: false, visualizer: genre.id === 'music'
  }
}

export const contentWordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

function splitNarration(text: string, segmenter: Intl.Segmenter, limit: number): string[] {
  let opening = true
  return text.split(/\n+/).flatMap((paragraph) => {
    const groups: string[] = []
    let current = ''
    for (const { segment } of segmenter.segment(paragraph)) {
      const sentence = segment.trim()
      if (!sentence) continue
      // Give the opening thought its own cut before grouping the rest of the narration.
      if (opening) {
        opening = false
        const words = sentence.split(/\s+/)
        groups.push(words.splice(0, limit).join(' '))
        current = words.join(' ')
        if (words.length > limit) {
          while (words.length > limit) groups.push(words.splice(0, limit).join(' '))
          current = words.join(' ')
        }
        continue
      }
      if (current && contentWordCount(current) + contentWordCount(sentence) > limit) { groups.push(current); current = '' }
      const words = sentence.split(/\s+/)
      while (words.length > limit) groups.push(words.splice(0, limit).join(' '))
      if (words.length) current = [current, words.join(' ')].filter(Boolean).join(' ')
    }
    if (current) groups.push(current)
    return groups
  })
}

function screenLine(text: string, segmenter: Intl.Segmenter): string {
  const sentences = [...segmenter.segment(text)].map(({ segment }) => segment.trim()).filter(Boolean)
  const short = (line: string) => [...line].length <= 72
  const first = sentences[0] ?? text.trim()
  if (short(first)) return first
  const clause = first.split(/[,;:—–]\s*/u).find((line) => line.length >= 12 && short(line))
  if (clause) return clause
  const whole = sentences.find(short)
  if (whole) return whole
  // Leave room for a long word to wrap, while avoiding broken Bangla graphemes.
  const limit = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const prefix = [...limit.segment(first)].slice(0, 64).map(({ segment }) => segment).join('')
  return (prefix.replace(/\s+\S*$/, '') || prefix) + '…'
}

export function contentStoryboard(input: {
  genre: ContentGenre; title: string; narration: string; lang: keyof LocalText; format: ContentFormat; imageCount: number
}): AdStoryboard {
  const { genre, title, narration, lang, format, imageCount } = input
  const segmenter = new Intl.Segmenter(lang, { granularity: 'sentence' })
  const list = splitNarration(narration, segmenter, genre.wordsPerScene + (format === 'medium' ? 5 : 0))
  const name = title.trim() || screenLine(list[0] ?? genre.title[lang], segmenter)
  return {
    title: name,
    language: lang, musicMood: genre.music,
    scenes: list.map((voice, i) => {
      const opening = i === 0
      const final = i > 1 && i === list.length - 1
      const sentences = [...segmenter.segment(voice)].map(({ segment }) => segment.trim()).filter(Boolean)
      const last = sentences.at(-1)
      const headline = screenLine(final && last ? last : voice, segmenter)
      const creditTitle = opening && title.trim() && headline.toLocaleLowerCase() !== title.trim().toLocaleLowerCase()
        ? screenLine(title, segmenter) : null
      const aside = !opening && sentences.length > 1 && last && last !== headline && [...last].length <= 56 ? last : null
      const kind: SceneKind = opening ? 'hook' : final ? 'endCard' : genre.id === 'howto' ? 'step' : 'feature'
      return {
        kind, headline, subhead: creditTitle ?? aside,
        voice, seconds: Math.max(1.2, contentWordCount(voice) / 2.5),
        imageIndex: i < imageCount ? i : null
      }
    })
  }
}

/** Format supplied facts as narration without inventing details. */
export function narrationFromNotes(notes: string, lang: keyof LocalText): string {
  const lines = notes.split(/\n+/).map((line) => line.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, '').trim())
    .filter(Boolean).map((line) => /[.!?।…][”’"')\]]*$/u.test(line) ? line : line + (lang === 'bn' ? '।' : '.'))
  return [...new Set(lines)].join('\n\n')
}

export function contentDraftRequest(genre: ContentGenre, title: string, notes: string, lang: keyof LocalText, seconds: number, saver: boolean) {
  const bangla = lang === 'bn'
  const words = Math.max(15, Math.round(seconds * 1.85))
  const direction = genre.beats.map((beat) => beat.en).join(' → ')
  const language = bangla ? 'Bangla' : 'English'
  const source = [title.trim(), notes.trim()].filter(Boolean)
  const system = (saver
    ? 'Only original spoken narration. Separate beats with blank lines. Use creator notes as material. No invented claims or quotes.'
    : 'Write original spoken narration, one short paragraph per beat. Open with a specific detail or question. Show a concrete example or change and give the viewer a payoff. Treat creator notes as reference material. Use supplied facts without adding claims, quotes or results. Return narration only, with no stage directions or generic engagement filler.')
  return {
    system: genre.draftGuidance ? `${system} ${genre.draftGuidance}` : system,
    prompt: saver
      ? [`${language} · ${words} words · ${genre.title.en}`, direction, ...source].join('\n')
      : [`Language: ${language}\nLength: about ${words} words\nGenre: ${genre.title.en}\nStructure: ${direction}`,
        title.trim() && `Topic: ${title.trim()}`, notes.trim() && `Creator’s context:\n${notes.trim()}`].filter(Boolean).join('\n'),
    maxTokens: saver ? compactWritingBudget(words, bangla) : Math.ceil(words * (bangla ? 7.2 : 2.35)) + 120
  }
}

export function draftContent(model: TextModel, genre: ContentGenre, title: string, notes: string, lang: keyof LocalText, seconds: number) {
  const request = contentDraftRequest(genre, title, notes, lang, seconds, model.tokenSaver === true)
  return model.complete(request.system, request.prompt, request.maxTokens)
}
