import type { SpeechLanguage } from '../../../speechModels'

export const DELIVERY_STYLES = ['natural', 'story', 'energetic'] as const
export type DeliveryStyle = (typeof DELIVERY_STYLES)[number]
export type Speaker = 'female' | 'male'

const DELIVERY = {
  natural: { rate: 1, pause: 1, pitch: 1 },
  story: { rate: 0.93, pause: 1.17, pitch: 0.987 },
  energetic: { rate: 1.07, pause: 0.8, pitch: 1.028 }
} satisfies Record<DeliveryStyle, { rate: number; pause: number; pitch: number }>

export interface SpeechBeat { text: string; spoken: string; pause: number; rate: number; pitch: number; tail: number }
export interface SpokenPhrase { text: string; start: number; end: number }
export interface NarrationTake { path: string; duration: number; phrases: SpokenPhrase[] }

const punctuation = /[,.!?।…;:—\n]/u
const words = /[\p{L}\p{N}]/u
const digits: Record<SpeechLanguage, string[]> = {
  bn: ['শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়'],
  en: ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
}
const bnLetters = 'এ বি সি ডি ই এফ জি এইচ আই জে কে এল এম এন ও পি কিউ আর এস টি ইউ ভি ডাব্লিউ এক্স ওয়াই জেড'.split(' ')
const bnTerms: Record<string, string> = {
  app: 'অ্যাপ', filmify: 'ফিল্মিফাই', video: 'ভিডিও', audio: 'অডিও', reel: 'রিল', reels: 'রিলস',
  facebook: 'ফেসবুক', youtube: 'ইউটিউব', website: 'ওয়েবসাইট', software: 'সফটওয়্যার',
  python: 'পাইথন', rust: 'রাস্ট', laravel: 'লারাভেল', hello: 'হ্যালো', okay: 'ওকে', internet: 'ইন্টারনেট',
  upload: 'আপলোড', download: 'ডাউনলোড', export: 'এক্সপোর্ট', editor: 'এডিটর', chatgpt: 'চ্যাট জিপিটি'
}

function wordsForNumber(raw: string, language: SpeechLanguage): string {
  const number = raw.replace(/[০-৯]/g, (char) => String(char.charCodeAt(0) - 2534)).replaceAll(',', '')
  const n = Number(number)
  if (/^\d+$/.test(number) && number === String(n) && n < 100) {
    if (language === 'bn') return bnNumberWords[n]
    if (n < 10) return digits.en[n]
    if (n < 20) return ['ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'][n - 10]
    const tens = ['', '', 'twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'][Math.floor(n / 10)]
    return n % 10 ? tens + ' ' + digits.en[n % 10] : tens
  }
  return Array.from(number, (ch) => ch === '.' ? language === 'bn' ? 'দশমিক' : 'point' : digits[language][Number(ch)] ?? '').join(' ')
}

const bnNumberWords = ('শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ ঊনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি ঊননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই').split(' ')

function readText(text: string, language: SpeechLanguage): string {
  const result = text.replace(/[০-৯\d]+(?:[,.][০-৯\d]+)*/g, (n) => wordsForNumber(n, language))
    .replace(/%/g, language === 'bn' ? ' শতাংশ' : ' percent')
    .replace(/&/g, language === 'bn' ? ' এবং ' : ' and ')
  if (language === 'en') return result.replace(/\b(?:AI|API|UI|UX|HTML|CSS|MP4)\b/g, (abbr) => Array.from(abbr).join(' ')).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/।/g, '.')
  return result.replace(/[a-z]+/gi, (word) => bnTerms[word.toLowerCase()] ??
    Array.from(word.toLowerCase(), (ch) => bnLetters[ch.charCodeAt(0) - 97]).join(' '))
}

export function planNarration(text: string, language: SpeechLanguage, delivery: DeliveryStyle): SpeechBeat[] {
  const style = DELIVERY[delivery]
  const out: SpeechBeat[] = []
  const source = text.normalize('NFC').replace(/\r\n?/g, '\n')
  const sections = new Intl.Segmenter(language, { granularity: 'sentence' }).segment(source)
  for (const { segment } of sections) {
    let current = ''
    const flush = () => {
      const line = current.trim()
      current = ''
      if (!words.test(line)) return
      const ending = line.match(/[,.!?।…;:—\n]+(?=[”’"')\]]*$)/u)?.[0] ?? ''
      const question = ending.includes('?'), exclaim = ending.includes('!')
      const pause = question ? .37 : exclaim ? .34 : /[…—]/.test(ending) ? .44 : /[.।\n]/.test(ending) ? .31 : /[;:]/.test(ending) ? .22 : ending.includes(',') ? .15 : .035
      out.push({ text: line, spoken: readText(line, language), pause: pause * style.pause,
        rate: style.rate * (question ? .96 : exclaim ? 1.04 : 1),
        pitch: style.pitch * (exclaim ? 1.021 : 1), tail: question ? .053 : exclaim ? .017 : -.016 })
    }
    for (let i = 0; i < segment.length; i++) {
      const char = segment[i]
      current += char
      const betweenDigits = /[\d০-৯]/.test(segment[i - 1] ?? '') && /[\d০-৯]/.test(segment[i + 1] ?? '')
      const runContinues = /[.!?।…]/.test(segment[i + 1] ?? '')
      const nextIsQuote = /[”’"')\]]/.test(segment[i + 1] ?? '')
      if (punctuation.test(char) && !betweenDigits && !runContinues && !nextIsQuote) flush()
      if (current.length > 185 && /\s/.test(char)) flush()
    }
    flush()
  }
  return out
}
