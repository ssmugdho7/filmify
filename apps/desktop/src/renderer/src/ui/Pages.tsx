import { useEffect, useRef, useState } from 'react'
import { probeMedia } from '@engine/media'
import { useEditor } from '../store'
import { addNarration, applyVoiceFX } from '../actions'
import { Icon } from './Icons'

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
  const take = useRef<AbortController | null>(null)
  useEffect(() => () => {
    take.current?.abort()
    stop.current()
  }, [])

  useEffect(() => {
    if (phase === 'idle') return
    useEditor.setState({ captureActive: true })
    return () => useEditor.setState({ captureActive: false })
  }, [phase])

  const start = async () => {
    if (take.current) return
    const controller = new AbortController()
    take.current = controller
    const { playhead: at, project } = useEditor.getState()
    const { signal } = controller
    setError(null)
    let stream: MediaStream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch (e) {
      if (!signal.aborted) setError(`${t('ux.micBlocked')} (${String((e as Error).message ?? e)})`)
      take.current = null
      return
    }
    const release = () => stream.getTracks().forEach((track) => track.stop())
    if (signal.aborted) { release(); return }
    signal.addEventListener('abort', release, { once: true })
    const mime = AUDIO_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
    const chunks: Blob[] = []
    let rec: MediaRecorder
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined) }
    catch (error) {
      release()
      take.current = null
      setError(String(error))
      return
    }
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    setPhase('countdown')
    for (let n = 3; n > 0; n--) {
      setCount(n)
      await new Promise((resolve) => setTimeout(resolve, 700))
      if (signal.aborted) return
    }
    const done = new Promise<void>((r) => { rec.onstop = () => r() })
    try { rec.start(500) } catch (error) {
      release()
      take.current = null
      setError(String(error))
      setPhase('idle')
      return
    }
    const began = performance.now()
    const tick = setInterval(() => setElapsed((performance.now() - began) / 1000), 200)
    setPhase('recording')
    // Play the video underneath, muted voice track excluded, so the voice can follow the picture.
    if (useEditor.getState().project === project && project.tracks.some((track) => track.clips.length)) {
      useEditor.getState().seek(at)
      useEditor.getState().setPlaying(true)
    }
    stop.current = async () => {
      stop.current = () => {}
      clearInterval(tick)
      useEditor.getState().setPlaying(false)
      if (!signal.aborted) setPhase('saving')
      if (rec.state !== 'inactive') rec.stop()
      await done
      release()
      try {
        if (signal.aborted || useEditor.getState().project !== project) return
        const blob = new Blob(chunks, { type: mime || 'audio/webm' })
        if (!blob.size) throw new Error(t('ux.nothingRecorded'))
        const path = await window.api.generatedPath(mime.includes('mp4') ? 'm4a' : 'webm')
        await window.api.writeBytes(path, new Uint8Array(await blob.arrayBuffer()))
        const dur = (await probeMedia(path))?.duration || (performance.now() - began) / 1000
        if (signal.aborted || useEditor.getState().project !== project) return
        const id = addNarration(path, dur, at)
        if (id && clean) await applyVoiceFX(id, { clean: true, normalize: true, effect: 'none' })
        if (!signal.aborted) onDone?.()
      } catch (e) {
        if (!signal.aborted) setError(String((e as Error).message ?? e))
      } finally {
        take.current = null
        if (!signal.aborted) setPhase('idle')
      }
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
