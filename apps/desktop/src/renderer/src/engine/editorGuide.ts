import type { L } from './tour'

export type GuideAction = 'add' | 'timeline' | 'zoom' | 'speed' | 'audio' | 'transitions' | 'effects' | 'voice' | 'text' | 'captions' | 'export' | 'inspector'

interface EditorGuide {
  id: string
  action: GuideAction
  title: L
  keywords: string[]
  steps: L[]
}

const line = (en: string, bn: string): L => ({ en, bn })

export const EDITOR_GUIDES: EditorGuide[] = [
  {
    id: 'media', action: 'add', title: line('Add media', 'মিডিয়া যোগ করুন'),
    keywords: ['add media', 'import', 'footage', 'files', 'add video', 'add image', 'photo', 'মিডিয়া', 'ইমপোর্ট', 'ছবি'],
    steps: [
      line('Click + Add above the timeline and choose your video, photos, or audio files.', 'টাইমলাইনের উপরে + যোগ করুন চেপে ভিডিও, ছবি বা অডিও বাছুন।'),
      line('Use Import media in the media bin to collect files first. Select a media card for Add to timeline, Preview, or Remove from media. You can also drag a card onto the timeline.', 'আগে ফাইলগুলো গুছিয়ে রাখতে মিডিয়া প্যানেলের মিডিয়া আনুন চাপুন। টাইমলাইনে যোগ করুন, প্রিভিউ বা সরানোর জন্য একটি মিডিয়া কার্ড বাছুন। কার্ডটি টাইমলাইনে টেনেও আনতে পারেন।')
    ]
  },
  {
    id: 'group', action: 'timeline', title: line('Select and group clips', 'ক্লিপ নির্বাচন ও গ্রুপ'),
    keywords: ['group', 'ungroup', 'multi select', 'multiselect', 'multiple clips', 'select together', 'গ্রুপ', 'একাধিক ক্লিপ'],
    steps: [
      line('Shift-click selects a range. Ctrl/Cmd-click or the Multi-select button lets you pick clips individually.', 'Shift ক্লিক করে একটানা ক্লিপ বাছুন। আলাদা ক্লিপ বাছতে Ctrl/⌘ ক্লিক করুন বা একাধিক নির্বাচন চালু করুন।'),
      line('Choose Group in the timeline toolbar. Drag any member to move the group, then use Ungroup to separate the clips again.', 'টাইমলাইনের টুলবারে গ্রুপ করুন। গ্রুপ সরাতে যেকোনো ক্লিপ টানুন। ক্লিপগুলো আলাদা করতে গ্রুপ খুলুন।')
    ]
  },
  {
    id: 'trim', action: 'timeline', title: line('Trim, split, and undo', 'ট্রিম, কাট ও আনডু'),
    keywords: ['trim', 'split', 'cut', 'undo', 'redo', 'delete', 'previous edit', 'mistake', 'কাট', 'ট্রিম', 'আনডু', 'মুছ'],
    steps: [
      line('Drag either edge of a clip to trim it. To cut in the middle, put the playhead there, select the clip, and click Split or press S.', 'ট্রিম করতে ক্লিপের যেকোনো প্রান্ত টানুন। মাঝখানে কাটতে প্লেহেড বসিয়ে ক্লিপ বাছুন, তারপর কাটুন বা S চাপুন।'),
      line('Use Undo or Ctrl/⌘ Z to reverse the last edit. Use Redo to apply it again.', 'শেষ এডিট ফেরাতে আনডু বা Ctrl/⌘ Z চাপুন। আবার প্রয়োগ করতে রিডু চাপুন।')
    ]
  },
  {
    id: 'resize', action: 'inspector', title: line('Resize or move a layer', 'লেয়ারের আকার বা অবস্থান বদলান'),
    keywords: ['resize', 'width', 'height', 'stretch', 'move a layer', 'position a layer', 'প্রস্থ', 'উচ্চতা', 'আকার'],
    steps: [
      line('Double-click a clip to open its settings on the right. For a video or photo, drag the edge handles in the preview or enter Width and Height percentages.', 'ডান পাশে সেটিংস খুলতে ক্লিপে ডাবল-ক্লিক করুন। ভিডিও বা ছবির জন্য প্রিভিউর পাশের হ্যান্ডেল টানুন বা প্রস্থ ও উচ্চতার শতাংশ লিখুন।'),
      line('Drag the layer itself in the preview to move it. Restore aspect ratio returns the width and height proportions.', 'লেয়ার সরাতে প্রিভিউতে সেটি টানুন। আগের অনুপাত ফেরান দিয়ে প্রস্থ ও উচ্চতার অনুপাত ফেরান।')
    ]
  },
  {
    id: 'zoom', action: 'zoom', title: line('Zoom in, hold, and return', 'জুম করুন, ধরে রাখুন ও ফিরে আসুন'),
    keywords: ['zoom', 'close up', 'closely', 'punch in', 'highlight a spot', 'zoom back', 'previous framing', 'previous position', 'জুম', 'কাছ থেকে'],
    steps: [
      line('Select the video clip and move the playhead to the moment the close-up should begin.', 'ভিডিও ক্লিপ বেছে যেখানে ক্লোজ-আপ শুরু হবে সেখানে প্লেহেড বসান।'),
      line('Open Zoom. Set the amount and the hold time in seconds. Choose Zoom to a spot and click the detail in the preview. Punch in uses the center.', 'জুম খুলে মাত্রা ও কত সেকেন্ড থাকবে তা ঠিক করুন। নির্দিষ্ট জায়গায় জুম বেছে প্রিভিউর জায়গাটিতে ক্লিক করুন। পাঞ্চ-ইন মাঝখানে জুম করে।'),
      line('Play across that moment. Filmify holds the close-up, then returns to the original framing within the clip. If the clip ends sooner, the hold is shortened.', 'সেই অংশটি চালান। ফিল্মিফাই ক্লোজ-আপ ধরে রেখে একই ক্লিপে আগের ফ্রেমে ফিরে আসবে। ক্লিপ তাড়াতাড়ি শেষ হলে ধরে রাখার সময় কমবে।')
    ]
  },
  {
    id: 'speed', action: 'speed', title: line('Change video or audio speed', 'ভিডিও বা অডিওর গতি বদলান'),
    keywords: ['speed', 'slower', 'slow motion', 'slow down', 'faster', 'speed up', '2x', '0.5x', 'স্পিড', 'গতি', 'দ্রুত', 'ধীর'],
    steps: [
      line('Select a video or audio clip. Open Speed and try 0.5× to slow it down or 2× to speed it up. Choose 1× to go back to normal.', 'ভিডিও বা অডিও ক্লিপ বাছুন। স্পিড খুলে ধীর করতে ০.৫× বা দ্রুত করতে ২× দিন। স্বাভাবিক গতিতে ফিরতে ১× দিন।'),
      line('To change a section only, split at both ends first. The clip length changes when its speed changes.', 'শুধু একটি অংশের জন্য আগে দুই প্রান্তে কাটুন। গতি বদলালে ক্লিপের দৈর্ঘ্যও বদলাবে।')
    ]
  },
  {
    id: 'mute', action: 'audio', title: line('Mute or mix sound', 'সাউন্ড মিউট বা মিক্স করুন'),
    keywords: ['mute', 'unmute', 'silence', 'volume', 'lower audio', 'quieter', 'duck', 'fade audio', 'মিউট', 'ভলিউম', 'শব্দ বন্ধ'],
    steps: [
      line('Select a clip with sound and open Audio. Click Mute clip. Unmute clip restores its former volume.', 'সাউন্ড আছে এমন ক্লিপ বেছে অডিও খুলুন। ক্লিপ মিউট করুন চাপুন। আনমিউট করলে আগের ভলিউম ফিরে আসবে।'),
      line('Use the Volume slider for a quieter clip, or the speaker icon beside an audio track to mute the whole track.', 'ক্লিপের আওয়াজ কমাতে ভলিউম স্লাইডার ব্যবহার করুন। পুরো অডিও ট্র্যাক বন্ধ করতে পাশের স্পিকার আইকন চাপুন।')
    ]
  },
  {
    id: 'transitions', action: 'transitions', title: line('Add a transition', 'ট্রানজিশন যোগ করুন'),
    keywords: ['transition', 'between clips', 'crossfade', 'wipe', 'film burn', 'ট্রানজিশন', 'ক্লিপের মাঝে', 'ওয়াইপ'],
    steps: [
      line('Put two clips next to each other on the main video track. Click the + where they meet.', 'মূল ভিডিও ট্র্যাকে দুটি ক্লিপ পাশাপাশি রাখুন। যেখানে মিলেছে সেখানে + চাপুন।'),
      line('Choose an effect and adjust its duration. Play across the cut to check it. Choose None to remove the effect.', 'ইফেক্ট বেছে সময় ঠিক করুন। কাটের অংশটি চালিয়ে দেখুন। ইফেক্ট সরাতে কিছু না বাছুন।')
    ]
  },
  {
    id: 'graphics', action: 'effects', title: line('Add graphics and shapes', 'গ্রাফিক্স ও শেপ যোগ করুন'),
    keywords: ['graphic', 'shape', 'arrow', 'circle', 'sticker', 'overlay', 'lower third', 'subscribe', 'গ্রাফিক্স', 'শেপ', 'স্টিকার', 'তীর'],
    steps: [
      line('Move the playhead where the graphic should appear. Open Motion and choose a shape, arrow, or animated graphic.', 'গ্রাফিক যেখানে আসবে সেখানে প্লেহেড বসান। মোশন খুলে শেপ, তীর বা অ্যানিমেটেড গ্রাফিক বাছুন।'),
      line('Double-click the new layer on the timeline for its settings. Drag it in the preview to position it and trim its timeline edges to set its length.', 'সেটিংসের জন্য নতুন লেয়ারে ডাবল-ক্লিক করুন। প্রিভিউতে টেনে জায়গা ঠিক করুন, টাইমলাইনে প্রান্ত টেনে সময় ঠিক করুন।')
    ]
  },
  {
    id: 'voice', action: 'voice', title: line('Record or import narration', 'ভয়েস রেকর্ড বা ইমপোর্ট করুন'),
    keywords: ['voice', 'voiceover', 'voice over', 'narration', 'mic', 'microphone', 'record', 'existing audio', 'ভয়েস', 'মাইক', 'রেকর্ড', 'ন্যারেশন'],
    steps: [
      line('Put the playhead where narration should start and open Voice.', 'যেখানে ভয়েস শুরু হবে সেখানে প্লেহেড বসিয়ে ভয়েস খুলুন।'),
      line('Choose Record at playhead, allow microphone access, and speak after the countdown. Click Stop to place the take on the Voice track.', 'প্লেহেডে রেকর্ড বেছে মাইকের অনুমতি দিন ও কাউন্টডাউনের পরে বলুন। ভয়েস ট্র্যাকে রাখতে থামুন চাপুন।'),
      line('For a saved recording, click Import narration. Select the Voice clip to trim it or open Audio to adjust its volume.', 'আগের রেকর্ডিংয়ের জন্য ভয়েস ফাইল আনুন চাপুন। ট্রিম করতে ভয়েস ক্লিপ বাছুন বা ভলিউম বদলাতে অডিও খুলুন।')
    ]
  },
  {
    id: 'text', action: 'text', title: line('Add and format a title', 'শিরোনাম যোগ ও সাজান'),
    keywords: ['text', 'title', 'font', 'typography', 'headline', 'লেখা', 'ফন্ট', 'শিরোনাম'],
    steps: [
      line('Open Text and choose Add text. The Inspector opens with the new text selected. Type your title and choose its font, size, color, and animation.', 'টেক্সট খুলে লেখা যোগ করুন। ইন্সপেক্টরে নতুন লেখা সিলেক্ট হবে। শিরোনাম লিখে ফন্ট, আকার, রং ও অ্যানিমেশন বাছুন।'),
      line('To change a title later, double-click its layer in the timeline or the preview.', 'পরে বদলাতে টাইমলাইন বা প্রিভিউতে শিরোনামের লেয়ারে ডাবল-ক্লিক করুন।')
    ]
  },
  {
    id: 'captions', action: 'captions', title: line('Create and edit captions', 'ক্যাপশন তৈরি ও ঠিক করুন'),
    keywords: ['caption', 'subtitle', 'subtitles', 'srt', 'transcribe', 'ক্যাপশন', 'সাবটাইটেল'],
    steps: [
      line('Open Captions and choose Auto Caption for speech, or Add line at playhead to write a line yourself.', 'ক্যাপশন খুলে কথার জন্য অটো ক্যাপশন বা নিজে লিখতে প্লেহেডে লাইন যোগ বাছুন।'),
      line('Double-click a yellow caption in the timeline to edit its words and timing on the right.', 'টাইমলাইনে হলুদ ক্যাপশনে ডাবল-ক্লিক করে ডান পাশে লেখা ও সময় বদলান।')
    ]
  },
  {
    id: 'export', action: 'export', title: line('Export for YouTube or Shorts', 'ইউটিউব বা শর্টসের জন্য এক্সপোর্ট'),
    keywords: ['export', 'download', 'youtube', 'shorts', 'reels', 'mp4', 'render', 'এক্সপোর্ট', 'ডাউনলোড', 'ইউটিউব', 'শর্টস'],
    steps: [
      line('Click Export and select a platform. Use 16:9 for a regular YouTube video and 9:16 for Shorts or Reels.', 'এক্সপোর্ট চেপে প্ল্যাটফর্ম বাছুন। সাধারণ ইউটিউব ভিডিওতে ১৬:৯, শর্টস বা রিলসে ৯:১৬ দিন।'),
      line('Check the framing, then choose where to save the MP4.', 'ফ্রেমিং দেখে কোথায় MP4 সেভ হবে বাছুন।')
    ]
  }
]

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ').trim()

export function answerEditorQuestion(question: string): EditorGuide[] {
  const query = normalize(question)
  if (!query) return []
  return EDITOR_GUIDES.map((guide) => {
    const score = Math.max(0, ...guide.keywords.map((keyword) => {
      if (/^[a-z0-9 ]+$/i.test(keyword)) {
        // English words can be plural or inflected. Match only at the start of a word.
        if (!` ${query}`.includes(` ${keyword}`)) return 0
      } else if (!query.includes(keyword)) return 0
      return keyword.includes(' ') ? 3 + keyword.split(' ').length : 1
    }))
    return { guide, score }
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(({ guide }) => guide)
}
