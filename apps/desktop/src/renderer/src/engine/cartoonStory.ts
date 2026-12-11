import { uuid } from './model'

export const CARTOON_STYLES = ['illustrated', 'flat', 'diorama'] as const
export const CARTOON_LOCATIONS = ['village', 'forest', 'riverside', 'classroom', 'home', 'town', 'night'] as const
export const CARTOON_ACTIONS = ['talk', 'walk', 'wave', 'surprised', 'listen'] as const
export const CARTOON_CAMERAS = ['wide', 'medium', 'close'] as const
export const CARTOON_PROPS = ['none', 'lantern', 'book', 'umbrella'] as const
export const CARTOON_HAIR = ['crop', 'curl', 'braids', 'swept', 'scarf'] as const
export const CARTOON_ASPECTS = ['portrait9x16', 'landscape16x9', 'square1x1'] as const
export const CARTOON_MAX_SCRIPT = 5200
export const CARTOON_MAX_SCENES = 18
export const CARTOON_MAX_CAST = 12
export const CARTOON_MAX_ONSCREEN = 3

export type CartoonStyle = (typeof CARTOON_STYLES)[number]
export type CartoonLocation = (typeof CARTOON_LOCATIONS)[number]
export type CartoonAction = (typeof CARTOON_ACTIONS)[number]
export type CartoonCamera = (typeof CARTOON_CAMERAS)[number]
export type CartoonAspect = (typeof CARTOON_ASPECTS)[number]
export type CartoonProp = (typeof CARTOON_PROPS)[number]

export interface CartoonActor {
  id: string
  name: string
  skin: string
  outfit: string
  hair: (typeof CARTOON_HAIR)[number]
  voice: string
  rate: number
}

export interface CartoonLine {
  text: string
  actor?: string
}

export interface CartoonScene {
  id: string
  location: CartoonLocation
  action: CartoonAction
  camera: CartoonCamera
  lines: CartoonLine[]
  cast: string[]
  include: boolean
  background?: string
  recording?: string
  prop?: CartoonProp
  minimumSeconds?: number
}

export interface CartoonBoard {
  cast: CartoonActor[]
  scenes: CartoonScene[]
}

const outfits = ['#ce642f', '#287d74', '#7555a0', '#ad3a65', '#37729c', '#a3842f']
const skinTones = ['#b87047', '#d89b67', '#8d523a', '#e7b689', '#a96150']

export const CAST_LOOKS = [
  { id: 'explorer', hair: 'curl', skin: '#b87047', outfit: '#287d74' },
  { id: 'reader', hair: 'braids', skin: '#d89b67', outfit: '#7555a0' },
  { id: 'guide', hair: 'scarf', skin: '#8d523a', outfit: '#bd5764' },
  { id: 'neighbor', hair: 'swept', skin: '#e7b689', outfit: '#37729c' },
  { id: 'artist', hair: 'crop', skin: '#a96150', outfit: '#ce642f' }
] as const satisfies readonly (Pick<CartoonActor, 'hair' | 'skin' | 'outfit'> & { id: string })[]

export function newCartoonActor(name: string, index: number): CartoonActor {
  return {
    id: uuid(), name, skin: skinTones[index % skinTones.length],
    outfit: outfits[index % outfits.length], hair: CARTOON_HAIR[index % CARTOON_HAIR.length],
    voice: index % 2 ? 'male' : 'female', rate: 1
  }
}

export const cartoonLanguage = (text: string): 'bn' | 'en' => /[ঀ-৿]/.test(text) ? 'bn' : 'en'
const normalize = (name: string) => name.normalize('NFKC').trim().toLowerCase()
const narrators = new Set(['narrator', 'narration', 'বর্ণনা', 'ন্যারেটর', 'বর্ণনাকারী', 'ভূমিকা'])
const articles = new Set(['he', 'she', 'they', 'we', 'i', 'the', 'a', 'an', 'সে', 'তিনি', 'আমি', 'তারা', 'সবাই'])
const labels = new Set(['scene', 'setting', 'title', 'time', 'দৃশ্য', 'জায়গা', 'শিরোনাম', 'সময়'])
const tagged = /^([\p{L}\p{M}][\p{L}\p{M}\p{N} .'’\-]{0,28})\s*[:：]\s*(.+)$/u
const speakerFirst = /^([\p{L}\p{M}][\p{L}\p{M} .'’\-]{0,28}?)\s+(?:said|asked|replied|whispered|shouted|বলল|বলে উঠল|জিজ্ঞেস করল|জবাব দিল|ফিসফিস করল)\s*[,،:]?\s*["“‘](.+?)["”’][.!?।]?$/iu
const speakerLast = /^["“‘](.+?)["”’]\s*[,،]?\s+([\p{L}\p{M}][\p{L}\p{M} .'’\-]{0,28}?)\s+(?:said|asked|replied|whispered|shouted|বলল|জবাব দিল)[.!?।]?$/iu
const cue = /^\s*(?:#{1,3}\s*)?(?:scene\s*\d*|দৃশ্য\s*[\d০-৯]*)\s*[:：-]\s*(.*)$/iu
const bracketCue = /^\[([^\]]{1,64})\]$/
const narrativeName = /(?:^|\s)([A-Z][a-z]{1,20})\s+(?:walked|ran|entered|smiled|looked|turned|reached|waved|laughed|found)\b|(?:^|\s)([\u0980-\u09ff]{2,18})\s+(?:বলল|হাঁটতে|হাঁটল|হাসল|চমকে|দৌড়ে|এগিয়ে গেল)/gu

function dialogue(line: string): { name: string; text: string } | undefined {
  const prefix = line.match(tagged) ?? line.match(speakerFirst)
  const suffix = !prefix ? line.match(speakerLast) : null
  if (!prefix && !suffix) return
  const [, name, speech] = prefix ?? [suffix![0], suffix![2], suffix![1]]
  const key = normalize(name)
  if (!name || articles.has(key) || labels.has(key)) return
  const text = speech.replace(/^["“]|["”]$/g, '').trim()
  return text ? { name: narrators.has(key) ? '' : name.trim(), text } : undefined
}

export function parseCartoonLines(text: string, actor: (name: string) => string | undefined): CartoonLine[] {
  return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const speech = dialogue(line)
    if (!speech) return { text: line }
    const id = speech.name ? actor(speech.name) : undefined
    return { text: id || !speech.name ? speech.text : line, actor: id }
  })
}

function locationFor(text: string, fallback: CartoonLocation): CartoonLocation {
  if (/classroom|school|teacher|স্কুল|শ্রেণিকক্ষ|ক্লাসরুম|শিক্ষক/iu.test(text)) return 'classroom'
  if (/river|pond|lake|boat|নদী|পুকুর|নৌকা/iu.test(text)) return 'riverside'
  if (/forest|woods|jungle|বন|জঙ্গল/iu.test(text)) return 'forest'
  if (/night|moon|stars|রাত|চাঁদ|তারাভরা/iu.test(text)) return 'night'
  if (/home|bedroom|kitchen|inside|ঘরের ভেতর|বাড়ির ভেতর|রান্নাঘর/iu.test(text)) return 'home'
  if (/town|market|city|shop|শহর|বাজার|দোকান/iu.test(text)) return 'town'
  if (/village|countryside|গ্রাম|উঠান|উঠোন/iu.test(text)) return 'village'
  return fallback
}

function actionFor(text: string, speaking: boolean): CartoonAction {
  if (/\bwalk(?:s|ed|ing)?\b|হাঁট|হেটে|হেঁটে/iu.test(text)) return 'walk'
  if (/\bwav(?:e|ed|ing)\b|হাত নাড়/iu.test(text)) return 'wave'
  if (/surpris|gasp|চমকে|অবাক/iu.test(text)) return 'surprised'
  return speaking ? 'talk' : 'listen'
}

function storyProp(text: string): CartoonProp | undefined {
  if (/lantern|লণ্ঠন|হারিকেন/iu.test(text)) return 'lantern'
  if (/umbrella|ছাতা/iu.test(text)) return 'umbrella'
  if (/\bbooks?\b|বই/iu.test(text)) return 'book'
}

export function cartoonHasName(text: string, name: string): boolean {
  const hay = normalize(text).split(/[^\p{L}\p{M}\p{N}\s]+/u).join(' ')
  const needle = normalize(name).split(/[^\p{L}\p{M}\p{N}\s]+/u).join(' ')
  return needle.length > 0 && ` ${hay.replace(/\s+/g, ' ')} `.includes(` ${needle} `)
}

export function planCartoon(script: string, known: CartoonActor[] = []): CartoonBoard {
  const blocks: { place: string; lines: string[] }[] = []
  let place = ''
  let lines: string[] = []
  const flush = () => {
    if (lines.length) blocks.push({ place, lines })
    lines = []
  }
  for (const raw of script.split(/\r?\n/)) {
    const line = raw.trim()
    const location = line.match(cue) ?? line.match(bracketCue)
    if (location) { flush(); place = location[1]; continue }
    if (line) lines.push(line)
    else flush()
  }
  flush()

  const cast = [...known]
  const byName = new Map(cast.map((actor) => [normalize(actor.name), actor.id]))
  for (const block of blocks) {
    for (const line of block.lines) {
      const spoken = dialogue(line)
      const names = spoken ? [spoken.name] : Array.from(line.matchAll(narrativeName), (m) => m[1] ?? m[2])
      for (const name of names) {
        const key = normalize(name)
        if (!key || articles.has(key) || byName.has(key) || cast.length >= CARTOON_MAX_CAST) continue
        const actor = newCartoonActor(name, cast.length)
        cast.push(actor)
        byName.set(key, actor.id)
      }
    }
  }
  let previous: CartoonLocation = 'village'
  return { cast, scenes: blocks.map((block) => {
    const body = block.lines.join('\n')
    const lines = parseCartoonLines(body, (name) => byName.get(normalize(name)))
    previous = locationFor(block.place || body, previous)
    const speakers = lines.flatMap(({ actor }) => actor ? [actor] : [])
    const mentioned = cast.filter(({ name }) => cartoonHasName(body, name)).map(({ id }) => id)
    const visible = [...new Set([...speakers, ...mentioned])].slice(0, CARTOON_MAX_ONSCREEN)
    return { id: uuid(), location: previous, action: actionFor(body, speakers.length > 0), camera: 'medium',
      lines, cast: visible, include: true, prop: storyProp(body) }
  }) }
}

export const cartoonLineLength = (text: string) => {
  const words = text.trim().split(/\s+/).length
  return Math.max(0.85, words / (cartoonLanguage(text) === 'bn' ? 2.55 : 2.85))
}

export const CARTOON_SAMPLE = {
  en: {
    title: 'The lantern at the river',
    script: '[Village]\nMira: The wind is picking up. Take the lantern with you.\nRafi: I will keep its light safe.\n\n[Riverside]\nMira and Rafi walked down to the river.\nRafi: There! The light is still on.\n\n[Night]\nMira: A little light can show the whole way home.'
  },
  bn: {
    title: 'নদীর ধারে ছোট্ট আলো',
    script: '[গ্রাম]\nমীরা: বাতাস বাড়ছে। লণ্ঠনটা সঙ্গে নাও।\nরাফি: আমি আলোটা নিভতে দেব না।\n\n[নদী]\nমীরা আর রাফি হেঁটে নদীর ধারে গেল।\nরাফি: দেখো! আলোটা এখনো জ্বলছে।\n\n[রাত]\nমীরা: ছোট্ট একটা আলোও বাড়ির পথ দেখাতে পারে।'
  }
}
