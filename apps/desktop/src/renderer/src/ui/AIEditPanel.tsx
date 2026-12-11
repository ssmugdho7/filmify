import { useEffect, useRef, useState } from 'react'
import { textModel, type ReferenceImage } from '@engine/ai'
import { requestEdits, type EditContext, type EditPlan } from '@engine/aiEdits'
import { contentKind, contentValue, type Project } from '@engine/model'
import { cancelTranscription, transcribe } from '@engine/transcribe'
import { useAI } from '../aiState'
import { clipLabel, findClip, useEditor } from '../store'
import { TokenSaverControl } from './TokenSaverControl'

function FileButton({ label, accept, disabled, onFile }: { label: string; accept: string; disabled: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return <>
    <button type="button" disabled={disabled} onClick={() => input.current?.click()}>{label}</button>
    <input ref={input} type="file" accept={accept} aria-label={label} hidden onChange={(e) => {
      const file = e.currentTarget.files?.[0]
      e.currentTarget.value = ''
      if (file) onFile(file)
    }} />
  </>
}

async function resizeImage(file: File, maxSide: number): Promise<ReferenceImage> {
  if (file.size > 12_000_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPEG, PNG or WebP under 12 MB.')
  const image = await createImageBitmap(file)
  try {
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d', { alpha: false })!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.82).split(',')[1] }
  } finally { image.close() }
}

async function voiceSamples(file: Blob): Promise<Float32Array> {
  if (!file.size || file.size > 12_000_000) throw new Error('Choose a voice note under 12 MB.')
  const decoder = new OfflineAudioContext(1, 1, 16_000)
  const audio = await decoder.decodeAudioData(await file.arrayBuffer())
  if (audio.duration > 60) throw new Error('Use a voice note of 60 seconds or less.')
  const context = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * 16_000)), 16_000)
  const source = context.createBufferSource()
  source.buffer = audio
  source.connect(context.destination)
  source.start()
  return (await context.startRendering()).getChannelData(0)
}

export function AIEditPanel() {
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const project = useEditor((s) => s.project)
  const ai = useAI((s) => s.state)
  const load = useAI((s) => s.load)
  const configured = ai && textModel(ai)
  const model = configured?.name ? configured : null
  const [prompt, setPrompt] = useState('')
  const [brief, setBrief] = useState<File | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [plan, setPlan] = useState<{ result: EditPlan; base: Project } | null>(null)
  const [busy, setBusy] = useState<'plan' | 'mic' | 'voice' | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [recording, setRecording] = useState(false)
  const mic = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const active = useRef(false)
  const listening = useRef(false)

  useEffect(() => {
    active.current = true
    void load().catch((e) => { if (active.current) setError(String(e)) })
    return () => {
      active.current = false
      clearTimeout(timer.current)
      const recorder = mic.current
      if (recorder && recorder.state !== 'inactive') recorder.stop()
      recorder?.stream.getTracks().forEach((track) => track.stop())
      if (listening.current) cancelTranscription()
    }
  }, [load])

  const reset = () => { setPlan(null); setError(''); setStatus('') }

  const dictate = async (file: Blob) => {
    reset()
    setBusy('voice')
    setStatus(t('aiEdit.listening'))
    try {
      const samples = await voiceSamples(file)
      if (!active.current) return
      listening.current = true
      const words = await transcribe(samples, null, 'fast', (progress) => {
        if (progress.type === 'download') setStatus(t('desk.downloadingModel'))
      })
      const text = words.map((word) => word.text.trim()).filter(Boolean).join(' ')
      if (!text) throw new Error(t('desk.noSpeech'))
      setPrompt((current) => [current, text].filter(Boolean).join('\n').slice(0, 4000))
      setStatus(t('aiEdit.voiceReady'))
    } catch (e) {
      if (active.current) { setError(String(e)); setStatus('') }
    } finally {
      listening.current = false
      if (active.current) setBusy(null)
    }
  }

  const record = async () => {
    reset()
    setBusy('mic')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!active.current) { stream.getTracks().forEach((track) => track.stop()); return }
      const recorder = new MediaRecorder(stream)
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      recorder.onstop = () => {
        clearTimeout(timer.current)
        recorder.stream.getTracks().forEach((track) => track.stop())
        mic.current = null
        if (!active.current) return
        setRecording(false)
        void dictate(new Blob(chunks, { type: recorder.mimeType }))
      }
      mic.current = recorder
      recorder.start()
      setRecording(true)
      timer.current = setTimeout(() => { if (recorder.state === 'recording') recorder.stop() }, 30_000)
    } catch {
      stream?.getTracks().forEach((track) => track.stop())
      if (active.current) setError(t('ux.micBlocked'))
    } finally {
      if (active.current) setBusy(null)
    }
  }

  const generate = async () => {
    if (!model || busy || recording) return
    const state = useEditor.getState()
    const limit = model.tokenSaver ? 20 : 60
    const candidates = state.project.tracks.flatMap((track) => track.clips.map((clip) => {
      const kind = contentKind(clip.content)
      const item = kind === 'media' ? state.project.media.find((media) => media.id === contentValue(clip.content, 'media')) : undefined
      return { id: clip.id, label: clipLabel(state.project, clip, t).slice(0, 100), start: clip.start, length: clip.duration, kind: item?.kind ?? kind }
    }))
    const selected = candidates.find((clip) => clip.id === state.selectedId)
    const priority = [...candidates].sort((a, b) => Math.abs(a.start - state.playhead) - Math.abs(b.start - state.playhead))
    const clips = (selected ? [selected, ...priority.filter((clip) => clip !== selected)] : priority)
      .slice(0, limit).map((clip, i) => ({ ...clip, ref: i + 1 }))
    const ctx: EditContext = { project: state.project, clips, selected: selected ? 1 : null, playhead: state.playhead }
    reset()
    setBusy('plan')
    try {
      const maxBrief = model.tokenSaver ? 4000 : 12_000
      if (brief && !/\.(txt|md|csv)$/i.test(brief.name)) throw new Error(t('aiEdit.fileType'))
      if (brief && brief.size > maxBrief * 4) throw new Error(t('aiEdit.fileLarge'))
      const attachment = brief ? (await brief.text()).trim() : undefined
      if (brief && (!attachment || attachment.includes('\u0000'))) throw new Error(t('aiEdit.fileType'))
      if (attachment && attachment.length > maxBrief) throw new Error(t('aiEdit.fileLarge'))
      const reference = image ? await resizeImage(image, model.tokenSaver ? 640 : 1152) : undefined
      const result = await requestEdits(model, ctx, prompt.trim() || t('aiEdit.attachmentPrompt'), attachment, reference)
      if (active.current) setPlan({ result, base: ctx.project })
    } catch (e) {
      if (active.current) setError(String(e))
    } finally {
      if (active.current) setBusy(null)
    }
  }

  const apply = () => {
    const state = useEditor.getState()
    if (!plan || state.project !== plan.base || !plan.result.steps.length) return
    if (!state.edit(() => plan.result.project)) return
    const fresh = useEditor.getState()
    if (!findClip(fresh.project, fresh.selectedId)) fresh.select(null)
    fresh.seek(fresh.playhead)
    reset()
    setStatus(t('aiEdit.applied'))
  }

  const disabled = !!busy || recording
  return <div className="ai-edit" data-testid="ai-edit-panel">
    <label>
      <span>{t('aiEdit.instruction')}</span>
      <textarea rows={3} value={prompt} maxLength={4000} disabled={disabled}
        placeholder={t('aiEdit.example')} data-testid="ai-edit-prompt"
        onChange={(e) => { reset(); setPrompt(e.target.value) }} />
    </label>
    <div className="ai-edit-inputs" data-testid="ai-edit-inputs">
      <FileButton label={t('aiEdit.file')} accept=".txt,.md,.csv" disabled={disabled} onFile={(file) => { reset(); setBrief(file) }} />
      <FileButton label={t('aiEdit.image')} accept="image/jpeg,image/png,image/webp" disabled={disabled} onFile={(file) => { reset(); setImage(file) }} />
      <FileButton label={t('aiEdit.voiceFile')} accept="audio/*,.webm,.m4a" disabled={disabled} onFile={(file) => void dictate(file)} />
      <button type="button" disabled={!!busy} onClick={() => recording ? mic.current?.stop() : void record()}
        aria-pressed={recording} data-testid="ai-edit-mic">{t(recording ? 'aiEdit.stop' : 'aiEdit.record')}</button>
    </div>
    {brief && <button className="ai-edit-asset" disabled={disabled} onClick={() => { setBrief(null); reset() }}
      aria-label={`${t('aiEdit.removeFile')} ${brief.name}`}>{brief.name} ×</button>}
    {image && <button className="ai-edit-asset" disabled={disabled} onClick={() => { setImage(null); reset() }}
      aria-label={`${t('aiEdit.removeFile')} ${image.name}`}>{image.name} ×</button>}
    {recording && <p className="hint" role="status">{t('aiEdit.recording')}</p>}
    {status && <p role="status" className="hint">{status}</p>}
    {model ? <>
      <p className="hint">{t('aiEdit.send').replace('%s', model.name)}</p>
      <TokenSaverControl id="editor-token-saver" />
    </> : <button onClick={() => useEditor.setState({ aiSettingsOpen: true })} data-testid="ai-edit-setup">{t('aiEdit.setup')}</button>}
    <button className="primary" disabled={disabled || !model || !(prompt.trim() || brief || image)}
      onClick={() => void generate()} data-testid="ai-edit-generate">{t(busy === 'plan' ? 'common.working' : 'aiEdit.generate')}</button>
    {error && <p className="error" role="alert">{error}</p>}
    {plan && <section className="ai-edit-review" aria-label={t('aiEdit.review')} data-testid="ai-edit-review">
      {plan.result.message && <p lang={lang}>{plan.result.message}</p>}
      {plan.result.steps.length > 0 && <>
        <h3>{t('aiEdit.review')}</h3>
        <ol>{plan.result.steps.map((step, i) => <li key={i}>
          <strong>{t(`aiEdit.op.${step.operation}`)}</strong>
          {step.clip && <> · {step.clip.label}</>}
          {step.text && <> · {step.text}</>}
        </li>)}</ol>
        {project !== plan.base && <p className="hint">{t('aiEdit.stale')}</p>}
        <button className="primary" disabled={project !== plan.base} onClick={apply} data-testid="ai-edit-apply">{t('aiEdit.apply')}</button>
      </>}
      {!plan.result.steps.length && !plan.result.message && <p className="hint">{t('aiEdit.clarify')}</p>}
    </section>}
  </div>
}
