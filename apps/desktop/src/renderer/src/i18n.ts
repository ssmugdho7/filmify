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
  'ai.builtinVoices': { en: 'Built-in voices (free)', bn: 'বিল্ট-ইন ভয়েস (ফ্রি)' },
  'desk.noBanglaVoice': { en: 'This computer has no built-in Bangla voice. For Bangla voice-overs add an ElevenLabs or Google Cloud key in Settings › AI Providers.', bn: 'এই কম্পিউটারে বাংলা বিল্ট-ইন ভয়েস নেই। বাংলা ভয়েস-ওভারের জন্য সেটিংস › এআই প্রোভাইডারে ElevenLabs বা Google Cloud কী যোগ করুন।' },
  'desk.voicePlaceholder': { en: 'Type what the voice should say…', bn: 'ভয়েস কী বলবে লিখুন…' },
  'desk.aiWriterHint': { en: 'Tip: add a Claude, OpenAI or Gemini key in Settings › AI Providers and the app can write the script for you.', bn: 'টিপ: সেটিংস › এআই প্রোভাইডারে Claude, OpenAI বা Gemini কী যোগ করলে অ্যাপ নিজেই স্ক্রিপ্ট লিখে দেবে।' },
  'desk.replacesProject': { en: 'This makes a new video in place of the current project (you can undo).', bn: 'এটি বর্তমান প্রজেক্টের জায়গায় নতুন ভিডিও বানাবে (আগের অবস্থায় ফেরানো যাবে)।' },
  'desk.keysPrivacy': { en: 'API keys are encrypted by your computer (Keychain on Mac, Windows data protection) and only sent to the provider they belong to. Media is uploaded only when you use a cloud engine.', bn: 'API কী আপনার কম্পিউটার এনক্রিপ্ট করে রাখে (ম্যাকে কীচেইন, উইন্ডোজে ডেটা প্রোটেকশন) এবং শুধু সেই প্রোভাইডারকেই পাঠানো হয়। ক্লাউড ইঞ্জিন ব্যবহার করলেই কেবল মিডিয়া আপলোড হয়।' },
  'desk.noEncryption': { en: 'This computer cannot encrypt keys, so keys cannot be saved.', bn: 'এই কম্পিউটার কী এনক্রিপ্ট করতে পারে না, তাই কী সেভ করা যাবে না।' },
  'desk.keySaved': { en: 'Key saved (encrypted)', bn: 'কী সেভ হয়েছে (এনক্রিপ্ট করা)' },
  'desk.keyStored': { en: 'saved', bn: 'সেভ করা আছে' },
  'desk.reels': { en: 'Reels', bn: 'রিলস' },
  'desk.sounds': { en: 'Sounds', bn: 'সাউন্ড' },
  'desk.presetHint': { en: 'Click a style to add it at the playhead, then edit the words.', bn: 'স্টাইলে ক্লিক করলে প্লেহেডে যোগ হবে, তারপর লেখা বদলান।' },
  'desk.reelsHint': { en: 'A ready 9:16 layout; it replaces the current project (you can undo). Then add your own clips.', bn: 'তৈরি ৯:১৬ লেআউট; এটি বর্তমান প্রজেক্ট বদলে দেবে (ফেরানো যাবে)। তারপর নিজের ক্লিপ যোগ করুন।' },
  'desk.musicBeds': { en: 'Music (royalty-free)', bn: 'মিউজিক (রয়্যালটি-ফ্রি)' },
  'desk.sfxHint': { en: 'Added at the playhead.', bn: 'প্লেহেডে যোগ হবে।' },
  'desk.music.upbeat': { en: 'Upbeat', bn: 'প্রাণবন্ত' },
  'desk.music.calm': { en: 'Calm', bn: 'শান্ত' },
  'desk.music.corporate': { en: 'Corporate', bn: 'কর্পোরেট' },
  'desk.music.cinematic': { en: 'Cinematic', bn: 'সিনেমাটিক' },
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
