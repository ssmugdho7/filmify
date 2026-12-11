import type { ExplainerArt } from './explainerArt'

interface Theme {
  art: ExplainerArt
  words: RegExp
}

const themes: Theme[] = [
  { art: 'bamboo', words: /\bbamboo\b|বাঁশ/iu },
  { art: 'canopy', words: /\b(?:trees?|leaves|seedlings?|plants?|forest|photosynthesis|orchard)\b|গাছ|পাতা|চারা|সালোকসংশ্লেষ|বনভূমি/iu },
  { art: 'water', words: /\b(?:water cycle|clouds?|rain(?:fall)?|evaporation|precipitation|rivers?|floods?|snow)\b|বৃষ্টি|মেঘ|জলচক্র|পানির চক্র|নদী|বন্যা|তুষার/iu },
  { art: 'space', words: /\b(?:planets?|solar system|orbit(?:s|al)?|gravity|asteroids?|galax(?:y|ies)|telescope|moon)\b|গ্রহ|উপগ্রহ|কক্ষপথ|মাধ্যাকর্ষণ|মহাকাশ|চাঁদ|সূর্যগ্রহণ/iu },
  { art: 'technology', words: /\b(?:software|apps?|computers?|internet|files?|programming|database|algorithms?|website|servers?|networks?|video edit(?:ing|or)?|timeline|playhead)\b|সফটওয়্যার|অ্যাপ|কম্পিউটার|ইন্টারনেট|ফাইল|প্রোগ্রামিং|ডেটাবেস|অ্যালগরিদম|ওয়েবসাইট|সার্ভার|টাইমলাইন|প্লেহেড/iu },
  { art: 'business', words: /\b(?:budgets?|money|income|costs?|expenses?|sales|profits?|savings?|invest(?:ing|ment)?|prices?|customers?|business|cash flow)\b|বাজেট|টাকা|খরচ|আয়|ব্যয়|বিক্রি|লাভ|সঞ্চয়|বিনিয়োগ|দাম|গ্রাহক|ব্যবসা/iu },
  { art: 'learning', words: /\b(?:classroom|students?|teachers?|schools?|study|studying|exam|lessons?|reading|books?)\b|ক্লাসরুম|শ্রেণিকক্ষ|স্কুল|ছাত্র|শিক্ষার্থী|শিক্ষক|পড়াশোনা|পরীক্ষা|পাঠ্যবই/iu },
  { art: 'wellbeing', words: /\b(?:health|sleep|exercise|heart rate|fitness|lungs?|breath(?:e|ing)?|nutrition|wellbeing|habits?)\b|স্বাস্থ্য|ঘুম|ব্যায়াম|হৃদস্পন্দন|ফুসফুস|শ্বাস|পুষ্টি|অভ্যাস/iu },
  { art: 'food', words: /\b(?:recipe|ingredients?|cook(?:ing)?|oven|kitchen|rice|dough|bread|coffee|vegetables?)\b|রেসিপি|উপকরণ|রান্না|ওভেন|রান্নাঘর|ভাত|রুটি|কফি|সবজি/iu },
  { art: 'energy', words: /\b(?:electric(?:ity|al)?|energy|batter(?:y|ies)|voltage|solar panels?|circuits?|generators?|wind turbine|power grid)\b|বিদ্যুৎ|শক্তি|ব্যাটারি|ভোল্টেজ|সোলার|সৌর প্যানেল|সার্কিট|জেনারেটর|টারবাইন/iu },
  { art: 'travel', words: /\b(?:travel|destinations?|routes?|navigation|maps?|trains?|airports?|commut(?:e|ing))\b|ভ্রমণ|গন্তব্য|রুট|নেভিগেশন|মানচিত্র|ট্রেন|বিমানবন্দর/iu },
  { art: 'people', words: /\b(?:communities|community|teamwork|team|friends?|famil(?:y|ies)|conversations?|relationships?|neighbors?)\b|কমিউনিটি|সমাজ|দলগত|পরিবার|বন্ধু|কথোপকথন|প্রতিবেশী/iu }
]

const plant = themes[1].words
const comparison = /\b(?:versus|vs\.?|compared to|compare|comparison|difference between|before and after)\b|তুলনা|পার্থক্য|আগে ও পরে|পাশাপাশি/iu
const metric = /[\d০-৯]\s*[%％]|\b(?:statistics|survey results|percentage|rates?|data shows|per cent)\b|শতাংশ|জরিপ|পরিসংখ্যান/iu
const sequence = /\b(?:first step|second step|then|after that|finally|step by step|sequence|workflow)\b|প্রথম ধাপ|দ্বিতীয় ধাপ|এরপর|তারপর|শেষ ধাপ|ধাপে ধাপে/iu

export function chooseExplainerArt(line: string, headline: string, nearby: readonly string[]): ExplainerArt {
  const context = [headline, ...nearby].join(' ')
  if (/\b(?:xylem|tree trunk|plant stem)\b|জাইলেম|গাছের কাণ্ড/iu.test(line) ||
    (/\btrunk\b|কাণ্ড/iu.test(line) && plant.test(context + ' ' + line))) return 'trunk'
  if (/\b(?:root hairs?|root system|roots take in|roots absorb)\b|শিকড়|শেকড়/iu.test(line) ||
    (/\b(?:roots?|soil)\b|মাটির ভেতর/iu.test(line) && plant.test(context + ' ' + line))) return 'roots'
  if (plant.test(line) && /\b(?:evaporat\w+|transpir\w+)\b|বাষ্প/iu.test(line)) return 'canopy'
  if (comparison.test(line)) return 'compare'
  if (metric.test(line)) return 'data'
  const direct = themes.find(({ words }) => words.test(line))
  if (direct) return direct.art
  if (sequence.test(line)) return 'process'
  // A title or the adjacent shot can resolve a reference such as “it” or “এটি”.
  if (/^(?:it|this|these|they|its|that)\b|^(?:এটি|এটা|এগুলো|এদের|তার|সেটি)/iu.test(line)) {
    const inherited = nearby.map((text) => themes.find(({ words }) => words.test(text))).find(Boolean)
      ?? themes.find(({ words }) => words.test(headline))
    if (inherited) return inherited.art
  }
  return 'topic'
}

const headingLead = /^(?:(?:first|then|next|finally|in short|for example|now)\b|(?:প্রথমে|তারপর|এরপর|শেষে|যেমন|এখন)(?=\s|[,।]))[\s,，:]+/iu
const grapheme = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

export function explainerFocus(text: string) {
  const words = text.trim().replace(headingLead, '').split(/\s+/).filter(Boolean)
  const phrase = words.slice(0, 7).join(' ').replace(/[,;:।.!?]+$/u, '')
  const chars = Array.from(grapheme.segment(phrase), (part) => part.segment)
  return chars.slice(0, 57).join('') + (words.length > 7 || chars.length > 57 ? '…' : '')
}

export function explainerNumber(text: string) {
  return text.match(/[\d০-৯]+(?:[.,][\d০-৯]+)?\s*[%％]/u)?.[0].replace(/\s/g, '') ?? ''
}
