import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { buildAd, defaultBrandKit, SceneDurationError, SparseContentError } from '@engine/ads'
import { synthesize, textModel, WritingBudgetError, type VoiceEngine, type VoiceOption } from '@engine/ai'
import { CONTENT_FORMATS, CONTENT_GENRES, CONTENT_RESEARCH, contentStoryboard, contentTemplate, contentWordCount, draftContent, narrationFromNotes, type ContentFormat } from '@engine/content'
import { probeMedia } from '@engine/media'
import { mediaName, pathToFileURL, uuid, type MediaItem } from '@engine/model'
import { adSources, pictureSizes } from '../adSources'
import { useAI } from '../aiState'
import { openDraft } from '../actions'
import { useEditor } from '../store'
import { HookComposer } from './HookLibrary'
import { VoicePicker } from './VoicePicker'
import { TokenSaverControl } from './TokenSaverControl'

const timeLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const hasBangla = (text: string) => /[\u0980-\u09ff]/.test(text)

export function ContentStudio() {
  const lang = useEditor((s) => s.lang)
  const t = useEditor((s) => s.t)
  const ai = useAI((s) => s.state)
  const loadAI = useAI((s) => s.load)
  const [genre, setGenre] = useState(CONTENT_GENRES[0])
  const [format, setFormat] = useState<ContentFormat>('reel')
  const [seconds, setSeconds] = useState(30)
  const [fitPacing, setFitPacing] = useState(true)
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [script, setScript] = useState('')
  const [media, setMedia] = useState<MediaItem[]>([])
  const [opening, setOpening] = useState<{ key: string; text: string }>()
  const [footageChoices, setFootageChoices] = useState<Record<string, string>>({})
  const [music, setMusic] = useState<MediaItem | null>(null)
  const [musicChoices, setMusicChoices] = useState<Record<string, boolean>>({})
  const [captions, setCaptions] = useState(true)
  const [voiceOn, setVoiceOn] = useState(true)
  const [engine, setEngine] = useState<VoiceEngine>(null)
  const [voice, setVoice] = useState<VoiceOption | null>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState<'draft' | 'video' | null>(null)
  const [progress, setProgress] = useState(0)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState('')
  const operation = useRef<AbortController | null>(null)
  const T = (en: string, bn: string) => lang === 'bn' ? bn : en
  const source = script.trim() || notes.trim()
  const scriptLang = hasBangla(source || title) || (!(source || title) && lang === 'bn') ? 'bn' : 'en'
  const narration = useMemo(() => script.trim() || narrationFromNotes(notes, scriptLang), [script, notes, scriptLang])
  const plan = useMemo(() => contentStoryboard({ genre, title, narration, lang: scriptLang, format, imageCount: media.length }),
    [genre, title, narration, scriptLang, format, media.length])
  const sceneKey = (index: number) => `${index}:${plan.scenes[index].voice}`
  const openingKey = JSON.stringify([genre.id, scriptLang, title, plan.scenes[0]?.voice])
  const openingText = opening?.key === openingKey ? opening.text : ''
  const setOpeningText = (text: string) => setOpening({ key: openingKey, text })
  const storyboard = {
    ...plan, scenes: plan.scenes.map((scene, i) => {
      const selected = footageChoices[sceneKey(i)]
      const index = selected ? media.findIndex((item) => item.id === selected) : -1
      return {
        ...scene,
        headline: i === 0 && openingText.trim() ? openingText.trim() : scene.headline,
        imageIndex: selected === '' ? null : index >= 0 ? index : scene.imageIndex
      }
    })
  }
  const writer = ai ? textModel(ai) : null
  const usableVoice = voice && (engine !== null || scriptLang !== 'bn' || /^bn/i.test(voice.languageCode))
  const wordCount = contentWordCount(narration)
  const useMusic = musicChoices[genre.id] ?? genre.musicByDefault ?? true
  const setUseMusic = (enabled: boolean) => setMusicChoices((choices) => ({ ...choices, [genre.id]: enabled }))
  const viewCount = new Intl.NumberFormat(lang === 'bn' ? 'bn-BD' : 'en', { notation: 'compact', maximumFractionDigits: 1 })

  useEffect(() => {
    let mounted = true
    void loadAI().catch((e: Error) => { if (mounted) setError(e.message) })
    return () => { mounted = false; operation.current?.abort() }
  }, [loadAI])

  function chooseFormat(next: ContentFormat) {
    setFormat(next)
    setSeconds(next === 'reel' ? 30 : 120)
  }

  async function pickMedia(audio: boolean) {
    setPicking(true); setError('')
    try {
      const paths = await window.api.openMedia()
      if (!paths.length) return
      const items: MediaItem[] = []
      const remaining = Math.max(0, 12 - media.length)
      for (const path of paths.slice(0, audio ? 12 : remaining)) {
        const info = await probeMedia(path)
        if (!info || audio !== (info.kind === 'audio')) continue
        items.push({ id: uuid(), kind: info.kind, duration: info.duration || 5, url: pathToFileURL(path) })
        if (audio) break
      }
      if (!items.length) {
        setError(audio ? T('Choose an audio file Filmify can read.', 'Filmify পড়তে পারে এমন অডিও ফাইল বাছুন।') : T('Choose photos or video clips Filmify can read.', 'Filmify পড়তে পারে এমন ছবি বা ভিডিও ক্লিপ বাছুন।'))
        return
      }
      if (audio) { setMusic(items[0]); setUseMusic(true) } else setMedia((prev) => [...prev, ...items])
    } catch (e) { setError(String((e as Error).message ?? e)) }
    finally { setPicking(false) }
  }

  async function draftScript() {
    if (!writer || busy || (!title.trim() && !notes.trim())) return
    const task = new AbortController()
    operation.current = task
    setBusy('draft'); setError('')
    try {
      const draft = await draftContent(writer, genre, title, notes, scriptLang, seconds)
      if (task.signal.aborted) return
      if (!draft.trim()) throw new Error(T('The writing provider returned an empty draft.', 'রাইটিং প্রোভাইডার খালি ড্রাফট দিয়েছে।'))
      setScript(draft.trim().slice(0, 12000))
    } catch (e) {
      if (!task.signal.aborted) setError(e instanceof WritingBudgetError ? t('ai.tokenBudgetExceeded') : String((e as Error).message ?? e))
    }
    finally { if (operation.current === task) { operation.current = null; setBusy(null); setCancelling(false) } }
  }

  async function create() {
    const state = useEditor.getState()
    if (busy || !storyboard.scenes.length || (voiceOn && (!ai || !usableVoice))) return
    if (state.dirty && !window.confirm(T('Open a new project and discard the unsaved changes in the editor?', 'নতুন প্রজেক্ট খুলে এডিটরের আনসেভড পরিবর্তন বাদ দেবেন?'))) return
    const task = new AbortController()
    operation.current = task
    setBusy('video'); setProgress(0); setError('')
    try {
      const info = await window.api.info()
      const chosenFormat = CONTENT_FORMATS[format]
      const project = await buildAd({
        storyboard, template: contentTemplate(genre), brand: defaultBrandKit(), aspect: chosenFormat.aspect,
        images: media, sizes: await pictureSizes(media), music, useMusic, captions, targetSeconds: seconds,
        contentPacing: fitPacing ? { minimum: chosenFormat.minimum, holdSeconds: chosenFormat.holdSeconds } : undefined,
        parallelVoices: engine === null,
        speak: voiceOn && ai && voice ? (line) => synthesize(ai, engine, line, voice) : null,
        ...adSources(info.sharedPath), signal: task.signal,
        onProgress: (fraction) => { if (!task.signal.aborted) setProgress(fraction) }
      })
      if (task.signal.aborted || useEditor.getState().page !== 'content') return
      if (useEditor.getState().project !== state.project) {
        setError(T('The editor changed while the video was being built. Save it and try again.', 'ভিডিও তৈরির সময় এডিটর বদলেছে। সেভ করে আবার চেষ্টা করুন।'))
        return
      }
      if (await openDraft(project)) useEditor.getState().setPage('editor')
    } catch (e) {
      if (task.signal.aborted) return
      setError(e instanceof SparseContentError
        ? T(`These scenes support about ${timeLabel(e.fittedSeconds)}. Add more material for a ${timeLabel(e.requiredSeconds)} video, or choose Keep exact length if you plan to fill the extra time in the Editor.`, `এই দৃশ্যগুলো দিয়ে প্রায় ${timeLabel(e.fittedSeconds)} দৈর্ঘ্য হয়। ${timeLabel(e.requiredSeconds)} ভিডিওর জন্য আরও কনটেন্ট যোগ করুন। এডিটরে বাড়তি সময় পূরণ করতে চাইলে নির্দিষ্ট দৈর্ঘ্য রাখুন বাছুন।`)
        : e instanceof SceneDurationError
        ? T(`The scenes need at least ${e.minimumSeconds}s. Choose a longer duration or shorten the script.`, `দৃশ্যগুলোর জন্য অন্তত ${e.minimumSeconds} সেকেন্ড লাগবে। বেশি সময় নিন বা স্ক্রিপ্ট ছোট করুন।`)
        : String((e as Error).message ?? e))
    } finally { if (operation.current === task) { operation.current = null; setBusy(null); setCancelling(false) } }
  }

  return (
    <div className="page content-studio" data-testid="content-studio">
      <header className="content-intro">
        <h1>{T('Create content', 'কনটেন্ট তৈরি করুন')}</h1>
        <p>{T('Turn your script or notes into an editable video with a repeatable style.', 'স্ক্রিপ্ট বা নোট থেকে একই স্টাইলে এডিট করা যায় এমন ভিডিও বানান।')}</p>
      </header>

      <div className="content-workspace">
        <section className="content-genres" aria-labelledby="content-genres-title">
          <h2 id="content-genres-title">{T('Choose a genre', 'একটি জঁর বাছুন')}</h2>
          <div className="content-genre-grid" role="group" aria-label={T('Video genre', 'ভিডিও জঁর')}>
            {CONTENT_GENRES.map((item) => (
              <button key={item.id} type="button" className="content-genre" style={{ '--genre-from': item.colors[0], '--genre-to': item.colors[1] } as CSSProperties}
                aria-pressed={genre.id === item.id} disabled={!!busy} onClick={() => setGenre(item)} data-testid={`content-genre-${item.id}`}>
                <strong>{item.title[lang]}</strong>
                {item.viewsMillions !== undefined && <span>{viewCount.format(item.viewsMillions * 1e6)} {T('sample views', 'স্যাম্পল ভিউ')}</span>}
              </button>
            ))}
          </div>
          <div className="content-beats">
            <h2>{genre.title[lang]}</h2>
            <ol>{genre.beats.map((beat) => <li key={beat.en}>{beat[lang]}</li>)}</ol>
          </div>
          <details className="content-research">
            <summary>{T('How these genres were selected', 'জঁরগুলো কীভাবে বাছা হয়েছে')}</summary>
            <p>{T(
              'December 6, 2026 U.S. YouTube snapshot. The ten genres with view counts are ordered by the sum of displayed views for up to five listed videos per category. These are cumulative video views, and videos can appear in multiple categories. Islamic Content and Storytelling are additional presets. Meta reports growth for original Reels without a comparable genre table.',
              '৬ ডিসেম্বর ২০২৬-এর যুক্তরাষ্ট্রের YouTube স্ন্যাপশট। প্রতি ক্যাটাগরিতে তালিকার সর্বোচ্চ পাঁচটি ভিডিওর দেখানো ভিউ যোগ করে ভিউসহ দশটি জঁর সাজানো হয়েছে। এগুলো ভিডিওগুলোর মোট ভিউ। একটি ভিডিও একাধিক ক্যাটাগরিতে থাকতে পারে। ইসলামিক কনটেন্ট ও স্টোরিটেলিং অতিরিক্ত প্রিসেট। Meta অরিজিনাল রিলসের বৃদ্ধির তথ্য দিয়েছে, তবে তুলনা করার মতো জঁর টেবিল দেয়নি।'
            )}</p>
            <div className="content-sources">
              <a href={CONTENT_RESEARCH.chart} target="_blank" rel="noreferrer">{T('YouTube chart sample', 'YouTube চার্ট স্যাম্পল')} ↗</a>
              <a href={CONTENT_RESEARCH.youtube} target="_blank" rel="noreferrer">YouTube Culture &amp; Trends ↗</a>
              <a href={CONTENT_RESEARCH.facebook} target="_blank" rel="noreferrer">{T('Meta on original Reels', 'অরিজিনাল রিলস নিয়ে Meta')} ↗</a>
            </div>
          </details>
        </section>

        <section className="content-form" aria-label={T('Video setup', 'ভিডিও সেটআপ')}>
          <fieldset disabled={!!busy || picking}>
            <legend>{T('Video setup', 'ভিডিও সেটআপ')}</legend>
            <div className="content-pair">
              <label>{T('Format', 'ফরম্যাট')}
                <select value={format} onChange={(event) => chooseFormat(event.target.value as ContentFormat)} data-testid="content-format">
                  <option value="reel">{T('Reel · up to 1 min · 9:16', 'রিল · সর্বোচ্চ ১ মিনিট · ৯:১৬')}</option>
                  <option value="medium">{T('Medium video · 2–5 min · 16:9', 'মিডিয়াম ভিডিও · ২–৫ মিনিট · ১৬:৯')}</option>
                </select>
              </label>
              <label>{T('Target length', 'টার্গেট দৈর্ঘ্য')}
                <select value={seconds} onChange={(event) => setSeconds(Number(event.target.value))} data-testid="content-duration">
                  {CONTENT_FORMATS[format].seconds.map((choice) => <option key={choice} value={choice}>{timeLabel(choice)}</option>)}
                </select>
              </label>
            </div>
            <label>{T('Pacing', 'পেসিং')}
              <select value={fitPacing ? 'fit' : 'exact'} onChange={(event) => setFitPacing(event.target.value === 'fit')} data-testid="content-pacing">
                <option value="fit">{T('Fit the material', 'কনটেন্ট অনুযায়ী দৈর্ঘ্য')}</option>
                <option value="exact">{T('Keep exact length', 'নির্দিষ্ট দৈর্ঘ্য রাখুন')}</option>
              </select>
            </label>
            <p className="hint">{fitPacing
              ? T('Filmify shortens long holds to keep the cut moving.', 'ভিডিওর গতি ধরে রাখতে Filmify লম্বা বিরতি ছোট করে।')
              : T('Use the Editor to fill longer holds with footage or deliberate pauses.', 'ফুটেজ বা পরিকল্পিত বিরতি দিয়ে লম্বা সময় পূরণ করতে এডিটর ব্যবহার করুন।')}</p>
            <label>{T('Topic or title', 'টপিক বা শিরোনাম')}
              <input type="text" value={title} maxLength={150} onChange={(event) => setTitle(event.target.value)} placeholder={T('e.g. Why this coffee tastes different', 'যেমন এই কফির স্বাদ আলাদা কেন')} data-testid="content-title" />
            </label>
            <label>{T('Context or key points', 'কনটেক্সট বা মূল পয়েন্ট')}
              <textarea rows={3} value={notes} maxLength={12000} onChange={(event) => setNotes(event.target.value)}
                placeholder={genre.beats.map((beat) => beat[lang]).join('\n')} data-testid="content-notes" />
            </label>
            <label>{T('Narration script (optional)', 'ভয়েসের স্ক্রিপ্ট (অপশনাল)')}
              <textarea rows={4} value={script} maxLength={12000} onChange={(event) => setScript(event.target.value)}
                placeholder={T('Paste a script to speak it as written. Otherwise Filmify uses your key points.', 'স্ক্রিপ্ট পেস্ট করলে সেটিই পড়া হবে। ফাঁকা রাখলে Filmify মূল পয়েন্ট ব্যবহার করবে।')} data-testid="content-script" />
            </label>
            {writer && <>
              <TokenSaverControl id="content-token-saver" />
              <button type="button" disabled={!!script.trim() || (!title.trim() && !notes.trim())} onClick={() => void draftScript()} data-testid="content-ai-draft">
                {writer.tokenSaver ? T('Draft with AI · Token Saver', 'AI ড্রাফট · টোকেন সেভার') : T('Draft with AI · uses provider tokens', 'AI ড্রাফট · প্রোভাইডারের টোকেন লাগে')}
              </button>
            </>}

            <div className="content-media">
              <button type="button" disabled={media.length >= 12} onClick={() => void pickMedia(false)}>{T('Add photos or clips', 'ছবি বা ক্লিপ যোগ করুন')} ({media.length}/12)</button>
              <button type="button" onClick={() => void pickMedia(true)}>{music ? T('Change soundtrack', 'সাউন্ডট্র্যাক বদলান') : T('Add soundtrack', 'সাউন্ডট্র্যাক যোগ করুন')}</button>
            </div>
            {(media.length > 0 || music) && <ul className="content-media-list">
              {media.map((item) => <li key={item.id}><span>{mediaName(item)}</span><button type="button" onClick={() => setMedia(media.filter((entry) => entry.id !== item.id))} aria-label={`${T('Remove', 'সরান')} ${mediaName(item)}`}>×</button></li>)}
              {music && <li><span>{mediaName(music)}</span><button type="button" onClick={() => setMusic(null)} aria-label={`${T('Remove', 'সরান')} ${mediaName(music)}`}>×</button></li>}
            </ul>}
            {!media.length && <p className="hint">{T('Filmify uses animated title cards when you leave footage blank.', 'ফুটেজ না দিলে Filmify অ্যানিমেটেড টাইটেল কার্ড ব্যবহার করে।')}</p>}
            {media.length > 0 && <p className="hint">{T('Footage is placed in order. Review scenes to choose a different shot.', 'ফুটেজ পরপর বসে। অন্য শট বাছতে দৃশ্যগুলো দেখুন।')}</p>}

            <div className="content-switches">
              <label><input type="checkbox" checked={voiceOn} onChange={(event) => setVoiceOn(event.target.checked)} data-testid="content-voice" />{T('Narration', 'ন্যারেশন')}</label>
              <label><input type="checkbox" checked={captions} onChange={(event) => setCaptions(event.target.checked)} />{T('Captions', 'ক্যাপশন')}</label>
              <label><input type="checkbox" checked={useMusic} onChange={(event) => setUseMusic(event.target.checked)} />{T('Music', 'মিউজিক')}</label>
            </div>
            {voiceOn && ai && <VoicePicker key={scriptLang} ai={ai} engine={engine} setEngine={setEngine} voice={voice} setVoice={setVoice} preferBangla={scriptLang === 'bn'} />}
            {voiceOn && engine && <p className="hint">{T('Cloud voices may use provider credits. My Voices uses the selected voice’s engine.', 'ক্লাউড ভয়েসে প্রোভাইডার ক্রেডিট লাগতে পারে। My Voices বাছা ভয়েসের ইঞ্জিন ব্যবহার করে।')}</p>}
            <p className="hint">{T('Preset assembly and built-in voices use zero model tokens.', 'প্রিসেট দিয়ে ভিডিও তৈরি ও বিল্ট-ইন ভয়েসে মডেল টোকেন লাগে না।')}</p>
          </fieldset>

          {storyboard.scenes.length > 0 && <details className="content-opening-list" data-testid="content-opening">
            <summary>{t('hooks.opening')}</summary>
            <div className="hook-composer">
              <p className="hint">{t('hooks.openingHelp')}</p>
              <label className="hook-field"><span>{t('desk.headline')}</span>
                <input data-testid="content-opening-title" value={openingText} maxLength={120} disabled={!!busy}
                  placeholder={plan.scenes[0].headline} onChange={(e) => setOpeningText(e.target.value)} />
              </label>
              <HookComposer key={genre.id} topic={title.trim() || plan.scenes[0].headline} detail={plan.scenes[0].headline}
                language={scriptLang} initialGoal={genre.id === 'howto' ? 'teach' : genre.id === 'storytelling' ? 'story' : 'all'}
                testId="content-hook" active={openingText} choose={setOpeningText} />
            </div>
          </details>}
          {storyboard.scenes.length > 0 && <details className="content-scene-list">
            <summary>{T('Review scenes', 'দৃশ্যগুলো দেখুন')} ({storyboard.scenes.length})</summary>
            <ol>{storyboard.scenes.map((scene, i) => (
              <li key={sceneKey(i)}>
                <strong>{scene.headline}</strong>
                <p>{scene.voice}</p>
                {media.length > 0 && <label>{T('Footage', 'ফুটেজ')}
                  <select value={scene.imageIndex == null ? '' : media[scene.imageIndex].id} disabled={!!busy}
                    onChange={(event) => setFootageChoices((choices) => ({ ...choices, [sceneKey(i)]: event.target.value }))}>
                    <option value="">{T('Title card only', 'শুধু টাইটেল কার্ড')}</option>
                    {media.map((item) => <option key={item.id} value={item.id}>{mediaName(item)}</option>)}
                  </select>
                </label>}
              </li>
            ))}</ol>
          </details>}
          {wordCount > 0 && wordCount < seconds * 1.1 && <p className="hint">{T('For more screen time, add a concrete example, a detail the audience can picture, or footage that shows the result.', 'ভিডিও বড় করতে বাস্তব উদাহরণ, দর্শক কল্পনা করতে পারেন এমন ডিটেইল অথবা ফলাফল দেখায় এমন ফুটেজ যোগ করুন।')}</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {busy === 'video' && <progress value={progress} max={1} aria-label={T('Building video', 'ভিডিও তৈরি হচ্ছে')} />}
          <div className="content-submit">
            <button type="button" className="primary big" disabled={!!busy || picking || !storyboard.scenes.length || (voiceOn && (!ai || !usableVoice))}
              onClick={() => void create()} data-testid="content-create">
              {busy ? T('Working…', 'কাজ চলছে…') : T('Generate & open in Editor', 'ভিডিও বানিয়ে এডিটরে খুলুন')}
            </button>
            {busy && <button type="button" disabled={cancelling} onClick={() => { operation.current?.abort(); setCancelling(true) }}>
              {cancelling ? T('Cancelling…', 'বাতিল হচ্ছে…') : T('Cancel', 'বাতিল')}
            </button>}
          </div>
        </section>
      </div>
    </div>
  )
}
