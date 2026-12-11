import { addOverlayClip } from './edit'
import type { HookLang } from './hooks'
import {
  BLACK, WHITE, canvasSize, gradientContent, newClip, newProject, newTextLayer,
  rgba, shapeContent, textContent, type AspectPreset, type Clip, type Project, type RGBA, type TextAnimation
} from './model'
import { REELS_TEMPLATES } from './templates'

type Copy = Record<HookLang, string>
type Palette = readonly [string, string, string]
type Group = 'explainer' | 'story' | 'business' | 'series'
type Layout = 'poster' | 'footage' | 'quote' | 'chapter' | 'cut'
const l = (en: string, bn: string): Copy => ({ en, bn })
const forest = ['#102624', '#16483e', '#a5f2bf'] as const
const violet = ['#1d192d', '#3e2561', '#e2b9ff'] as const
const rust = ['#301d1a', '#67402c', '#ffb573'] as const
const blue = ['#111b30', '#253657', '#92dfff'] as const
const red = ['#251922', '#592b49', '#ffb0c8'] as const
const gold = ['#1f2721', '#384c3b', '#ffe390'] as const
const ink = rgba(0.025, 0.04, 0.07, 0.92)

export interface Scene {
  label: Copy
  headline: Copy
  seconds: number
  layout: Layout
  detail?: Copy
}

interface ProjectSpec {
  id: string
  title: Copy
  description: Copy
  group: Group
  aspect: AspectPreset
  palette: Palette
  scenes: readonly Scene[]
}

const scene = (label: Copy, headline: Copy, seconds: number, layout: Layout, detail?: Copy): Scene => ({ label, headline, seconds, layout, detail })
const specs: readonly ProjectSpec[] = [
  {
    id: 'result-first', title: l('Result-first tutorial', 'ফলাফল আগে টিউটোরিয়াল'),
    description: l('Show the finished result, then walk through the steps and a final check.', 'শেষ ফলাফল, ধাপ এবং শেষ যাচাই দেখান।'),
    group: 'explainer', aspect: 'portrait9x16', palette: forest, scenes: [
      scene(l('Result', 'ফলাফল'), l('The finished pour', 'পোরের ফলাফল'), 2.5, 'footage', l('Pour-over coffee', 'পোর-ওভার কফি')),
      scene(l('First step', 'প্রথম ধাপ'), l('Rinse the filter', 'ফিল্টার ধুয়ে নিন'), 4, 'cut'),
      scene(l('Second step', 'দ্বিতীয় ধাপ'), l('Pour in slow circles', 'ধীরে গোল করে ঢালুন'), 4, 'footage'),
      scene(l('Check', 'যাচাই'), l('Taste it as it cools', 'ঠান্ডা হলে স্বাদ দেখুন'), 3.5, 'chapter')
    ]
  },
  {
    id: 'matched-comparison', title: l('Matched before and after', 'একই ফ্রেমে আগে ও পরে'),
    description: l('A three-shot comparison with room for the result and the change that caused it.', 'ফলাফল ও বদলের কারণ দেখানোর জন্য তিন শটের তুলনা।'),
    group: 'business', aspect: 'portrait9x16', palette: blue, scenes: [
      scene(l('Before', 'আগে'), l('The desk this morning', 'আজ সকালের ডেস্ক'), 3.5, 'footage'),
      scene(l('After', 'পরে'), l('The same desk, cleared', 'একই ডেস্ক, গুছিয়ে'), 3.5, 'footage'),
      scene(l('What changed', 'কী বদলেছে'), l('One tray for daily tools', 'প্রতিদিনের টুলের জন্য এক ট্রে'), 4, 'chapter')
    ]
  },
  {
    id: 'turning-point', title: l('Story turning point', 'গল্পের মোড়'),
    description: l('Open on a decision, return to the setup, then show where it led.', 'সিদ্ধান্ত দিয়ে খুলুন, পটভূমিতে ফিরুন, তারপর ফলাফল দেখান।'),
    group: 'story', aspect: 'landscape16x9', palette: rust, scenes: [
      scene(l('Cold open', 'কোল্ড ওপেন'), l('The lights were already off', 'ততক্ষণে আলো নিভে গেছে'), 3.5, 'quote'),
      scene(l('Earlier', 'এর আগে'), l('The last bus', 'শেষ বাস'), 6, 'footage'),
      scene(l('The choice', 'সিদ্ধান্ত'), l('She went back for the letter', 'চিঠিটা নিতে সে ফিরে গেল'), 6, 'cut'),
      scene(l('Payoff', 'ফলাফল'), l('The letter made it home', 'চিঠিটা বাড়ি পৌঁছাল'), 4.5, 'poster')
    ]
  },
  {
    id: 'interview-excerpt', title: l('Interview excerpt', 'ইন্টারভিউ ক্লিপ'),
    description: l('Lead with a quote and give the speaker a name card on the next shot.', 'উক্তি দিয়ে শুরু করুন, পরের শটে বক্তার নাম দিন।'),
    group: 'story', aspect: 'landscape16x9', palette: red, scenes: [
      scene(l('Pull quote', 'মূল উক্তি'), l('The work began at the table', 'কাজের শুরু সেই টেবিলে'), 4, 'quote'),
      scene(l('Speaker', 'বক্তা'), l('Nadia Rahman', 'নাদিয়া রহমান'), 6, 'footage', l('Ceramic artist', 'সিরামিক শিল্পী')),
      scene(l('Context', 'পটভূমি'), l('Inside the workshop', 'ওয়ার্কশপের ভেতরে'), 6, 'cut')
    ]
  },
  {
    id: 'product-in-use', title: l('Product in use', 'ব্যবহারে পণ্য'),
    description: l('Open with the product working, show a detail, and close with a clear next action.', 'পণ্য ব্যবহার দিয়ে খুলুন, ডিটেইল দেখান ও পরের কাজটি বলুন।'),
    group: 'business', aspect: 'portrait9x16', palette: violet, scenes: [
      scene(l('In use', 'ব্যবহারে'), l('Pack the commuter bag', 'যাতায়াতের ব্যাগ গুছিয়ে নিন'), 3, 'footage'),
      scene(l('Detail', 'ডিটেইল'), l('A pocket for keys', 'চাবির জন্য একটি পকেট'), 5, 'cut'),
      scene(l('Next step', 'পরের ধাপ'), l('See what fits', 'কী কী ধরে, দেখে নিন'), 3.5, 'poster')
    ]
  },
  {
    id: 'numbered-breakdown', title: l('Numbered breakdown', 'নম্বর ধরে ব্যাখ্যা'),
    description: l('A strong opening and three clear sections with space for a shot under each one.', 'একটি স্পষ্ট শুরু ও তিনটি ভাগ, প্রতিটিতে শটের জায়গা।'),
    group: 'explainer', aspect: 'portrait9x16', palette: blue, scenes: [
      scene(l('Opening', 'শুরু'), l('Three checks before you film', 'শুটের আগে তিনটি যাচাই'), 3, 'poster'),
      scene(l('01', '০১'), l('Light on your face', 'মুখে আলো আছে তো'), 4, 'footage'),
      scene(l('02', '০২'), l('Listen to a test clip', 'একটি টেস্ট ক্লিপ শুনুন'), 4, 'footage'),
      scene(l('03', '০৩'), l('Leave room for captions', 'ক্যাপশনের জন্য জায়গা রাখুন'), 4, 'footage')
    ]
  },
  {
    id: 'reflection', title: l('Quiet reflection', 'শান্ত ভাবনা'),
    description: l('A calm opening, a practical example, and a takeaway. Suits Islamic reflections and personal stories.', 'শান্ত শুরু, বাস্তব উদাহরণ ও শেষের ভাবনা। ইসলামিক রিফ্লেকশন ও ব্যক্তিগত গল্পের জন্য।'),
    group: 'story', aspect: 'portrait9x16', palette: gold, scenes: [
      scene(l('Reflection', 'ভাবনা'), l('A small act of care', 'যত্নের ছোট একটি কাজ'), 4, 'chapter'),
      scene(l('Example', 'উদাহরণ'), l('Make time to check in', 'খোঁজ নেওয়ার সময় রাখুন'), 6, 'footage'),
      scene(l('Takeaway', 'শেষের কথা'), l('Who could you call today?', 'আজ কাকে ফোন করতে পারেন?'), 5, 'quote')
    ]
  },
  {
    id: 'episode-kit', title: l('Series episode', 'সিরিজ এপিসোড'),
    description: l('Repeat the opening, chapter and end-card styling across episodes.', 'প্রতি এপিসোডে একই ওপেনিং, চ্যাপ্টার ও এন্ড কার্ড ব্যবহার করুন।'),
    group: 'series', aspect: 'landscape16x9', palette: violet, scenes: [
      scene(l('Opening', 'ওপেনিং'), l('The Workshop Journal', 'ওয়ার্কশপ জার্নাল'), 3.5, 'poster', l('The first clay bowl', 'প্রথম মাটির বাটি')),
      scene(l('Chapter', 'চ্যাপ্টার'), l('Shape with steady hands', 'স্থির হাতে আকার দিন'), 6, 'chapter'),
      scene(l('Closing', 'শেষ'), l('Next in the workshop', 'ওয়ার্কশপে পরের পর্ব'), 4, 'poster', l('Drying and the first firing', 'শুকানো ও প্রথমবার পোড়ানো'))
    ]
  }
]

const hex = (s: string, a = 1): RGBA => {
  const n = Number.parseInt(s.slice(1), 16)
  return rgba((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a)
}

function rect(p: Project, start: number, duration: number, x: number, y: number, w: number, h: number, fill?: RGBA, stroke?: RGBA): Clip {
  const size = canvasSize(p)
  return newClip(shapeContent({
    kind: 'roundedRect', size: { width: size.width * w, height: size.height * h }, fill, stroke, strokeWidth: stroke ? Math.max(3, size.height * .004) : 0
  }), start, duration, { baseTransform: { x, y, scale: 1, rotation: 0, opacity: 1 } })
}

function type(p: Project, words: string, start: number, duration: number, y: number, fraction: number, color: RGBA, motion: TextAnimation = 'fadeUp', box?: RGBA): Clip {
  const { width, height } = canvasSize(p)
  const size = Math.min(width, height)
  return newClip(textContent(newTextLayer(words, {
    fontName: 'Hind Siliguri Bold', fontSize: Math.max(8, size * fraction), wrap: 0.71, color, background: box, animation: motion
  })), start, duration, { baseTransform: { x: 0.5, y, scale: 1, rotation: 0, opacity: 1 } })
}

function graphics(p: Project, start: number, shot: Scene, palette: Palette, lang: HookLang, overFootage = false): Clip[] {
  const { label, headline, detail, seconds, layout } = shot
  const accent = hex(palette[2])
  const wash = hex(palette[2], 0.36)
  const heading = (at: number, size: number, box?: RGBA) => type(p, headline[lang], start, seconds, at, size, WHITE, start === 0 && !overFootage ? 'none' : 'fadeUp', box)
  const sub = (at: number) => detail ? [type(p, detail[lang], start + 0.22, seconds - 0.22, at, 0.036, WHITE, 'fadeUp')] : []
  switch (layout) {
    case 'footage': return [
      rect(p, start, seconds, 0.5, 0.09, 0.78, .009, accent),
      rect(p, start, seconds, 0.5, 0.729, 0.86, detail ? .19 : .145, ink),
      type(p, label[lang], start, seconds, detail ? .665 : .684, .034, accent, 'none'),
      heading(detail ? .732 : .754, .059), ...sub(.794)
    ]
    case 'chapter': return [
      rect(p, start, seconds, .5, .48, .84, .54, ink, wash),
      type(p, label[lang], start, seconds, .333, .043, accent, 'none'),
      heading(.49, .078), rect(p, start, seconds, .5, .673, .17, .008, accent), ...sub(.603)
    ]
    case 'quote': return [
      rect(p, start, seconds, .5, .49, .83, .59, ink, wash),
      type(p, '“', start, seconds, .323, .13, accent, 'none'),
      heading(.51, .071), type(p, label[lang], start + .23, seconds - .23, .682, .036, accent, 'fadeUp'), ...sub(.61)
    ]
    case 'cut': return [
      rect(p, start, seconds, .5, .17, .83, .215, ink),
      rect(p, start, seconds, .5, .274, .83, .009, accent),
      type(p, label[lang], start, seconds, .112, .032, accent, 'none'),
      heading(.192, .063), ...sub(.29)
    ]
    case 'poster': return [
      rect(p, start, seconds, .5, .5, .865, .69, undefined, wash),
      rect(p, start, seconds, .5, .5, .78, .55, overFootage ? ink : hex(palette[0], .8)),
      type(p, label[lang], start, seconds, .342, .036, accent, 'slideIn'),
      heading(.494, .074), rect(p, start, seconds, .5, .62, .22, .008, accent), ...sub(.714)
    ]
  }
}

export interface ProjectTemplate {
  id: string
  title: Copy
  description: Copy
  aspect: AspectPreset
  group: Group
  palette: Palette
  make: (lang: HookLang) => Project
}

function makeProject(spec: ProjectSpec, lang: HookLang): Project {
  const p = newProject()
  p.name = spec.title[lang]
  p.aspect = spec.aspect
  p.background = { ...BLACK }
  let at = 0
  for (const shot of spec.scenes) {
    const fill = shot.layout === 'footage' ? [hex(spec.palette[1]), hex(spec.palette[0])] : [hex(spec.palette[0]), hex(spec.palette[1])]
    p.tracks[0].clips.push(newClip(gradientContent({ colors: fill, angle: shot.layout === 'cut' ? 115 : 37, drift: 3 }), at, shot.seconds,
      { templateSlot: shot.label[lang], volume: 0 }))
    graphics(p, at, shot, spec.palette, lang).forEach((clip) => addOverlayClip(p, clip))
    at += shot.seconds
  }
  return p
}

const classics: Array<{ title: Copy; description: Copy; group: Group; palette: Palette }> = [
  { title: l('Three tips', 'তিনটি টিপস'), description: l('One opening, three short tips and an end card.', 'একটি শুরু, তিনটি ছোট টিপস ও এন্ড কার্ড।'), group: 'explainer', palette: forest },
  { title: l('Before and after', 'আগে ও পরে'), description: l('Two clips with space for the change to speak for itself.', 'পরিবর্তন দেখানোর জন্য দুটি ক্লিপ।'), group: 'business', palette: red },
  { title: l('Animated quote', 'অ্যানিমেটেড উক্তি'), description: l('A typed-on quote with a simple full-frame background.', 'পুরো ফ্রেমের ব্যাকগ্রাউন্ডে টাইপ হয়ে আসা উক্তি।'), group: 'story', palette: violet },
  { title: l('Product card', 'পণ্যের কার্ড'), description: l('Product name, price and ordering details as editable titles.', 'এডিট করা যায় এমন পণ্যের নাম, দাম ও অর্ডারের লেখা।'), group: 'business', palette: gold }
]

export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
  ...specs.map((spec) => ({ ...spec, make: (lang: HookLang) => makeProject(spec, lang) })),
  ...REELS_TEMPLATES.map((entry, i) => ({
    ...classics[i], id: entry.id, aspect: 'portrait9x16' as const,
    make: (lang: HookLang) => {
      const p = entry.make(lang === 'bn')
      p.name = classics[i].title[lang]
      return p
    }
  }))
]

interface GraphicTemplate { id: string; title: Copy; description: Copy; palette: Palette; shot: Scene }
export const GRAPHIC_TEMPLATES: readonly GraphicTemplate[] = [
  { id: 'series-opening', title: l('Series opening', 'সিরিজ ওপেনিং'), description: l('A framed two-line title above your footage.', 'ফুটেজের ওপর ফ্রেমে দুই লাইনের টাইটেল।'), palette: violet,
    shot: scene(l('Episode opening', 'পর্বের শুরু'), l('The Workshop Journal', 'ওয়ার্কশপ জার্নাল'), 4, 'poster', l('Episode title', 'পর্বের টাইটেল')) },
  { id: 'speaker', title: l('Speaker card', 'বক্তার কার্ড'), description: l('Name and role in a readable lower third.', 'নিচের ব্যানারে নাম ও ভূমিকা।'), palette: blue,
    shot: scene(l('Guest', 'অতিথি'), l('Speaker name', 'বক্তার নাম'), 4, 'footage', l('Role or organization', 'ভূমিকা বা প্রতিষ্ঠান')) },
  { id: 'quote-card', title: l('Pull quote', 'মূল উক্তি'), description: l('A short quote and its attribution.', 'একটি ছোট উক্তি ও তার সূত্র।'), palette: rust,
    shot: scene(l('Source name', 'সূত্রের নাম'), l('The line worth keeping', 'মনে রাখার মতো লাইন'), 5, 'quote') },
  { id: 'chapter-card', title: l('Chapter divider', 'চ্যাপ্টার ডিভাইডার'), description: l('A reusable break between sections.', 'সেকশনের মাঝে ব্যবহারযোগ্য বিরতি।'), palette: forest,
    shot: scene(l('Chapter', 'চ্যাপ্টার'), l('The next step', 'পরের ধাপ'), 4, 'chapter') },
  { id: 'detail-card', title: l('Detail callout', 'ডিটেইল কলআউট'), description: l('A header that leaves the main shot clear.', 'হেডার উপরে রাখুন, মূল শট খোলা থাকবে।'), palette: red,
    shot: scene(l('Key detail', 'মূল ডিটেইল'), l('Look at this part', 'এই অংশটি দেখুন'), 4, 'cut') },
  { id: 'end-card', title: l('Closing card', 'ক্লোজিং কার্ড'), description: l('A last line and one next action.', 'শেষ কথা ও পরের একটি কাজ।'), palette: gold,
    shot: scene(l('Next up', 'এরপর'), l('What to watch next', 'এরপর কী দেখবেন'), 4.5, 'poster', l('Series or channel name', 'সিরিজ বা চ্যানেলের নাম')) }
]

export function graphicClips(template: GraphicTemplate, p: Project, at: number, lang: HookLang): Clip[] {
  // Reserve a group of z levels so the overlay sits on top of existing footage and remains individually editable.
  const top = p.tracks.filter((track) => track.kind === 'visual').flatMap((track) => track.clips)
    .reduce((z, clip) => Math.max(z, clip.z ?? 0), 0)
  return graphics(p, at, template.shot, template.palette, lang, true).map((clip, i) => ({ ...clip, z: top + i + 1 }))
}
