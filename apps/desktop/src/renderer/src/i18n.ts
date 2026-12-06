// Bangla + English UI. Most strings come from shared/i18n/strings.json (the same ones the macOS app uses);
// the few only this app needs are below.
import shared from '@shared/i18n/strings.json'

export type Lang = 'en' | 'bn'

const local: Record<string, { en: string; bn: string }> = {
  'desk.import': { en: 'Import media', bn: 'মিডিয়া আনুন' },
  'desk.media': { en: 'Media', bn: 'মিডিয়া' },
  'desk.noMedia': { en: 'Import videos, photos or music, then click + or drag them onto the timeline.', bn: 'ভিডিও, ছবি বা গান আনুন, তারপর + চাপুন বা টাইমলাইনে টেনে আনুন।' },
  'desk.addToTimeline': { en: 'Add to timeline', bn: 'টাইমলাইনে যোগ করুন' },
  'desk.noSelection': { en: 'Select a clip on the timeline to edit it.', bn: 'সম্পাদনা করতে টাইমলাইনে একটি ক্লিপ বাছুন।' },
  'desk.start': { en: 'Start', bn: 'শুরু' },
  'desk.duration': { en: 'Length', bn: 'দৈর্ঘ্য' },
  'desk.seconds': { en: 's', bn: 'সে' },
  'desk.exporting': { en: 'Exporting video…', bn: 'ভিডিও এক্সপোর্ট হচ্ছে…' },
  'desk.exported': { en: 'Video saved', bn: 'ভিডিও সেভ হয়েছে' },
  'desk.showFile': { en: 'Show file', bn: 'ফাইল দেখুন' },
  'desk.openFile': { en: 'Open', bn: 'খুলুন' },
  'desk.play': { en: 'Play', bn: 'চালান' },
  'desk.pause': { en: 'Pause', bn: 'থামান' },
  'desk.zoom': { en: 'Zoom', bn: 'জুম' },
  'desk.fill': { en: 'Fill', bn: 'ভরাট' },
  'desk.none': { en: 'None', bn: 'নেই' },
  'desk.wrap': { en: 'Line width', bn: 'লাইনের প্রস্থ' },
  'desk.background': { en: 'Background', bn: 'ব্যাকগ্রাউন্ড' },
  'desk.unsaved': { en: 'Unsaved changes', bn: 'সেভ হয়নি' },
  'desk.saved': { en: 'Saved', bn: 'সেভ হয়েছে' },
  'desk.missingMedia': { en: 'Some media files were not found', bn: 'কিছু মিডিয়া ফাইল পাওয়া যায়নি' },
  'desk.solid': { en: 'Colour background', bn: 'রঙিন ব্যাকগ্রাউন্ড' },
  'desk.gradient': { en: 'Gradient background', bn: 'গ্রেডিয়েন্ট ব্যাকগ্রাউন্ড' },
  'desk.layerType': { en: 'Layer', bn: 'লেয়ার' },
  'desk.name': { en: 'Name', bn: 'নাম' },
  'desk.notYet': { en: 'This layer is shown in the next update of the desktop app.', bn: 'এই লেয়ারটি ডেস্কটপ অ্যাপের পরের আপডেটে দেখা যাবে।' },
  'desk.project': { en: 'Project', bn: 'প্রজেক্ট' },
  'desk.projectSize': { en: 'Project size', bn: 'প্রজেক্টের মাপ' },
  'desk.fps': { en: 'Frame rate', bn: 'ফ্রেম রেট' }
}

const table = shared as Record<string, { en: string; bn: string }>

export function translate(lang: Lang, key: string): string {
  const e = local[key] ?? table[key]
  return e ? e[lang] || e.en : key
}

/** "anim" + "fadeUp" → the translated name of that animation, falling back to the raw value. */
export function translateName(lang: Lang, prefix: string, raw: string): string {
  const key = `${prefix}.${raw}`
  const v = translate(lang, key)
  return v === key ? raw : v
}
