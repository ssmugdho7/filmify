// The start page's "What do you want to make today?": the choices, how each is done (3–5 steps and tips), which page
// opens set up for it, and how a typed wish ("ঈদের অফারের বিজ্ঞাপন", "add subtitles to my vlog") maps to a choice.
// Keyword rules first, in both languages; an AI text model, when one is set up, only breaks ties or unclear wishes.
import type { TextModel } from './ai'
import type { AspectPreset } from './model'

export type Page = 'home' | 'content' | 'ad' | 'editor' | 'record' | 'captions' | 'voice' | 'myVoices' | 'music' | 'brand' | 'settings' | 'learn'
export const PAGES: Page[] = ['home', 'content', 'ad', 'editor', 'record', 'captions', 'voice', 'myVoices', 'music', 'brand', 'settings', 'learn']

export type IntentID = 'ad' | 'reel' | 'youtube' | 'tutorial' | 'music' | 'captions' | 'edit' | 'voiceover'
type L = { en: string; bn: string }

export interface Intent {
  id: IntentID
  icon: string
  title: L
  blurb: L
  page: Page
  aspect: AspectPreset
  /** A first step the opened page starts on: 'import' opens the file picker, 'script' the Script to Video box. */
  start?: 'import' | 'script'
  steps: L[]
  tips: L[]
  keywords: string[]
}

export const INTENTS: Intent[] = [
  {
    id: 'ad', icon: 'megaphone', page: 'ad', aspect: 'portrait9x16',
    title: { en: 'Ad or promo', bn: 'বিজ্ঞাপন বা প্রোমো' },
    blurb: { en: 'Sell a product or an offer in 15–30 s', bn: '১৫–৩০ সেকেন্ডে পণ্য বা অফার বিক্রি করুন' },
    steps: [
      { en: 'Type the product name, price and a line about it, and add 1–5 photos', bn: 'পণ্যের নাম, দাম ও এক লাইন বর্ণনা লিখুন, ১–৫টি ছবি দিন' },
      { en: 'Pick a template made for your platform', bn: 'আপনার প্ল্যাটফর্মের জন্য একটি টেমপ্লেট বাছুন' },
      { en: 'Choose a hook and check each scene’s words', bn: 'একটি হুক বাছুন, প্রতিটি দৃশ্যের লেখা দেখে নিন' },
      { en: 'Pick a voice, music and caption style', bn: 'ভয়েস, মিউজিক ও ক্যাপশন স্টাইল বাছুন' },
      { en: 'Preview and export, or open it in the Editor to fine-tune', bn: 'প্রিভিউ দেখে এক্সপোর্ট করুন, বা এডিটরে খুলে ঠিকঠাক করুন' }
    ],
    tips: [
      { en: 'Photos on a plain background can have it removed in one click', bn: 'সাদামাটা ব্যাকগ্রাউন্ডের ছবির ব্যাকগ্রাউন্ড এক ক্লিকে সরানো যায়' },
      { en: 'Set your logo and colours once in Brand Kit; every ad uses them', bn: 'ব্র্যান্ড কিটে একবার লোগো ও রং দিন; সব বিজ্ঞাপনে সেগুলো আসবে' }
    ],
    keywords: ['ad', 'ads', 'advert', 'promo', 'promotion', 'promotional', 'marketing', 'product', 'sale', 'offer', 'discount', 'shop', 'store', 'business', 'brand', 'sell', 'launch',
      'বিজ্ঞাপন', 'অ্যাড', 'প্রোমো', 'প্রচার', 'মার্কেটিং', 'পণ্য', 'প্রোডাক্ট', 'অফার', 'ছাড়', 'সেল', 'দোকান', 'ব্যবসা', 'বিক্রি']
  },
  {
    id: 'reel', icon: 'phone', page: 'editor', aspect: 'portrait9x16', start: 'import',
    title: { en: 'Reel, Short or TikTok', bn: 'রিলস, শর্টস বা টিকটক' },
    blurb: { en: 'A vertical video from your clips', bn: 'আপনার ক্লিপ দিয়ে খাড়া ভিডিও' },
    steps: [
      { en: 'Add your clips; they line up end to end', bn: 'ক্লিপগুলো আনুন; পরপর সাজানো হবে' },
      { en: 'Press S to split, Delete to cut what you don’t need', bn: 'কাটতে S চাপুন, অপ্রয়োজনীয় অংশ Delete দিয়ে মুছুন' },
      { en: 'Get a hook for the first 3 seconds', bn: 'প্রথম ৩ সেকেন্ডের জন্য একটি হুক নিন' },
      { en: 'Add captions, music and a transition between all clips', bn: 'ক্যাপশন, মিউজিক ও সব ক্লিপের মাঝে ট্রানজিশন দিন' },
      { en: 'Export in 9:16', bn: '৯:১৬ সাইজে এক্সপোর্ট করুন' }
    ],
    tips: [
      { en: 'Keep it under 30 seconds and put the best moment first', bn: '৩০ সেকেন্ডের কম রাখুন, সেরা মুহূর্তটি শুরুতে দিন' },
      { en: 'Most people watch muted: captions keep them watching', bn: 'বেশিরভাগ মানুষ শব্দ ছাড়া দেখে: ক্যাপশন তাদের ধরে রাখে' }
    ],
    keywords: ['reel', 'reels', 'short', 'shorts', 'tiktok', 'vertical', 'story', 'stories', 'instagram', 'insta', 'viral', 'trend', 'রিল', 'রিলস', 'শর্টস', 'শর্ট', 'টিকটক', 'স্টোরি', 'ভাইরাল', 'ইনস্টাগ্রাম']
  },
  {
    id: 'youtube', icon: 'play', page: 'editor', aspect: 'landscape16x9', start: 'script',
    title: { en: 'YouTube video', bn: 'ইউটিউব ভিডিও' },
    blurb: { en: 'From a script, or from your footage', bn: 'স্ক্রিপ্ট থেকে, বা আপনার ফুটেজ থেকে' },
    steps: [
      { en: 'Write or paste a script (or ask the AI for one)', bn: 'স্ক্রিপ্ট লিখুন বা পেস্ট করুন (বা এআই দিয়ে লিখিয়ে নিন)' },
      { en: 'Script to Video makes scenes, voice-over and captions', bn: 'স্ক্রিপ্ট টু ভিডিও দৃশ্য, ভয়েস-ওভার ও ক্যাপশন বানায়' },
      { en: 'Swap in your own clips and add zooms where it matters', bn: 'নিজের ক্লিপ বসান, জরুরি জায়গায় জুম দিন' },
      { en: 'Export in 16:9 and save a thumbnail frame', bn: '১৬:৯ সাইজে এক্সপোর্ট করুন, থাম্বনেইলের জন্য একটি ফ্রেম রাখুন' }
    ],
    tips: [{ en: 'A clear promise in the first 10 seconds keeps viewers', bn: 'প্রথম ১০ সেকেন্ডে পরিষ্কার প্রতিশ্রুতি দর্শক ধরে রাখে' }],
    keywords: ['youtube', 'vlog', 'video essay', 'long', 'channel', 'explainer', 'documentary', 'script', 'ইউটিউব', 'ভ্লগ', 'চ্যানেল', 'স্ক্রিপ্ট', 'ব্যাখ্যা']
  },
  {
    id: 'tutorial', icon: 'screen', page: 'record', aspect: 'landscape16x9',
    title: { en: 'Tutorial (screen record)', bn: 'টিউটোরিয়াল (স্ক্রিন রেকর্ড)' },
    blurb: { en: 'Record your screen; clicks are marked for you', bn: 'স্ক্রিন রেকর্ড করুন; ক্লিকগুলো আপনাআপনি চিহ্নিত হয়' },
    steps: [
      { en: 'Pick the screen or window and turn the microphone on', bn: 'স্ক্রিন বা উইন্ডো বাছুন, মাইক্রোফোন চালু করুন' },
      { en: 'Record; stop with Ctrl/⌘ + Shift + 9', bn: 'রেকর্ড করুন; Ctrl/⌘ + Shift + 9 চেপে থামান' },
      { en: 'Clicks get a ripple and the view zooms in on them automatically', bn: 'ক্লিকে রিপল আসে, আর সেখানে আপনাআপনি জুম হয়' },
      { en: 'Cut mistakes, clean the voice, add captions, export', bn: 'ভুল কেটে দিন, ভয়েস পরিষ্কার করুন, ক্যাপশন দিন, এক্সপোর্ট করুন' }
    ],
    tips: [{ en: 'Close notifications and use a bigger font size before you record', bn: 'রেকর্ডের আগে নোটিফিকেশন বন্ধ করুন, লেখা বড় করুন' }],
    keywords: ['tutorial', 'screen', 'record', 'recording', 'how to', 'howto', 'course', 'lesson', 'teach', 'demo', 'walkthrough', 'software', 'class',
      'টিউটোরিয়াল', 'স্ক্রিন', 'রেকর্ড', 'কোর্স', 'ক্লাস', 'শেখা', 'শেখানো', 'ডেমো', 'কিভাবে', 'কীভাবে']
  },
  {
    id: 'music', icon: 'music', page: 'music', aspect: 'landscape16x9',
    title: { en: 'Music video', bn: 'মিউজিক ভিডিও' },
    blurb: { en: 'A song with a photo and a visualizer', bn: 'একটি ছবি আর ভিজুয়ালাইজার দিয়ে গান' },
    steps: [
      { en: 'Choose the song and a photo', bn: 'গান ও একটি ছবি বাছুন' },
      { en: 'Pick a visualizer style and the size', bn: 'ভিজুয়ালাইজারের ধরন ও সাইজ বাছুন' },
      { en: 'Add the title and lyrics as text if you like', bn: 'চাইলে শিরোনাম ও লিরিক্স লেখা হিসেবে দিন' },
      { en: 'Export', bn: 'এক্সপোর্ট করুন' }
    ],
    tips: [{ en: 'Use music you own or have the rights to', bn: 'নিজের বা অনুমতি থাকা মিউজিক ব্যবহার করুন' }],
    keywords: ['music', 'song', 'audio', 'visualizer', 'lyric', 'lyrics', 'podcast', 'gaan', 'গান', 'মিউজিক', 'সঙ্গীত', 'লিরিক্স', 'পডকাস্ট', 'অডিও']
  },
  {
    id: 'captions', icon: 'cc', page: 'captions', aspect: 'portrait9x16', start: 'import',
    title: { en: 'Captions for my video', bn: 'আমার ভিডিওতে ক্যাপশন' },
    blurb: { en: 'Automatic subtitles in Bangla or English', bn: 'বাংলা বা ইংরেজিতে অটো সাবটাইটেল' },
    steps: [
      { en: 'Add your video', bn: 'আপনার ভিডিও আনুন' },
      { en: 'Choose the language and a caption style', bn: 'ভাষা ও ক্যাপশন স্টাইল বাছুন' },
      { en: 'Check the words and fix any mistakes', bn: 'শব্দগুলো দেখে ভুল ঠিক করুন' },
      { en: 'Export, or save an .srt file', bn: 'এক্সপোর্ট করুন, বা .srt ফাইল রাখুন' }
    ],
    tips: [{ en: 'Clear speech with little music gives the best captions', bn: 'কম মিউজিক আর পরিষ্কার কথায় সবচেয়ে ভালো ক্যাপশন হয়' }],
    keywords: ['caption', 'captions', 'subtitle', 'subtitles', 'srt', 'transcribe', 'transcript', 'text on video', 'ক্যাপশন', 'সাবটাইটেল', 'লেখা', 'ট্রান্সক্রিপ্ট']
  },
  {
    id: 'edit', icon: 'scissors', page: 'editor', aspect: 'landscape16x9', start: 'import',
    title: { en: 'Edit a video', bn: 'ভিডিও এডিট' },
    blurb: { en: 'Cut, speed up, zoom, add text and music', bn: 'কাটা, স্পিড, জুম, লেখা ও মিউজিক' },
    steps: [
      { en: 'Add your video; the size follows it', bn: 'ভিডিও আনুন; সাইজ সেটার মতো হবে' },
      { en: 'Move the playhead, press S to split, Delete to remove', bn: 'প্লেহেড সরান, S দিয়ে কাটুন, Delete দিয়ে মুছুন' },
      { en: 'Select a clip: Speed, Zoom and Volume are in the bar below it', bn: 'একটি ক্লিপ বাছুন: নিচের বারে স্পিড, জুম ও ভলিউম' },
      { en: 'Add text, stickers, transitions and music from the top row', bn: 'উপরের সারি থেকে লেখা, স্টিকার, ট্রানজিশন ও মিউজিক দিন' },
      { en: 'Export', bn: 'এক্সপোর্ট করুন' }
    ],
    tips: [{ en: 'Press ? for every shortcut', bn: 'সব শর্টকাট দেখতে ? চাপুন' }],
    keywords: ['edit', 'editing', 'cut', 'trim', 'split', 'speed', 'zoom', 'merge', 'join', 'clip', 'footage', 'transition', 'এডিট', 'কাটা', 'কাট', 'ট্রিম', 'স্পিড', 'জুম', 'জোড়া', 'ক্লিপ', 'ট্রানজিশন']
  },
  {
    id: 'voiceover', icon: 'mic', page: 'voice', aspect: 'landscape16x9',
    title: { en: 'Voice-over', bn: 'ভয়েস-ওভার' },
    blurb: { en: 'Record or generate a voice, then clean it up', bn: 'ভয়েস রেকর্ড বা তৈরি করুন, তারপর পরিষ্কার করুন' },
    steps: [
      { en: 'Type the text for an AI voice, or record your own', bn: 'এআই ভয়েসের জন্য লেখা দিন, বা নিজে রেকর্ড করুন' },
      { en: 'Clean up noise and even out the loudness in one click', bn: 'এক ক্লিকে নয়েজ সরান ও আওয়াজ সমান করুন' },
      { en: 'Try an effect: deeper, higher, robot, echo, radio', bn: 'ইফেক্ট দিন: গভীর, চিকন, রোবট, ইকো, রেডিও' },
      { en: 'Music turns down by itself while the voice speaks', bn: 'কথা বলার সময় মিউজিক নিজে থেকেই কমে যায়' }
    ],
    tips: [
      { en: 'Record in a small room with soft things around; it sounds cleaner', bn: 'নরম জিনিসে ভরা ছোট ঘরে রেকর্ড করলে আওয়াজ পরিষ্কার হয়' },
      { en: 'Want the AI to speak in your own voice? Clone it once on the My Voices page', bn: 'এআই আপনার নিজের কণ্ঠে বলুক? “আমার ভয়েস” পাতায় একবার ক্লোন করে নিন' }
    ],
    keywords: ['clone', 'cloning', 'my voice', 'ক্লোন', 'voice', 'voiceover', 'voice-over', 'narration', 'narrate', 'tts', 'text to speech', 'speak', 'dub', 'dubbing', 'mic', 'ভয়েস', 'কণ্ঠ', 'কন্ঠ', 'বর্ণনা', 'ডাবিং', 'কথা', 'আওয়াজ']
  }
]

export const intent = (id: IntentID): Intent => INTENTS.find((i) => i.id === id)!

/** Scores every choice by the keywords in the wish (longer keywords count more). */
export function scoreIntents(text: string): { id: IntentID; score: number }[] {
  const s = ` ${text.toLowerCase().replace(/[.,!?।:;()"'“”]/g, ' ').replace(/\s+/g, ' ')} `
  return INTENTS.map((i) => {
    let score = 0
    for (const k of i.keywords) {
      // Latin keywords must match whole words ("ad" is not in "add"); Bangla ones may carry suffixes (রিলসের).
      const latin = /^[a-z0-9 -]+$/.test(k)
      const hit = latin ? new RegExp(`[^a-z0-9]${k.replace(/[-]/g, '\\-')}s?[^a-z0-9]`).test(s) : s.includes(k)
      if (hit) score += 1 + k.length / 10
    }
    return { id: i.id, score }
  }).sort((a, b) => b.score - a.score)
}

/** The best choice for a wish by the keyword rules, or null if nothing matched. */
export function matchIntent(text: string): IntentID | null {
  const [best] = scoreIntents(text)
  return best && best.score > 0 ? best.id : null
}

/** Rules first; the AI only when the rules found nothing or a near tie. Never throws. */
export async function resolveIntent(text: string, m: TextModel | null): Promise<IntentID | null> {
  const [a, b] = scoreIntents(text)
  const clear = a.score > 0 && (!b || a.score - b.score >= 0.5)
  if (clear || !m || m.tokenSaver || !text.trim()) return a.score > 0 ? a.id : null
  try {
    const reply = await m.complete('You route a video-making request to one category. Reply with the category id only.',
      `Categories: ${INTENTS.map((i) => `${i.id} (${i.title.en}: ${i.blurb.en})`).join('; ')}\nRequest: ${text}`, 20)
    const id = INTENTS.find((i) => reply.toLowerCase().includes(i.id))?.id
    return id ?? (a.score > 0 ? a.id : null)
  } catch {
    return a.score > 0 ? a.id : null
  }
}
