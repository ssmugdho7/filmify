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
  'desk.captionHelp': { en: 'Turns the speech in your video into timed captions, on this computer. The speech model downloads once (about 250–600 MB), then works offline.', bn: 'ভিডিওর কথা থেকে সময় মিলিয়ে ক্যাপশন বানায়, আপনার কম্পিউটারেই। কথা চেনার মডেল একবার ডাউনলোড হয় (প্রায় ২৫০–৬০০ MB), তারপর ইন্টারনেট ছাড়াই চলে।' },
  'desk.quality': { en: 'Quality', bn: 'মান' },
  'desk.qualityBest': { en: 'Best (Whisper large-v3 turbo, ~565 MB)', bn: 'সেরা (Whisper large-v3 turbo, ~৫৬৫ MB)' },
  'desk.qualityFast': { en: 'Fast (Whisper small, ~250–320 MB)', bn: 'দ্রুত (Whisper small, ~২৫০–৩২০ MB)' },
  'desk.downloadingModel': { en: 'Downloading the speech model…', bn: 'কথা চেনার মডেল ডাউনলোড হচ্ছে…' },
  'desk.listening': { en: 'Listening and writing captions…', bn: 'শুনে ক্যাপশন লেখা হচ্ছে…' },
  'desk.noAudio': { en: 'This project has no sound to caption. Add a video with speech or a voice-over first.', bn: 'এই প্রজেক্টে কোনো শব্দ নেই। আগে কথা আছে এমন ভিডিও বা ভয়েস-ওভার যোগ করুন।' },
  'desk.noSpeech': { en: 'No speech was found.', bn: 'কোনো কথা পাওয়া যায়নি।' },
  'desk.replacesCaptions': { en: 'This replaces the captions you have now (you can undo).', bn: 'এটি এখনকার ক্যাপশন বদলে দেবে (আগের অবস্থায় ফেরানো যাবে)।' },
  'desk.modelsOnDisk': { en: 'Speech models on this computer: %@.', bn: 'এই কম্পিউটারে কথা চেনার মডেল: %@।' },
  'desk.deleteModels': { en: 'Delete', bn: 'মুছুন' },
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
