import { CARTOON_MAX_SCENES, CARTOON_MAX_SCRIPT, planCartoon, type CartoonBoard } from './cartoonStory'
import { compactWritingBudget, type TextModel } from './ai'

export const STORY_FORMS = ['mystery', 'lesson', 'kindness'] as const
export type StoryForm = (typeof STORY_FORMS)[number]
type Lang = 'en' | 'bn'

const openings = {
  mystery: {
    en: ['[Village]\nMira: Wait. Who left this here?\nRafi: Look closely. There is a mark we’ve seen before.',
      '[Riverside]\nMira: That same mark is on the bridge. Can you see what it points to?\nRafi: Look under the far railing!',
      '[Village]\nRafi: It was there to help someone find their way.\nMira: Let’s leave the next clue where someone else can find it.'],
    bn: ['[গ্রাম]\nমীরা: দাঁড়াও। এটা এখানে কে রেখে গেল?\nরাফি: ভালো করে দেখো। চিহ্নটা আমরা আগেও দেখেছি।',
      '[নদী]\nমীরা: সেতুতেও একই চিহ্ন। ওটা কোন দিকে দেখাচ্ছে?\nরাফি: ওপাশের রেলিংয়ের নিচে দেখো!',
      '[গ্রাম]\nরাফি: কেউ যাতে পথ খুঁজে পায়, সে জন্যই এটা রাখা।\nমীরা: চলো, পরের চিহ্নটা এমন জায়গায় রাখি যেন অন্য কেউও খুঁজে পায়।']
  },
  lesson: {
    en: ['[Classroom]\nMira: I tried the same thing three times. Why didn’t it work?\nRafi: Show me the part where it goes wrong.',
      '[Classroom]\nRafi: Try changing just one thing. That way we can see what makes the difference.\nMira: Now I can see what happened!',
      '[Home]\nMira: Next time I’ll test the smallest change first.\nRafi: What would you try first?'],
    bn: ['[ক্লাসরুম]\nমীরা: তিনবার একইভাবে চেষ্টা করলাম। কাজ হচ্ছে না কেন?\nরাফি: ঠিক কোন জায়গায় ভুল হচ্ছে দেখাও।',
      '[ক্লাসরুম]\nরাফি: এবার শুধু একটা জিনিস বদলাও। তাহলে বোঝা যাবে কোন বদলটা কাজে লাগল।\nমীরা: এবার বুঝতে পারছি!',
      '[ঘরের ভেতর]\nমীরা: পরেরবার প্রথমে সবচেয়ে ছোট বদলটা পরীক্ষা করব।\nরাফি: তুমি হলে কী দিয়ে শুরু করতে?']
  },
  kindness: {
    en: ['[Town]\nMira: Everyone is in a hurry. Did anyone notice who got left behind?\nRafi: Come on. We can make room.',
      '[Village]\nRafi: Wait here. I’ll hold this side while you help with the other.\nMira: That was much easier with two people.',
      '[Town]\nMira: Someone helped us. Let’s notice who needs a hand next.'],
    bn: ['[শহর]\nমীরা: সবার এত তাড়া। কে পিছিয়ে গেল, কেউ দেখেছ?\nরাফি: চলো। আমরা একটু জায়গা করে দিই।',
      '[গ্রাম]\nরাফি: এখানে দাঁড়াও। আমি এদিকটা ধরি, তুমি ওদিকে সাহায্য করো।\nমীরা: দুজন মিলে কাজটা কত সহজ হলো।',
      '[শহর]\nমীরা: কেউ আমাদের সাহায্য করেছিল। এবার দেখি আর কার সাহায্য দরকার।']
  }
}

export function cartoonStarter(topic: string, form: StoryForm, lang: Lang) {
  const title = topic.trim().replace(/\s+/g, ' ').slice(0, 100)
  const [first, ...rest] = openings[form][lang]
  const premise = lang === 'bn' ? `বর্ণনা: আজকের গল্পের বিষয় ${title}।` : `Narrator: Today’s story is about ${title}.`
  const cut = first.indexOf('\n')
  return { title, script: [first.slice(0, cut) + '\n' + premise + first.slice(cut), ...rest].join('\n\n') }
}

export async function writeCartoon(model: TextModel, topic: string, form: StoryForm, target: number, lang: Lang) {
  const words = Math.min(360, Math.round(target * (lang === 'bn' ? 2.3 : 2.6)))
  const budget = compactWritingBudget(words, lang === 'bn')
  const result = await model.complete(
    'Write an original cartoon script in plain text. Use [Village], [Forest], [Riverside], [Classroom], [Home], [Town], or [Night] for settings. Start each dialogue line with a short character name and a colon; use Narrator for narration. Blank lines separate scenes. Use at most three named characters and 12 scenes. Open with an observable event, include a decision and payoff, and avoid invented factual claims. Output the script only.',
    JSON.stringify({ topic, format: form, language: lang === 'bn' ? 'Bangla' : 'English', approximatelyWords: words }),
    model.tokenSaver ? budget : Math.min(4096, budget * 2)
  )
  const script = result.trim().replace(/^```[^\n]*\n|\n```$/g, '')
  if (!script || script.length > CARTOON_MAX_SCRIPT || planCartoon(script).scenes.length > CARTOON_MAX_SCENES) throw new Error('The script did not fit the storyboard.')
  return { title: topic.trim().slice(0, 100), script }
}

export function cartoonPublishing(title: string, board: CartoonBoard, lang: Lang) {
  const scenes = board.scenes.filter((scene) => scene.include && scene.lines.length)
  const story = title.trim() || (lang === 'bn' ? 'একটি ছোট্ট কার্টুন' : 'A short cartoon')
  const lead = scenes[0]?.lines[0]?.text ?? story
  const excerpt = scenes.slice(0, 3).map((scene) => scene.lines[0].text.trim()).join(' ').slice(0, 440)
  const tags = lang === 'bn' ? '#বাংলাকার্টুন #গল্প #অ্যানিমেশন' : '#Cartoon #AnimatedStory #Storytelling'
  return {
    youtubeTitle: story.slice(0, 100),
    youtubeDescription: [excerpt || lead, tags].join('\n\n'),
    facebookPost: [story, lead, tags].join('\n\n')
  }
}
