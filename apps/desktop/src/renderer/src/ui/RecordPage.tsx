import { useEffect, useRef, useState } from 'react'
import { DEFAULT_INK, type InkMark } from '@engine/ink'
import { mediaURL } from '@engine/media'
import { prepareCapture, writeRecording, type Capture, type CaptureMode } from '@engine/recording'
import { useEditor } from '../store'
import { Icon } from './Icons'
import { InkSurface, InkTools } from './InkTools'

type Source = Awaited<ReturnType<typeof window.api.recordSources>>[number]
type Cursor = Awaited<ReturnType<typeof window.api.recordStop>>
type Writer = Awaited<ReturnType<typeof writeRecording>>
type Phase = 'ready' | 'preparing' | 'countdown' | 'recording' | 'saving' | 'saved'
type Take = { path: string; mode: CaptureMode; cursor: Cursor; size?: { width: number; height: number } }

const MODES = [{ id: 'screen', icon: 'screen' }, { id: 'camera', icon: 'camera' }, { id: 'audio', icon: 'mic' }] as const
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export function RecordPage() {
  const t = useEditor((s) => s.t)
  const [mode, setMode] = useState<CaptureMode>('screen')
  const [sources, setSources] = useState<Source[]>([])
  const [sourceId, selectSource] = useState('')
  const [loading, setLoading] = useState(true)
  const [access, setAccess] = useState('granted')
  const [mic, setMic] = useState(true)
  const [system, setSystem] = useState(false)
  const [windowsAudio, setWindowsAudio] = useState(false)
  const [height, setHeight] = useState<720 | 1080>(1080)
  const [phase, setPhase] = useState<Phase>('ready')
  const [count, setCount] = useState(3)
  const [elapsed, setElapsed] = useState(0)
  const [level, setLevel] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<HTMLCanvasElement>()
  const [take, setTake] = useState<Take>()
  const [opening, setOpening] = useState(false)
  const [drawOpen, setDrawOpen] = useState(false)
  const [marks, setMarks] = useState<InkMark[]>([])
  const [ink, setInk] = useState(DEFAULT_INK)
  const host = useRef<HTMLDivElement>(null)
  const active = useRef<AbortController | null>(null)
  const live = useRef<{ capture: Capture; writer: Writer; display: boolean; hide: boolean; drawing: boolean; painted: boolean } | null>(null)
  const stop = useRef<() => void>(() => {})
  const mounted = useRef(false)
  const sourceVersion = useRef(0)
  const source = sources.find((entry) => entry.id === sourceId)

  const loadSources = async () => {
    const request = ++sourceVersion.current
    setLoading(true)
    try {
      const [list, status] = await Promise.all([window.api.recordSources(), window.api.recordAccess()])
      if (!mounted.current || request !== sourceVersion.current) return
      setSources(list)
      setAccess(status)
      selectSource((previous) => list.some((entry) => entry.id === previous) ? previous : list.find((entry) => entry.id.startsWith('screen:'))?.id ?? list[0]?.id ?? '')
    } catch (e) {
      if (mounted.current && request === sourceVersion.current) setError(String(e))
    } finally {
      if (mounted.current && request === sourceVersion.current) setLoading(false)
    }
  }

  const toggleDraw = async () => {
    const run = live.current
    if (!run?.capture.canvas) return
    if (!run.drawing) {
      run.drawing = true
      if (run.display) {
        run.capture.freeze()
        await window.api.recordCursorPaused(true)
        if (live.current !== run) return
        await window.api.recordReveal()
      }
      if (live.current === run) setDrawOpen(true)
      return
    }
    run.drawing = false
    setDrawOpen(false)
    if (run.display) {
      if (run.hide) { await window.api.minimize(); await wait(350) }
      if (live.current !== run || run.drawing) return
      setMarks([])
      run.capture.displayMarks([])
      run.capture.resume()
      await window.api.recordCursorPaused(false)
    }
  }

  const draw = useRef(toggleDraw)
  draw.current = toggleDraw
  useEffect(() => {
    mounted.current = true
    void loadSources()
    void window.api.info().then((info) => { if (mounted.current) setWindowsAudio(info.platform === 'win32') }).catch(() => undefined)
    const offStop = window.api.onRecordStop(() => stop.current())
    const offDraw = window.api.onRecordDraw(() => void draw.current().catch((e) => setError(String(e))))
    return () => {
      mounted.current = false
      active.current?.abort()
      stop.current()
      offStop(); offDraw()
    }
  }, [])

  useEffect(() => {
    const element = host.current
    if (!element || !preview) return
    element.append(preview)
    return () => preview.remove()
  }, [preview, phase])

  const changeMarks = (next: InkMark[]) => {
    const run = live.current
    if (!run) return
    if (next.length) run.painted = true
    run.capture.displayMarks(next)
    setMarks(next)
  }

  const start = async () => {
    if (active.current || (mode === 'screen' && !source)) return
    const operation = new AbortController()
    active.current = operation
    stop.current = () => operation.abort()
    useEditor.setState({ captureActive: true })
    setError(''); setMessage(''); setMarks([]); setElapsed(0); setLevel(0); setDrawOpen(false); setPhase('preparing')
    let capture: Capture | undefined
    let writer: Writer | undefined
    let tick: ReturnType<typeof setInterval> | undefined
    let finalizing = false
    let sourceEnded = false
    let trackingOffset = 0
    const display = mode === 'screen' && !!source?.id.startsWith('screen:')
    const release = () => {
      clearInterval(tick)
      capture?.dispose()
      live.current = null
      active.current = null
      stop.current = () => {}
      useEditor.setState({ captureActive: false })
      if (mounted.current) { setPreview(undefined); setDrawOpen(false); setLevel(0) }
    }
    const finish = async (failure?: unknown) => {
      if (finalizing) return
      finalizing = true
      const drawn = live.current?.painted
      live.current = null
      clearInterval(tick)
      if (mounted.current) setPhase('saving')
      try {
        const path = await writer!.finish(!failure)
        const cursor = await window.api.recordStop()
        if (failure) throw failure
        if (!path) throw new Error(t('desk.recordEmpty'))
        if (mounted.current) {
          const retime = <T extends { t: number }>(entries: T[]) => entries.filter((entry) => entry.t >= trackingOffset)
            .map((entry) => ({ ...entry, t: entry.t - trackingOffset }))
          const size = capture?.canvas && { width: capture.canvas.width, height: capture.canvas.height }
          setTake({ path, mode, cursor: !drawn && cursor ? { samples: retime(cursor.samples), clicks: retime(cursor.clicks) } : null, size })
          setMessage(sourceEnded ? t('capture.sourceEnded') : '')
          setPhase('saved')
        }
      } catch (e) {
        await window.api.recordStop().catch(() => null)
        if (mounted.current) { setError(String(e)); setPhase('ready') }
      } finally {
        release()
        if (display && mounted.current) void window.api.recordReveal().catch(() => undefined)
      }
    }

    try {
      capture = await prepareCapture({ mode, source: source?.id, mic, system: windowsAudio && system, height }, operation.signal)
      setPreview(capture.canvas)
      setPhase('countdown')
      for (let n = 3; n > 0; n--) {
        setCount(n)
        await wait(750)
        operation.signal.throwIfAborted()
      }
      if (capture.baseTrack?.readyState === 'ended') throw new Error(t('capture.sourceLost'))
      writer = await writeRecording(capture, (failure) => void finish(failure))
      const registration = await window.api.recordStart(display ? source?.displayId ?? '' : '')
      const registered = performance.now()
      // With no stop shortcut, keep Stop within reach. Freeze and draw stays available from the recorder.
      const hide = display && registration.canStop && registration.canDraw && !(await window.api.recordFake())
      if (!registration.canStop || (display && !registration.canDraw)) setMessage(t('capture.shortcutUnavailable'))
      operation.signal.throwIfAborted()
      if (hide) { await window.api.minimize(); await wait(350) }
      operation.signal.throwIfAborted()
      live.current = { capture, writer, display, hide, drawing: false, painted: false }
      const began = performance.now()
      trackingOffset = Math.max(0, (began - registered) / 1000)
      stop.current = () => void finish()
      capture.baseTrack?.addEventListener('ended', () => { sourceEnded = true; stop.current() }, { once: true })
      writer.start()
      tick = setInterval(() => {
        setElapsed((performance.now() - began) / 1000)
        setLevel(capture?.level() ?? 0)
      }, 150)
      setPhase('recording')
    } catch (e) {
      await writer?.finish(false).catch(() => null)
      await window.api.recordStop().catch(() => null)
      release()
      if (display && mounted.current) void window.api.recordReveal().catch(() => undefined)
      if (mounted.current) {
        if (!operation.signal.aborted) setError(String(e))
        setPhase('ready')
      }
    }
  }

  const edit = async () => {
    if (!take || opening) return
    setOpening(true)
    setError('')
    try {
      const editor = useEditor.getState()
      const [item] = await editor.importFiles([take.path])
      if (!item) throw new Error(t('capture.importFailed'))
      const size = take.size
      if (size && !editor.project.tracks.some((track) => track.clips.length)) editor.edit((project) => { project.customSize = size })
      editor.addMediaToTimeline(item, editor.playhead)
      if (take.cursor) {
        editor.edit((project) => {
          const media = project.media.find((entry) => entry.id === item.id)
          if (media && take.cursor) media.cursor = take.cursor
        })
        const id = useEditor.getState().selectedId
        if (id) editor.updateClip(id, (clip) => ({
          ...clip,
          cursorFX: { highlight: 'ring', highlightColor: { r: 1, g: 0.85, b: 0.1, a: 0.85 }, click: 'ripple', autoZoom: true, zoomAmount: 1.8 }
        }))
      }
      editor.setPage('editor')
    } catch (e) { setError(String(e)) } finally { setOpening(false) }
  }

  const time = `${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}`
  return <div className="page recorder-page" data-testid="recorder">
    <header className="page-head">
      <h1><Icon name="record" size={25} /> {t('capture.title')}</h1>
    </header>
    {phase === 'ready' && <div className="record-layout">
      <section className="record-surface">
        {mode === 'screen' && source?.thumbnail ? <img className="source-preview" src={source.thumbnail} alt={source.name} />
          : <div className="record-placeholder"><Icon name={MODES.find((entry) => entry.id === mode)!.icon} size={48} />
            <span>{t(`capture.ready.${mode}`)}</span></div>}
        {mode === 'screen' && source && <p className="record-source-name">{source.name}</p>}
      </section>
      <section className="record-settings" data-testid="record-settings">
        <div className="record-modes" role="group" aria-label={t('capture.mode')}>
          {MODES.map((entry) => <button key={entry.id} className={mode === entry.id ? 'on' : ''} aria-pressed={mode === entry.id}
            data-testid={`capture-mode-${entry.id}`} onClick={() => { setMode(entry.id); setError('') }}>
            <Icon name={entry.icon} size={20} /> {t(`capture.mode.${entry.id}`)}
          </button>)}
        </div>
        {mode === 'screen' && <>
          <div className="pair record-source-pick">
            <label><span>{t('capture.source')}</span><select value={sourceId} disabled={loading || !sources.length} onChange={(e) => selectSource(e.target.value)} data-testid="capture-source">
              {!sources.length && <option value="">{t(loading ? 'common.working' : 'capture.noSources')}</option>}
              <optgroup label={t('record.screen')}>{sources.filter((entry) => entry.id.startsWith('screen:')).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
              <optgroup label={t('record.window')}>{sources.filter((entry) => !entry.id.startsWith('screen:')).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</optgroup>
            </select></label>
            <button onClick={() => void loadSources()} disabled={loading}>{t('capture.refresh')}</button>
          </div>
          {access !== 'granted' && <p className="hint">{t('desk.screenPermission')}</p>}
        </>}
        {mode !== 'audio' && <label className="inline"><input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} /> {t('record.mic')}</label>}
        {mode === 'audio' && <p className="hint">{t('capture.audioHint')}</p>}
        {mode !== 'audio' && <details className="capture-options">
          <summary>{t('capture.options')}</summary>
          <label className="row"><span>{t('capture.quality')}</span><select value={height} onChange={(e) => setHeight(e.target.value === '720' ? 720 : 1080)}>
            <option value="1080">1080p · 30 fps</option><option value="720">720p · 30 fps</option>
          </select></label>
          {mode === 'screen' && windowsAudio && <label className="inline"><input type="checkbox" checked={system} onChange={(e) => setSystem(e.target.checked)} /> {t('record.system')}</label>}
        </details>}
        {mode === 'screen' && <p className="hint">{t('capture.screenKeys')}</p>}
        <button className="primary big" disabled={mode === 'screen' && (loading || !source)} onClick={() => void start()} data-testid="record-start">
          <Icon name="record" size={18} /> {t('record.start')}
        </button>
      </section>
    </div>}
    {(phase === 'countdown' || phase === 'recording' || phase === 'preparing' || phase === 'saving') && <div className="record-layout capture-session">
      <section className="record-surface">
        {preview && phase !== 'saving'
          ? <div className="live-stage" style={{ aspectRatio: preview.width / preview.height }}>
            <div ref={host} className="live-image" />
            {drawOpen && <InkSurface width={preview.width} height={preview.height} style={ink} commit={(mark) => {
              if (marks.length < 100) changeMarks([...marks, mark])
            }} />}
            {phase === 'countdown' && <div className="countdown">{count}</div>}
          </div>
          : <div className="record-placeholder">
            {phase === 'countdown' ? <div className="countdown">{count}</div> : <Icon name={mode === 'audio' ? 'mic' : 'record'} size={46} />}
            {phase === 'saving' && <progress aria-label={t('capture.saving')} />}
          </div>}
      </section>
      <section className="record-settings">
        {phase === 'recording' ? <>
          <div className="capture-status"><span className="dot" /> <span>{t(drawOpen && source?.id.startsWith('screen:') && mode === 'screen' ? 'capture.frozen' : 'capture.recording')}</span><time>{time}</time></div>
          {(mic || system || mode === 'audio') && <label className="record-meter"><span>{t('capture.level')}</span><meter min={0} max={1} value={level} aria-label={t('capture.level')} /></label>}
          {preview && (drawOpen ? <>
            <InkTools style={ink} change={setInk} />
            <div className="pair">
              <button disabled={marks.length === 0} onClick={() => changeMarks(marks.slice(0, -1))}>{t('menu.undo')}</button>
              <button disabled={marks.length === 0} onClick={() => changeMarks([])}>{t('ink.clear')}</button>
            </div>
            <button onClick={() => void toggleDraw().catch((e) => setError(String(e)))} data-testid="capture-resume">{t('capture.finishDrawing')}</button>
          </> : <button onClick={() => void toggleDraw().catch((e) => setError(String(e)))} data-testid="capture-draw">
            <Icon name="pen" size={15} /> {t(mode === 'screen' && source?.id.startsWith('screen:') ? 'capture.freezeDraw' : 'ink.title')}
          </button>)}
          <button className="primary big" onClick={() => stop.current()} data-testid="record-stop">{t('record.stop')}</button>
          {message && <p className="hint">{message}</p>}
        </> : <>
          <strong role="status">{t(phase === 'saving' ? 'capture.saving' : 'capture.preparing')}</strong>
          {phase !== 'saving' && <button onClick={() => stop.current()} data-testid="record-cancel">{t('common.cancel')}</button>}
        </>}
      </section>
    </div>}
    {phase === 'saved' && take && <div className="record-layout" data-testid="capture-result">
      <section className="record-surface">
        {take.mode === 'audio' ? <audio crossOrigin="anonymous" src={mediaURL(take.path)} controls preload="metadata" />
          : <video crossOrigin="anonymous" src={mediaURL(take.path)} controls preload="metadata" />}
      </section>
      <section className="record-settings">
        <h2>{t('capture.saved')}</h2>
        <p className="hint record-file">{take.path.split(/[\\/]/).pop()}</p>
        {message && <p className="hint">{message}</p>}
        <button className="primary big" disabled={opening} onClick={() => void edit()} data-testid="capture-edit">{t('capture.edit')}</button>
        <button onClick={() => void window.api.showInFolder(take.path)}>{t('desk.showFile')}</button>
        <button onClick={() => { setTake(undefined); setError(''); setPhase('ready') }} data-testid="capture-again">{t('capture.again')}</button>
      </section>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}
