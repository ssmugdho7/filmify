// Bangla + English UI. Most strings come from shared/i18n/strings.json (the same ones the macOS app uses);
// the few only this app needs are below.
import shared from '@shared/i18n/strings.json'
import { UX } from './i18n-ux'

export type Lang = 'en' | 'bn'

const local: Record<string, { en: string; bn: string }> = {
  ...UX,
  'ux.timelineResize': { en: 'Resize timeline', bn: 'টাইমলাইনের উচ্চতা বদলান' },
  'ux.captionText': { en: 'Caption text', bn: 'ক্যাপশনের লেখা' },
  'ux.captionStyleAll': { en: 'Style for all captions', bn: 'সব ক্যাপশনের স্টাইল' },
  'ux.clipTiming': { en: 'Timing', bn: 'সময়' },
  'ux.mediaSize': { en: 'Media size', bn: 'মিডিয়ার আকার' },
  'ux.mediaWidth': { en: 'Width (%)', bn: 'প্রস্থ (%)' },
  'ux.mediaHeight': { en: 'Height (%)', bn: 'উচ্চতা (%)' },
  'ux.resetStretch': { en: 'Restore aspect ratio', bn: 'আগের অনুপাত ফেরান' },
  'ux.nav.content': { en: 'Create content', bn: 'কনটেন্ট তৈরি' },
  'ai.builtinVoices': { en: 'On-device voices', bn: 'অন-ডিভাইস ভয়েস' },
  'ai.addKeysHint': {
    en: 'Add ElevenLabs, OpenAI or Google keys in the Editor’s Help menu under AI Providers for more voices.',
    bn: 'আরও ভয়েসের জন্য এডিটরের হেল্প মেনু থেকে AI প্রোভাইডারে ElevenLabs, OpenAI বা Google কী যোগ করুন।'
  },
  'ai.tokenSaver': { en: 'Token Saver', bn: 'টোকেন সেভার' },
  'ai.tokenSaverHint': {
    en: 'Use built-in suggestions where available and smaller requests for AI writing. Cloud voice billing follows your provider.',
    bn: 'যেখানে সম্ভব বিল্ট-ইন সাজেশন ব্যবহার করুন। AI রাইটিংয়ের রিকোয়েস্ট ছোট হবে। ক্লাউড ভয়েসের বিল প্রোভাইডারের নিয়মে চলবে।'
  },
  'ai.tokenSaverError': { en: 'Could not save the Token Saver setting. Try again.', bn: 'টোকেন সেভার সেটিং সেভ হয়নি। আবার চেষ্টা করুন।' },
  'ai.tokenBudgetExceeded': { en: 'The draft reached its output limit. Try a shorter draft or turn off Token Saver.', bn: 'ড্রাফট আউটপুটের সীমায় পৌঁছেছে। ছোট ড্রাফট নিন বা টোকেন সেভার বন্ধ করুন।' },
  'desk.aiFallback': { en: 'The AI storyboard could not be used, so the built-in writer wrote it', bn: 'এআই স্টোরিবোর্ড ব্যবহার করা যায়নি, তাই অ্যাপের নিজস্ব লেখক লিখেছে' },
  'desk.unreadableAudio': { en: 'That audio file could not be read.', bn: 'অডিও ফাইলটি পড়া যায়নি।' },
  'desk.pictures': { en: 'Product photos', bn: 'পণ্যের ছবি' },
  'desk.storyboard': { en: 'Storyboard', bn: 'স্টোরিবোর্ড' },
  'desk.writeStoryboard': { en: 'Write storyboard', bn: 'স্টোরিবোর্ড লিখুন' },
  'desk.headline': { en: 'On-screen text', bn: 'স্ক্রিনের লেখা' },
  'desk.voiceLine': { en: 'Spoken line (empty = no voice)', bn: 'যা বলা হবে (ফাঁকা = ভয়েস নেই)' },
  'desk.remove': { en: 'Remove', bn: 'সরান' },
  'desk.captions': { en: 'Captions', bn: 'ক্যাপশন' },
  'scene.hook': { en: 'Hook', bn: 'হুক' },
  'scene.product': { en: 'Product', bn: 'পণ্য' },
  'scene.feature': { en: 'Feature', bn: 'বৈশিষ্ট্য' },
  'scene.price': { en: 'Price', bn: 'দাম' },
  'scene.testimonial': { en: 'Review', bn: 'রিভিউ' },
  'scene.before': { en: 'Before', bn: 'আগে' },
  'scene.after': { en: 'After', bn: 'পরে' },
  'scene.step': { en: 'Step', bn: 'ধাপ' },
  'scene.cta': { en: 'Call to action', bn: 'কল-টু-অ্যাকশন' },
  'scene.quote': { en: 'Quote', bn: 'উক্তি' },
  'scene.countdown': { en: 'Countdown', bn: 'কাউন্টডাউন' },
  'scene.greeting': { en: 'Greeting', bn: 'শুভেচ্ছা' },
  'scene.title': { en: 'Title', bn: 'শিরোনাম' },
  'scene.endCard': { en: 'End card', bn: 'শেষ কার্ড' },
  'desk.needPhotos': { en: 'Import a few photos first: the carousel turns through every photo in the project.', bn: 'আগে কয়েকটি ছবি আনুন: ক্যারোসেল প্রজেক্টের সব ছবি ঘুরিয়ে দেখায়।' },
  'desk.musicHelp': { en: 'A photo with a slow zoom, an audio visualizer and your song: ready for YouTube or Reels.', bn: 'ধীরে জুম হওয়া একটি ছবি, অডিও ভিজুয়ালাইজার আর আপনার গান: ইউটিউব বা রিলসের জন্য তৈরি।' },
  'desk.layout': { en: 'Layout', bn: 'লেআউট' },
  'desk.ring': { en: 'Ring', bn: 'রিং' },
  'desk.coverFlow': { en: 'Cover flow', bn: 'কভার ফ্লো' },
  'desk.turnSeconds': { en: 'Seconds per turn', bn: 'এক পাক (সেকেন্ড)' },
  'desk.screenPermission': { en: 'macOS needs permission first: System Settings › Privacy & Security › Screen & System Audio Recording › turn on Filmify, then reopen this window.', bn: 'প্রথমে macOS-এর অনুমতি লাগবে: সিস্টেম সেটিংস › প্রাইভেসি ও সিকিউরিটি › স্ক্রিন ও সিস্টেম অডিও রেকর্ডিং › Filmify চালু করুন, তারপর এই উইন্ডোটি আবার খুলুন।' },
  'desk.stopShortcut': { en: 'Stop anytime with Ctrl/⌘ + Shift + 9.', bn: 'যেকোনো সময় Ctrl/⌘ + Shift + 9 চেপে থামান।' },
  'desk.recordEmpty': { en: 'Nothing was recorded. On a Mac, check that screen recording is allowed for Filmify.', bn: 'কিছুই রেকর্ড হয়নি। ম্যাকে Filmify-র জন্য স্ক্রিন রেকর্ডিং অনুমতি আছে কিনা দেখুন।' },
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
  'desk.noBanglaVoice': { en: 'No built-in Bangla voice is available. Add a Bangla system voice, choose a configured Bangla-capable voice, or record your own narration.', bn: 'বিল্ট-ইন বাংলা ভয়েস পাওয়া যায়নি। বাংলা সিস্টেম ভয়েস যোগ করুন, সেটআপ করা বাংলা ভয়েস বাছুন, অথবা নিজের ন্যারেশন রেকর্ড করুন।' },
  'desk.voicePlaceholder': { en: 'Type what the voice should say…', bn: 'ভয়েস কী বলবে লিখুন…' },
  'desk.aiWriterHint': { en: 'Tip: add a Claude, OpenAI or Gemini key under AI Providers in the Editor’s Help menu to draft a script.', bn: 'টিপ: স্ক্রিপ্টের ড্রাফট লিখতে এডিটরের হেল্প মেনু থেকে AI প্রোভাইডারে Claude, OpenAI বা Gemini কী যোগ করুন।' },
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
