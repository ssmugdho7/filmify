// The left navigation and the pages that are not the editor: Record, Captions, Voice, Music Video, Brand Kit and
// Settings are full pages (the same forms the editor opens), and each one hands its result to the Editor.
import { lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Page } from '@engine/intents'
import { mediaContent, newClip, pathToFileURL, uuid } from '@engine/model'
import { probeMedia } from '@engine/media'
import { voiceTrack } from '@engine/scriptToVideo'
import { useEditor } from '../store'
import { applyVoiceFX, importToTimeline } from '../actions'
import { AsPage, VoiceDialog } from './AIDialogs'
import { CaptionDialog } from './CaptionDialog'
const MusicVideoDialog = lazy(() => import('./MusicVideoDialog').then((module) => ({ default: module.MusicVideoDialog })))
import { BrandDialog } from './BrandDialog'
import { SettingsDialog } from './SettingsDialog'
import { ModulesPanel } from './ModulesPanel'
import { moduleEnabled, useModules } from '../modules'
import { Icon } from './Icons'
import { ResetTips } from './Tour'

const NAV: { page: Page; icon: string; key: string }[] = [
  { page: 'home', icon: 'home', key: 'ux.nav.home' },
  { page: 'content', icon: 'play', key: 'ux.nav.content' },
  { page: 'ad', icon: 'megaphone', key: 'ux.nav.ad' },
  { page: 'editor', icon: 'scissors', key: 'ux.nav.editor' },
  { page: 'record', icon: 'screen', key: 'ux.nav.record' },
  { page: 'captions', icon: 'cc', key: 'ux.nav.captions' },
  { page: 'voice', icon: 'mic', key: 'ux.nav.voice' },
  { page: 'myVoices', icon: 'clone', key: 'ux.nav.myVoices' },
  { page: 'music', icon: 'music', key: 'ux.nav.music' },
  { page: 'brand', icon: 'palette', key: 'ux.nav.brand' },
  { page: 'learn', icon: 'help', key: 'ux.nav.learn' }
]

export function Nav({ inactive = false }: { inactive?: boolean }) {
  const page = useEditor((s) => s.page), t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const disabled = useModules((s) => s.disabled)
  const go = (p: Page) => useEditor.getState().setPage(p)
  const item = (p: Page, icon: string, key: string) => (
    <button key={p} className={page === p ? 'on' : ''} onClick={() => go(p)} aria-current={page === p ? 'page' : undefined} data-testid={p === 'record' ? 'tool-record' : `nav-${p}`}>
      <Icon name={icon} /><span>{t(key)}</span>
    </button>
  )
  return (
    <nav className="nav" aria-label={t('ux.nav')} inert={inactive}>
      <div className="nav-brand" title={t('app.name')}>F</div>
      {NAV.filter((n) => moduleEnabled(n.page, disabled)).map((n) => item(n.page, n.icon, n.key))}
      <div className="spacer" />
      {item('settings', 'gear', 'ux.nav.settings')}
      <button className="lang" onClick={() => useEditor.getState().setLang(lang === 'en' ? 'bn' : 'en')} title={t('common.language')}>
        <span className="lang-mark">{lang === 'en' ? 'বাং' : 'EN'}</span><span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
      </button>
    </nav>
  )
}

/** Where a page's form goes when it is done: the editor if there is something to edit, otherwise home. */
const finished = () => {
  const s = useEditor.getState()
  s.setPage(s.project.tracks.some((tr) => tr.clips.length) || s.project.captions.length ? 'editor' : 'home')
}

function PageFrame({ children, intro }: { children: ReactNode; intro?: string }) {
  return (
    <div className="page">
      {intro && <p className="page-intro">{intro}</p>}
      <AsPage.Provider value={true}>{children}</AsPage.Provider>
    </div>
  )
}

export function MusicPage() {
  const t = useEditor((s) => s.t)
  return <PageFrame intro={t('ux.intro.music')}><MusicVideoDialog onClose={finished} /></PageFrame>
}

export function BrandPage() {
  const t = useEditor((s) => s.t)
  return <PageFrame intro={t('ux.intro.brand')}><BrandDialog onClose={() => useEditor.getState().setPage('home')} /></PageFrame>
}

export function SettingsPage() {
  return <PageFrame><div className="page-columns"><div className="settings-stack"><ModulesPanel /><ResetTips /></div><SettingsDialog onClose={() => useEditor.getState().setPage('home')} /></div></PageFrame>
}

export function CaptionsPage() {
  const t = useEditor((s) => s.t)
  const hasSound = useEditor((s) => s.project.tracks.some((tr) => tr.kind !== 'caption' && tr.clips.some((c) => 'media' in c.content)))
  if (!hasSound) return (
    <PageFrame intro={t('ux.intro.captions')}>
      <EmptyState icon="cc" title={t('ux.empty.captions')} action={t('ux.addVideo')} onAction={() => void importToTimeline()} testid="captions-import" />
    </PageFrame>
  )
  return <PageFrame intro={t('ux.intro.captions')}><CaptionDialog onClose={finished} /></PageFrame>
}

export function VoicePage() {
  const t = useEditor((s) => s.t)
  return (
    <PageFrame intro={t('ux.intro.voice')}>
      <div className="page-columns">
        <VoiceDialog onClose={finished} />
        <section className="page-card" aria-label={t('ux.recordVoice')}>
          <h1>{t('ux.recordVoice')}</h1>
          <VoiceRecorder onDone={finished} />
        </section>
      </div>
    </PageFrame>
  )
}

export function EmptyState({ icon, title, action, onAction, testid }: { icon: string; title: string; action?: string; onAction?: () => void; testid?: string }) {
  return (
    <div className="empty-state">
      <Icon name={icon} size={44} />
      <p>{title}</p>
      {action && <button className="primary big" onClick={onAction} data-testid={testid}>{action}</button>}
    </div>
  )
}

const AUDIO_MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

/**
 * Record a voice-over at the playhead: 3-2-1, the video plays while you speak (so you can talk over it), Stop puts
 * the recording on the Voice track, cleaned up (noise and loudness) if that box is ticked.
 */
export function VoiceRecorder({ onDone }: { onDone?: () => void }) {
  const t = useEditor((s) => s.t)
  const [phase, setPhase] = useState<'idle' | 'countdown' | 'recording' | 'saving'>('idle')
  const [count, setCount] = useState(3)
  const [elapsed, setElapsed] = useState(0)
  const [clean, setClean] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const stop = useRef<() => void>(() => {})
  useEffect(() => () => stop.current(), [])

  const start = async () => {
    setError(null)
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch (e) {
      setError(`${t('ux.micBlocked')} (${String((e as Error).message ?? e)})`); return
    }
    const mime = AUDIO_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    const at = useEditor.getState().playhead
    setPhase('countdown')
    for (let n = 3; n > 0; n--) { setCount(n); await new Promise((r) => setTimeout(r, 700)) }
    const done = new Promise<void>((r) => { rec.onstop = () => r() })
    rec.start(500)
    const began = performance.now()
    const tick = setInterval(() => setElapsed((performance.now() - began) / 1000), 200)
    setPhase('recording')
    // Play the video underneath, muted voice track excluded, so the voice can follow the picture.
    if (useEditor.getState().project.tracks.some((tr) => tr.clips.length)) useEditor.getState().setPlaying(true)
    stop.current = async () => {
      stop.current = () => {}
      clearInterval(tick)
      useEditor.getState().setPlaying(false)
      setPhase('saving')
      rec.stop(); await done
      stream.getTracks().forEach((tr) => tr.stop())
      try {
        const blob = new Blob(chunks, { type: mime || 'audio/webm' })
        if (!blob.size) throw new Error(t('ux.nothingRecorded'))
        const path = await window.api.generatedPath(mime.includes('mp4') ? 'm4a' : 'webm')
        await window.api.writeBytes(path, new Uint8Array(await blob.arrayBuffer()))
        const dur = (await probeMedia(path))?.duration || (performance.now() - began) / 1000
        const item = { id: uuid(), url: pathToFileURL(path), kind: 'audio' as const, duration: dur }
        const clip = newClip(mediaContent(item.id), at, dur)
        useEditor.getState().edit((p) => {
          p.media.push(item)
          voiceTrack(p).clips.push(clip)
          if (p.duckLevel === undefined && p.tracks.some((tr) => tr.name === 'Music' && tr.clips.length)) p.duckLevel = 0.25
        })
        useEditor.setState({ selectedId: clip.id })
        if (clean) await applyVoiceFX(clip.id, { clean: true, normalize: true, effect: 'none' })
        setPhase('idle')
        onDone?.()
      } catch (e) { setError(String((e as Error).message ?? e)); setPhase('idle') }
    }
  }

  return (
    <div className="voice-recorder">
      {phase === 'idle' && (
        <>
          <label className="inline"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} /> {t('ux.autoClean')}</label>
          <button className="primary big rec" onClick={() => void start()} data-testid="voice-record"><Icon name="record" /> {t('ux.recordAtPlayhead')}</button>
          <p className="hint">{t('ux.recordVoiceHint')}</p>
        </>
      )}
      {phase === 'countdown' && <div className="countdown small">{count}</div>}
      {phase === 'recording' && (
        <div className="recording">
          <span className="dot" /> {elapsed.toFixed(1)} s
          <button className="primary" onClick={() => stop.current()} data-testid="voice-stop">{t('record.stop')}</button>
        </div>
      )}
      {phase === 'saving' && <progress />}
      {error && <p className="error">{error}</p>}
    </div>
  )
}
