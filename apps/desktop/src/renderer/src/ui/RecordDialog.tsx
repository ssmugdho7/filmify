// Screen Record: pick a screen or window, optional microphone (and system sound on Windows), 3-2-1, record.
// Stop with the Stop button or Ctrl/⌘ + Shift + 9 from anywhere. The recording lands on the timeline with the cursor
// path and clicks, so highlight, ripple, spotlight and auto-zoom can be added afterwards (Inspector › Cursor effects).
import { useEffect, useRef, useState } from 'react'
import { useEditor } from '../store'
import { Modal } from './AIDialogs'

type Source = { id: string; name: string; displayId: string; thumbnail: string }
const MIMES = ['video/mp4;codecs=avc1,opus', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
const isMac = navigator.platform.toLowerCase().includes('mac')

export function RecordDialog({ onClose }: { onClose: () => void }) {
  const t = useEditor((s) => s.t)
  const [sources, setSources] = useState<Source[]>([])
  const [access, setAccess] = useState('granted')
  const [picked, setPicked] = useState<string | null>(null)
  const [mic, setMic] = useState(true)
  const [system, setSystem] = useState(!isMac)
  const [phase, setPhase] = useState<'pick' | 'countdown' | 'recording' | 'saving'>('pick')
  const [count, setCount] = useState(3)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const stopRef = useRef<() => void>(() => {})

  useEffect(() => {
    window.api.recordAccess().then(setAccess).catch(() => {})
    window.api.recordSources().then((list) => { setSources(list); setPicked(list[0]?.id ?? null) }).catch((e) => setError(String(e.message ?? e)))
    return window.api.onRecordStop(() => stopRef.current())
  }, [])

  const start = async () => {
    const source = sources.find((s) => s.id === picked)
    if (!source) return
    setError(null)
    const streams: MediaStream[] = []
    try {
      await window.api.recordChoose(source.id)
      const screen = (await window.api.recordFake()) ? fakeScreen() : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: system && !isMac })
      streams.push(screen)
      const tracks: MediaStreamTrack[] = [...screen.getVideoTracks()]
      // Microphone and system sound are mixed into one audio track.
      const audioIn: MediaStream[] = []
      if (screen.getAudioTracks().length) audioIn.push(new MediaStream(screen.getAudioTracks()))
      if (mic) { const m = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); streams.push(m); audioIn.push(m) }
      let ctx: AudioContext | null = null
      if (audioIn.length === 1) tracks.push(...audioIn[0].getAudioTracks())
      else if (audioIn.length > 1) {
        ctx = new AudioContext()
        const dest = ctx.createMediaStreamDestination()
        for (const s of audioIn) ctx.createMediaStreamSource(s).connect(dest)
        tracks.push(...dest.stream.getAudioTracks())
      }
      const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? ''
      const ext = mime.includes('mp4') ? 'mp4' : 'webm'
      const path = await window.api.recordPath(ext)
      const file = await window.api.fileOpen(path)
      let position = 0
      let writing = Promise.resolve()
      const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: mime || undefined, videoBitsPerSecond: 12_000_000 })
      recorder.ondataavailable = (e) => {
        if (!e.data.size) return
        writing = writing.then(async () => { const bytes = new Uint8Array(await e.data.arrayBuffer()); await window.api.fileWrite(file, position, bytes); position += bytes.length })
      }

      setPhase('countdown')
      for (let n = 3; n > 0; n--) { setCount(n); await new Promise((r) => setTimeout(r, 1000)) }
      const finished = new Promise<void>((r) => { recorder.onstop = () => r() })
      recorder.start(1000)
      await window.api.recordStart(source.id.startsWith('screen:') ? source.displayId : '')
      const began = performance.now()
      const tick = setInterval(() => setElapsed((performance.now() - began) / 1000), 250)
      setPhase('recording')
      if (source.id.startsWith('screen:') && source.id !== 'screen:fake') void window.api.minimize()

      stopRef.current = async () => {
        stopRef.current = () => {}
        clearInterval(tick)
        setPhase('saving')
        recorder.stop()
        await finished
        const cursor = await window.api.recordStop()
        await writing
        await window.api.fileClose(file)
        if (position === 0) { setError(t('desk.recordEmpty')); setPhase('pick'); return }
        for (const s of streams) s.getTracks().forEach((tr) => tr.stop())
        await ctx?.close()
        const s = useEditor.getState()
        const [item] = await s.importFiles([path])
        if (!item) { setError(t('common.error')); setPhase('pick'); return }
        s.edit((p) => {
          const m = p.media.find((x) => x.id === item.id)
          if (m && cursor) m.cursor = { samples: cursor.samples, clicks: cursor.clicks }
        })
        const added = useEditor.getState().project.media.find((x) => x.id === item.id)!
        s.addMediaToTimeline(added, s.playhead)
        if (cursor) {
          const id = useEditor.getState().selectedId!
          s.updateClip(id, (c) => ({ ...c, cursorFX: { highlight: 'ring', highlightColor: { r: 1, g: 0.85, b: 0.1, a: 0.85 }, click: 'ripple', autoZoom: true, zoomAmount: 1.8 } }))
        }
        onClose()
      }
    } catch (e) {
      for (const s of streams) s.getTracks().forEach((tr) => tr.stop())
      await window.api.recordStop().catch(() => null)
      setPhase('pick')
      setError(String((e as Error).message ?? e))
    }
  }

  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  const screens = sources.filter((s) => s.id.startsWith('screen:')), windows = sources.filter((s) => !s.id.startsWith('screen:'))
  const grid = (list: Source[]) => (
    <div className="source-grid">
      {list.map((s) => (
        <button key={s.id} className={s.id === picked ? 'on' : ''} onClick={() => setPicked(s.id)} title={s.name}>
          <img src={s.thumbnail} alt="" /><span>{s.name}</span>
        </button>
      ))}
    </div>
  )

  return (
    <Modal title={t('tool.record')} onClose={phase === 'pick' ? onClose : () => {}} wide>
      {phase === 'pick' && (
        <>
          {isMac && (access !== 'granted' || (sources.length > 0 && screens.length === 0)) && <p className="error">{t('desk.screenPermission')}</p>}
          <h3>{t('record.screen')}</h3>
          {grid(screens)}
          {windows.length > 0 && <><h3>{t('record.window')}</h3>{grid(windows)}</>}
          <div className="pair">
            <label className="inline"><input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} /> {t('record.mic')}</label>
            {!isMac && <label className="inline"><input type="checkbox" checked={system} onChange={(e) => setSystem(e.target.checked)} /> {t('record.system')}</label>}
          </div>
          <p className="hint">{t('record.cursorNote')} {t('desk.stopShortcut')}</p>
        </>
      )}
      {phase === 'countdown' && <div className="countdown">{count}</div>}
      {phase === 'recording' && (
        <div className="recording"><span className="dot" /> {mmss(elapsed)} <span className="hint">{t('desk.stopShortcut')}</span></div>
      )}
      {phase === 'saving' && <progress />}
      {error && <p className="error">{error}</p>}
      <div className="buttons">
        {phase === 'pick' && <button onClick={onClose}>{t('common.cancel')}</button>}
        {phase === 'pick' && <button className="primary" disabled={!picked} onClick={start} data-testid="record-start">{t('record.start')}</button>}
        {phase === 'recording' && <button className="primary" onClick={() => stopRef.current()} data-testid="record-stop">{t('record.stop')}</button>}
      </div>
    </Modal>
  )
}

/** Test mode: a moving square on a 1280×720 canvas instead of the real screen. */
function fakeScreen(): MediaStream {
  const c = document.createElement('canvas'); c.width = 1280; c.height = 720
  const g = c.getContext('2d')!
  const began = performance.now()
  const draw = () => {
    if (!c.isConnected && performance.now() - began > 60_000) return
    const t = (performance.now() - began) / 1000
    g.fillStyle = '#1a3d8f'; g.fillRect(0, 0, 1280, 720)
    g.fillStyle = '#ffcc00'; g.fillRect(200 + (t * 300) % 800, 300, 120, 120)
    requestAnimationFrame(draw)
  }
  draw()
  return c.captureStream(30)
}
