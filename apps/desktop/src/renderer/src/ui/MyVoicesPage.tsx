// My Voices: clone a voice (yours, or one you have written permission for) with ElevenLabs or a free engine on this
// computer, see what each engine's licence allows, check how clearly it speaks Bangla or English, and delete it.
import { useEffect, useState } from 'react'
import { isReady } from '@engine/ai'
import { canClone, checkSamples, ENGINES, engineInfo, newConsent, speaks, verdict, TEST_SENTENCES, type CloneEngine, type Consent, type EngineInfo, type MyVoice } from '@engine/clones'
import { mediaURL } from '@engine/media'
import { useEditor } from '../store'
import { checkClarity, createVoice, deleteVoice, listMyVoices, sampleSeconds, speakWith } from '../myVoices'
import { useAIState } from './AIDialogs'
import { Icon } from './Icons'

const LANGS = ['bn', 'en', 'hi', 'ar', 'es', 'fr', 'de', 'zh']

export function LicenseBadge({ engine }: { engine: CloneEngine }) {
  const t = useEditor((s) => s.t)
  const info = engineInfo(engine)
  return (
    <span className={`badge lic-${info.license}`} title={info.licenseName} data-testid={`badge-${info.license}`}>
      {t(`ux.mv.lic.${info.license}`)}
    </span>
  )
}

export function MyVoicesPage() {
  const t = useEditor((s) => s.t)
  const [voices, setVoices] = useState<MyVoice[] | null>(null)
  const [creating, setCreating] = useState(false)
  const reload = async () => setVoices(await listMyVoices())
  useEffect(() => { void reload() }, [])

  return (
    <div className="page my-voices" data-testid="my-voices">
      <header className="page-head">
        <h1><Icon name="clone" size={26} /> {t('ux.nav.myVoices')}</h1>
        {!creating && <button className="primary" onClick={() => setCreating(true)} data-testid="mv-new"><Icon name="plus" /> {t('ux.mv.new')}</button>}
      </header>
      <p className="page-intro">{t('ux.mv.intro')}</p>
      {creating && <NewVoiceForm onDone={async () => { setCreating(false); await reload() }} onCancel={() => setCreating(false)} />}
      {voices && voices.length === 0 && !creating && <p className="hint">{t('ux.mv.none')}</p>}
      <ul className="voice-list" data-testid="mv-list">
        {(voices ?? []).map((v) => <VoiceCard key={v.id} v={v} onChange={reload} />)}
      </ul>
      <section className="page-card mv-engines" aria-label={t('ux.mv.engines')}>
        <h1>{t('ux.mv.engines')}</h1>
        <table className="lic-table">
          <thead><tr><th>{t('ux.mv.engine')}</th><th>{t('ux.mv.where')}</th><th>{t('ux.mv.use')}</th><th>{t('ux.mv.bangla')}</th></tr></thead>
          <tbody>
            {ENGINES.map((e) => (
              <tr key={e.id}><td>{e.name}</td><td>{t(e.local ? 'ux.mv.local' : 'ux.mv.cloud')}</td><td><LicenseBadge engine={e.id} /> <span className="hint">{e.licenseName}</span></td><td>{e.bangla ? '✓' : '—'}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="hint">{t('ux.mv.licenseNote')}</p>
      </section>
    </div>
  )
}

function VoiceCard({ v, onChange }: { v: MyVoice; onChange: () => Promise<void> }) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const ai = useAIState()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [heard, setHeard] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const info = engineInfo(v.engine)
  const checkLang: 'bn' | 'en' = info.bangla && (v.language === 'bn' || lang === 'bn') ? 'bn' : 'en'
  const go = async (what: string, fn: () => Promise<void>) => {
    setBusy(what); setError(null)
    try { await fn() } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(null) }
  }
  const play = (path: string) => { void new Audio(mediaURL(path)).play() }
  const score = v.clarity
  return (
    <li className="voice-card" data-testid="mv-voice">
      <div className="vc-head">
        <strong>{v.name}</strong>
        <span className="hint">{info.name} · {v.language}</span>
        <LicenseBadge engine={v.engine} />
        {score && <span className={`badge clarity-${verdict(score.score)}`} data-testid="mv-clarity">{t('ux.mv.clarity')} {score.language.toUpperCase()}: {Math.round(score.score * 100)}%</span>}
      </div>
      <div className="pair">
        <button disabled={!!busy || !ai} onClick={() => go('play', async () => play(await speakWith(ai!, v, TEST_SENTENCES[checkLang])))} data-testid="mv-play">▶ {busy === 'play' ? t('common.working') : t('ux.mv.tryIt')}</button>
        <button disabled={!!busy || !ai} onClick={() => go('check', async () => { const r = await checkClarity(ai!, v, checkLang, (s) => setBusy(s)); setHeard(r.heard); await onChange() })} data-testid="mv-check">
          {busy === 'speak' ? t('ux.mv.speaking') : busy === 'listen' ? t('ux.mv.listening') : t(checkLang === 'bn' ? 'ux.mv.checkBn' : 'ux.mv.checkEn')}
        </button>
        {!confirm
          ? <button className="danger" disabled={!!busy} onClick={() => setConfirm(true)} data-testid="mv-delete">{t('ux.mv.delete')}</button>
          : <span className="confirm"><span>{t(v.engine === 'elevenLabs' ? 'ux.mv.deleteSureCloud' : 'ux.mv.deleteSure')}</span>
            <button className="danger" onClick={() => go('delete', async () => { await deleteVoice(v); await onChange() })} data-testid="mv-delete-yes">{t('ux.mv.deleteYes')}</button>
            <button onClick={() => setConfirm(false)}>{t('common.cancel')}</button></span>}
      </div>
      {heard !== null && <p className="hint" data-testid="mv-heard">{t('ux.mv.heard')}: “{heard}”</p>}
      {score && verdict(score.score) === 'poor' && <p className="hint">{t('ux.mv.poorTip')}</p>}
      {error && <p className="error">{error}</p>}
      <p className="hint small">{t('ux.mv.consented')} {v.consent.at.slice(0, 10)} · {t(v.consent.speaker === 'me' ? 'ux.mv.speakerMe' : 'ux.mv.speakerPermission')}</p>
    </li>
  )
}

const AUDIO_MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

function NewVoiceForm({ onDone, onCancel }: { onDone: () => Promise<void>; onCancel: () => void }) {
  const t = useEditor((s) => s.t), uiLang = useEditor((s) => s.lang)
  const ai = useAIState()
  const [name, setName] = useState('')
  const [engine, setEngine] = useState<CloneEngine | null>(null)
  const [language, setLanguage] = useState(uiLang === 'bn' ? 'bn' : 'en')
  const [samples, setSamples] = useState<{ path: string; seconds: number }[]>([])
  const [refText, setRefText] = useState('')
  const [speaker, setSpeaker] = useState<Consent['speaker']>('me')
  const [consented, setConsented] = useState(false)
  const [local, setLocal] = useState<{ uv: boolean; ready: Record<string, boolean> } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [recording, setRecording] = useState<null | { stop: () => void; began: number }>(null)
  const [now, setNow] = useState(0)

  useEffect(() => { void window.api.localVoiceStatus().then(setLocal) }, [])
  useEffect(() => window.api.onVoiceProgress((_e, line) => setProgress(line.slice(0, 160))), [])
  useEffect(() => { if (!recording) return; const id = setInterval(() => setNow(performance.now()), 200); return () => clearInterval(id) }, [recording])

  const elevenReady = !!ai && isReady(ai, 'elevenLabs')
  const available = (e: EngineInfo) => (e.local ? !!local?.uv && !!local.ready[e.id] : elevenReady)
  const check = engine ? checkSamples(engine, samples.map((s) => s.seconds)) : null
  const ok = !!engine && !!check && canClone(name, consented, check) && available(engineInfo(engine)) && speaks(engine, language)

  const addFiles = async () => {
    const files = (await window.api.openMedia()).filter((p) => /\.(wav|mp3|m4a|aac|ogg|webm|flac|mp4|mov)$/i.test(p))
    const secs = await sampleSeconds(files)
    setSamples((s) => [...s, ...files.map((path, i) => ({ path, seconds: secs[i] }))])
  }

  const record = async () => {
    setError(null)
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch (e) {
      setError(`${t('ux.micBlocked')} (${String((e as Error).message ?? e)})`); return
    }
    const mime = AUDIO_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
    const chunks: Blob[] = []
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    const done = new Promise<void>((r) => { rec.onstop = () => r() })
    rec.start(500)
    const began = performance.now()
    setNow(began)
    setRecording({
      began,
      stop: async () => {
        setRecording(null)
        rec.stop(); await done
        stream.getTracks().forEach((tr) => tr.stop())
        const path = await window.api.generatedPath(mime.includes('mp4') ? 'm4a' : 'webm')
        await window.api.writeBytes(path, new Uint8Array(await new Blob(chunks, { type: mime || 'audio/webm' }).arrayBuffer()))
        const [secs] = await sampleSeconds([path])
        setSamples((s) => [...s, { path, seconds: secs || (performance.now() - began) / 1000 }])
      }
    })
  }

  const setup = async (e: CloneEngine) => {
    setBusy('setup'); setError(null); setProgress('')
    try { await window.api.setupLocalVoice(e as never); setLocal(await window.api.localVoiceStatus()) } catch (err) { setError(String((err as Error).message ?? err)) } finally { setBusy(null) }
  }

  const clone = async () => {
    if (!engine || !ok) return
    setBusy('clone'); setError(null)
    try {
      await createVoice({ name, engine, language, consent: newConsent(speaker), samples: samples.map((s) => s.path), refText })
      await onDone()
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(null) }
  }

  const total = samples.reduce((a, s) => a + s.seconds, 0)
  return (
    <section className="page-card mv-form" aria-label={t('ux.mv.new')} data-testid="mv-form">
      <h1>{t('ux.mv.new')}</h1>
      <label className="row"><span>{t('ux.mv.name')}</span><input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('ux.mv.namePh')} data-testid="mv-name" /></label>

      <h3>1 · {t('ux.mv.chooseEngine')}</h3>
      <div className="engine-cards" role="radiogroup">
        {ENGINES.map((e) => (
          <div key={e.id} className={`engine-card ${engine === e.id ? 'on' : ''}`}>
            <button role="radio" aria-checked={engine === e.id} onClick={() => setEngine(e.id)} data-testid={`mv-engine-${e.id}`}>
              <strong>{e.name}</strong>
              <span className="badges"><LicenseBadge engine={e.id} />{e.bangla && <span className="badge">বাংলা</span>}<span className="badge">{t(e.local ? 'ux.mv.local' : 'ux.mv.cloud')}</span></span>
              <span className="hint">{t(`ux.mv.about.${e.id}`)}</span>
            </button>
            {e.local && local && !local.uv && <p className="hint">{t('ux.mv.needUv')} <a href="https://docs.astral.sh/uv/getting-started/installation/" target="_blank" rel="noreferrer">docs.astral.sh/uv</a></p>}
            {e.local && local?.uv && !local.ready[e.id] && (
              <button disabled={!!busy} onClick={() => void setup(e.id)} data-testid={`mv-setup-${e.id}`}>{busy === 'setup' ? t('ux.mv.settingUp') : t('ux.mv.setup')}</button>
            )}
            {!e.local && !elevenReady && <p className="hint">{t('ux.mv.needKey')}</p>}
          </div>
        ))}
      </div>
      {busy === 'setup' && <p className="hint mono" data-testid="mv-progress">{progress || '…'}</p>}

      <h3>2 · {t('ux.mv.language')}</h3>
      <div className="chips">
        {LANGS.map((l) => <button key={l} className={language === l ? 'on' : ''} onClick={() => setLanguage(l)} data-testid={`mv-lang-${l}`}>{l === 'bn' ? 'বাংলা' : l.toUpperCase()}</button>)}
      </div>
      {engine && !speaks(engine, language) && <p className="error">{t('ux.mv.noLang')}</p>}
      {engine === 'omnivoice' && <p className="hint">{t('ux.mv.personalWarn')}</p>}

      <h3>3 · {t('ux.mv.samples')}</h3>
      <p className="hint">{t(engine && engineInfo(engine).local ? 'ux.mv.samplesLocal' : 'ux.mv.samplesCloud')}</p>
      <blockquote className="read-aloud" data-testid="mv-read">{readAloud(language)}</blockquote>
      <div className="pair">
        {!recording
          ? <button className="rec" onClick={() => void record()} data-testid="mv-record"><Icon name="record" /> {t('ux.mv.record')}</button>
          : <button className="primary" onClick={() => recording.stop()} data-testid="mv-stop">■ {t('record.stop')} · {((now - recording.began) / 1000).toFixed(1)} s</button>}
        <button onClick={() => void addFiles()} data-testid="mv-add-files">{t('ux.mv.addFiles')}</button>
      </div>
      {samples.length > 0 && (
        <ul className="sample-list" data-testid="mv-samples">
          {samples.map((s, i) => (
            <li key={s.path}><button className="mini" onClick={() => void new Audio(mediaURL(s.path)).play()}>▶</button> {s.path.split(/[\\/]/).pop()} · {s.seconds.toFixed(1)} s
              <button className="link" onClick={() => setSamples((x) => x.filter((_, j) => j !== i))}>{t('ux.mv.remove')}</button></li>
          ))}
        </ul>
      )}
      {engine && samples.length > 0 && check && (
        <p className={check.ok ? (check.short ? 'hint warn' : 'hint ok') : 'error'} data-testid="mv-sample-check">
          {t('ux.mv.total')} {total.toFixed(1)} s · {!check.ok ? t(`ux.mv.problem.${check.problem}`).replace('%d', String(engineInfo(engine).minSeconds)) : check.short ? t('ux.mv.short').replace('%d', String(engineInfo(engine).goodSeconds)) : t('ux.mv.enough')}
        </p>
      )}
      {engine && engineInfo(engine).local && (
        <label className="row"><span>{t('ux.mv.refText')}</span><input type="text" value={refText} onChange={(e) => setRefText(e.target.value)} placeholder={t('ux.mv.refTextPh')} /></label>
      )}

      <h3>4 · {t('ux.mv.consent')}</h3>
      <div className="chips" role="radiogroup">
        <button role="radio" aria-checked={speaker === 'me'} className={speaker === 'me' ? 'on' : ''} onClick={() => setSpeaker('me')}>{t('ux.mv.speakerMe')}</button>
        <button role="radio" aria-checked={speaker === 'permission'} className={speaker === 'permission' ? 'on' : ''} onClick={() => setSpeaker('permission')}>{t('ux.mv.speakerPermission')}</button>
      </div>
      <label className="inline consent"><input type="checkbox" checked={consented} onChange={(e) => setConsented(e.target.checked)} data-testid="mv-consent" /> {t(speaker === 'me' ? 'ux.mv.consentMe' : 'ux.mv.consentOther')}</label>

      {busy === 'clone' && <progress />}
      {error && <p className="error" data-testid="mv-error">{error}</p>}
      <div className="buttons">
        <button onClick={onCancel}>{t('common.cancel')}</button>
        <button className="primary" disabled={!ok || !!busy} onClick={() => void clone()} data-testid="mv-clone">{busy === 'clone' ? t('common.working') : t('ux.mv.clone')}</button>
      </div>
      {!ok && <p className="hint" data-testid="mv-why">{whyNot(t, { name, engine, consented, check, available: engine ? available(engineInfo(engine)) : false, speaks: engine ? speaks(engine, language) : true })}</p>}
    </section>
  )
}

/** What to read aloud while recording a sample: varied sounds, about 30 seconds at a calm pace. */
function readAloud(language: string): string {
  return language === 'bn'
    ? 'আজ আমরা খুব সহজে একটি সুন্দর ভিডিও বানানো শিখব। প্রথমে ছবি আর ভিডিও যোগ করুন, তারপর লেখা, গান আর ক্যাপশন দিন। ছোট ছোট ধাপে কাজ করলে যে কেউ পারবে। চলুন শুরু করি!'
    : 'Today we will learn how to make a beautiful video in a few easy steps. First add your photos and clips, then the words, music and captions. Take it one small step at a time and anyone can do it. Let’s get started!'
}

function whyNot(t: (k: string) => string, s: { name: string; engine: CloneEngine | null; consented: boolean; check: ReturnType<typeof checkSamples> | null; available: boolean; speaks: boolean }): string {
  if (!s.name.trim()) return t('ux.mv.why.name')
  if (!s.engine) return t('ux.mv.why.engine')
  if (!s.available) return t('ux.mv.why.engineReady')
  if (!s.speaks) return t('ux.mv.noLang')
  if (!s.check || !s.check.ok) return t('ux.mv.why.samples')
  if (!s.consented) return t('ux.mv.why.consent')
  return ''
}

