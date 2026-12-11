import { useEffect, useRef, useState } from 'react'
import { COURSES, coursePosition, courseTime, lessonPosition, type CourseLanguage } from '@engine/learn'
import { useEditor } from '../store'
import { Icon } from './Icons'
import './learn.css'

const GROUPS = {
  Start: ['Getting started', 'শুরু করুন'],
  Build: ['Build the edit', 'এডিট তৈরি'],
  Advanced: ['Advanced tools', 'উন্নত টুল'],
  Finish: ['Finish and publish', 'শেষ ও প্রকাশ']
}

const CONTENT = 'media://shared/learn/'
const LANGUAGE_KEY = 'filmify.learn.language'
type PlaybackRequest = { index: number; seconds: number; play: boolean }
const BEGIN: PlaybackRequest = { index: 0, seconds: 0, play: false }

export function LearnPage() {
  const bn = useEditor((s) => s.lang === 'bn')
  const l = (en: string, bangla: string) => bn ? bangla : en
  const [language, setLanguage] = useState<CourseLanguage>(() => {
    const saved = localStorage.getItem(LANGUAGE_KEY)
    return saved === 'en' || saved === 'bn' ? saved : bn ? 'bn' : 'en'
  })
  const { lessons, starts, duration } = COURSES[language]
  const title = (lesson: { title: string; bn: string }) => language === 'bn' ? lesson.bn : lesson.title
  const captionName = language === 'bn' ? 'বাংলা' : 'English'
  const lessonURL = language === 'bn' ? `${CONTENT}bn/` : CONTENT
  const player = useRef<HTMLVideoElement>(null)
  const track = useRef<TextTrack | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const request = useRef(BEGIN)
  const [index, setIndex] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [all, setAll] = useState(false)
  const [search, setSearch] = useState('')
  const [captions, setCaptions] = useState(false)
  const [error, setError] = useState(false)
  const lesson = lessons[index]
  const term = search.trim().toLowerCase()
  const results = lessons.filter((item, i) => {
    const variants = [COURSES.en.lessons[i], COURSES.bn.lessons[i]]
    return !term || [item.title, item.bn, ...variants.flatMap((variant) =>
      variant?.steps.flatMap((step) => [step.title, step.spoken]) ?? [])].join(' ').toLowerCase().includes(term)
  })
  const timelineTime = (starts[index] ?? 0) + seconds

  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  useEffect(() => {
    if (track.current) track.current.mode = captions ? 'showing' : 'hidden'
  }, [captions])

  const seek = (next: number, time: number, play: boolean) => {
    const v = player.current
    request.current = { index: next, seconds: time, play }
    setSeconds(time)
    if (next === index && v && v.readyState >= 1 && !error) {
      v.currentTime = Math.min(time, v.duration)
      if (play) void v.play().catch(() => undefined)
      else v.pause()
    } else {
      setError(false)
      v?.pause()
      setIndex(next)
      if (next === index && v?.error) v.load()
    }
  }
  const choose = (next: number) => { setAll(false); seek(next, 0, true) }
  const watchAll = () => { setAll(true); seek(0, 0, true) }
  const changeLanguage = (next: CourseLanguage) => {
    if (next === language) return
    const target = COURSES[next].lessons[index]
    if (!lesson || !target) return
    const time = lessonPosition(lesson, target, player.current?.currentTime ?? seconds)
    request.current = { index, seconds: time, play: player.current?.paused === false }
    player.current?.pause()
    localStorage.setItem(LANGUAGE_KEY, next)
    setSeconds(time)
    setError(false)
    setLanguage(next)
  }

  return <section className="learn" data-testid="learn-page">
    <header className="learn-bar">
      <button data-testid="learn-back" onClick={() => useEditor.getState().setPage('editor')}>
        <Icon name="back" size={16} /> {l('Back to editor', 'এডিটরে ফিরুন')}
      </button>
      <span><Icon name="play" size={19} /> {l('Filmify Learn', 'ফিল্মিফাই লার্ন')}</span>
    </header>
    <div className="learn-body">
      <section className="learn-main" aria-labelledby="learn-title">
        <div className="learn-intro">
          <div>
            <h1 id="learn-title" tabIndex={-1} ref={heading}>{l('Edit a YouTube video', 'একটি ইউটিউব ভিডিও সম্পাদনা করুন')}</h1>
            <p>{l('Take a coffee tutorial from raw footage to a finished video and a Short.', 'কাঁচা ফুটেজ থেকে একটি কফি টিউটোরিয়াল ও একটি শর্ট তৈরি করুন।')}</p>
          </div>
          <div className="learn-intro-actions">
            <label>
              <span>{l('Narration', 'ন্যারেশন')}</span>
              <select value={language} aria-label={l('Tutorial language', 'টিউটোরিয়ালের ভাষা')} data-testid="learn-language"
                onChange={(event) => changeLanguage(event.target.value === 'bn' ? 'bn' : 'en')}>
                <option value="en" lang="en">English</option><option value="bn" lang="bn">বাংলা</option>
              </select>
            </label>
            <button className="primary" onClick={watchAll} aria-pressed={all} data-testid="learn-watch-all">
              <Icon name="play" size={16} /> {l('Watch all', 'সবগুলো দেখুন')}
            </button>
          </div>
        </div>
        {!lesson ? <p role="alert">{l('The tutorial is unavailable.', 'টিউটোরিয়ালটি এখন পাওয়া যাচ্ছে না।')}</p> : <>
          <div className="learn-player">
            <video key={`${language}-${lesson.id}`} ref={player} controls playsInline preload="metadata" aria-label={title(lesson)}
              data-testid="learn-video" src={`${lessonURL}${lesson.id}.webm`} poster={`${lessonURL}${lesson.id}.jpg`}
              onLoadedMetadata={(event) => {
                const v = event.currentTarget
                if (player.current !== v) return
                if (track.current !== v.textTracks[0] || !track.current) {
                  track.current = v.addTextTrack('captions', captionName, language)
                  track.current.mode = captions ? 'showing' : 'hidden'
                  for (const step of lesson.steps) for (const c of step.captions) track.current.addCue(new VTTCue(c.start, c.end, c.text))
                }
                if (request.current.index !== index) return
                v.currentTime = Math.min(v.duration, request.current.seconds)
                if (request.current.play) void v.play().catch(() => undefined)
              }}
              onTimeUpdate={(event) => { if (request.current.index === index) setSeconds(event.currentTarget.currentTime) }}
              onEnded={() => { if (all && index + 1 < lessons.length) seek(index + 1, 0, true); else setAll(false) }}
              onError={() => setError(true)} />
            {error && <div className="learn-error" role="alert">
              <p>{l('This lesson could not play.', 'এই পাঠটি চালানো যায়নি।')}</p>
              <button onClick={() => seek(index, 0, true)}>{l('Retry', 'আবার চেষ্টা করুন')}</button>
            </div>}
          </div>
          <div className="learn-timeline">
            <div className="learn-track" style={{ gridTemplateColumns: lessons.map((item) => `${item.duration}fr`).join(' ') }}
              role="group" aria-label={l('Course chapter timeline', 'পাঠের টাইমলাইন')}>
              {lessons.map((item, i) => <button key={item.id} type="button" data-testid={`learn-marker-${item.id}`}
                aria-current={i === index ? 'true' : undefined} className={i < index ? 'seen' : undefined}
                title={`${courseTime(starts[i])} · ${title(item)}`} aria-label={`${courseTime(starts[i])} ${title(item)}`}
                style={i === index ? { backgroundImage: `linear-gradient(90deg, var(--accent) ${Math.min(100, seconds / item.duration * 100)}%, #496360 0)` } : undefined}
                onClick={() => seek(i, 0, true)} />)}
            </div>
            <label className="learn-scrubber">
              <span>{courseTime(timelineTime)} / {courseTime(duration)}</span>
              <input type="range" aria-label={l('Seek through the full course', 'পুরো কোর্সে সময় বেছে নিন')}
                data-testid="learn-seek" min={0} max={duration} step={0.1} value={Math.min(timelineTime, duration)}
                onChange={(event) => {
                  const next = coursePosition(event.currentTarget.valueAsNumber, language)
                  seek(next.index, next.seconds, player.current?.paused === false)
                }} />
            </label>
          </div>
          <div className="learn-lesson-head">
            <div><p className="learn-meta">{index + 1} / {lessons.length} · {courseTime(lesson.duration)}</p><h2 aria-live="polite" lang={language}>{title(lesson)}</h2></div>
            <div className="learn-actions">
              <button onClick={() => setCaptions(!captions)} aria-pressed={captions} title={`${captionName} · ${l('Captions', 'ক্যাপশন')}`}
                data-testid="learn-captions"><Icon name="cc" size={17} /> {captionName} CC</button>
              <button onClick={() => seek(index - 1, 0, true)} disabled={!index} aria-label={l('Previous lesson', 'আগের পাঠ')}><Icon name="back" size={17} /></button>
              <button onClick={() => seek(index + 1, 0, true)} disabled={index + 1 >= lessons.length} aria-label={l('Next lesson', 'পরের পাঠ')}><Icon name="next" size={17} /></button>
            </div>
          </div>
          {lesson.steps.some((step) => step.playbackStart !== undefined) && <div className="learn-exports" aria-label={l('Finished exports', 'সম্পূর্ণ ভিডিও')}>
            {lesson.steps.map(({ playbackStart, title }, i) => playbackStart === undefined ? null : <button key={title} type="button"
              data-testid={`learn-export-${i}`} onClick={() => seek(index, playbackStart, true)}>
              <Icon name="play" size={16} /> {title}
            </button>)}
          </div>}
          <details className="learn-transcript" lang={language}>
            <summary>{l('Transcript and lesson steps', 'ট্রান্সক্রিপ্ট ও পাঠের ধাপ')}</summary>
            <ol>
              {lesson.steps.map((step) => <li key={step.title}>
                <button onClick={() => seek(index, step.start, true)}>{courseTime(step.start)} · {step.title}</button>
                <p>{step.spoken}</p>
              </li>)}
            </ol>
          </details>
        </>}
      </section>
      <aside className="learn-lessons" aria-label={l('Lessons', 'পাঠসমূহ')}>
        <div className="learn-search">
          <h2>{l('Lessons', 'পাঠসমূহ')}</h2>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label={l('Search lessons', 'পাঠ খুঁজুন')}
            placeholder={l('Find a topic…', 'বিষয় খুঁজুন…')} data-testid="learn-search" />
        </div>
        <div className="learn-list" lang={language}>
          {Object.entries(GROUPS).map(([group, [en, bangla]]) => {
            const matches = results.filter((item) => item.group === group)
            return matches.length ? <section key={group}>
              <h3>{l(en, bangla)}</h3>
              {matches.map((item) => {
                const i = lessons.indexOf(item)
                return <button key={item.id} className="learn-chapter" aria-current={i === index ? 'true' : undefined}
                  onClick={() => choose(i)} data-testid={`learn-chapter-${item.id}`}>
                  <span className="learn-index">{i === index ? <Icon name="play" size={15} /> : String(i + 1).padStart(2, '0')}</span>
                  <span>{title(item)}</span>
                  <time>{courseTime(item.duration)}</time>
                </button>
              })}
            </section> : null
          })}
          {!results.length && <p className="hint">{l('No lessons match.', 'কোনো মিল পাওয়া যায়নি।')}</p>}
        </div>
      </aside>
    </div>
  </section>
}
