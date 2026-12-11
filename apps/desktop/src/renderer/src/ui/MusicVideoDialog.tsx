// Music Video: a photo + a song → a video with a slow zoom and an audio visualizer (replaces the project).
import { useEffect, useRef, useState } from 'react'
import { musicVideoProject } from '@engine/layers'
import { drawVisualizer } from '@engine/effects'
import { mediaURL, probeMedia } from '@engine/media'
import { ASPECTS, rgba, type AspectPreset, type VisualizerLayer } from '@engine/model'
import { openDraft } from '../actions'
import { useEditor } from '../store'
import { Modal } from './AIDialogs'

const STYLES: VisualizerLayer['style'][] = ['bars', 'wave', 'circle']
const name = (p: string | null) => p?.split(/[\\/]/).pop() ?? ''

function MusicPreview({ image, audio, aspect, style }: { image: string | null; audio: string | null; aspect: AspectPreset; style: VisualizerLayer['style'] }) {
  const t = useEditor((s) => s.t)
  const canvas = useRef<HTMLCanvasElement>(null)
  const player = useRef<HTMLAudioElement>(null)
  const graph = useRef<{ context: AudioContext; analyser: AnalyserNode } | null>(null)
  const { width, height } = ASPECTS[aspect]
  const ratio = Math.min(520 / width, 440 / height)
  useEffect(() => () => { const current = graph.current; if (current) void current.context.close().catch(() => undefined); graph.current = null }, [])
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const { width, height } = ctx.canvas
    let frame = 0
    const bins = new Uint8Array(256)
    const bars = new Float32Array(16)
    const draw = () => {
      const active = player.current && !player.current.paused && graph.current
      if (active) active.analyser.getByteFrequencyData(bins)
      for (let i = 0; i < bars.length; i++) {
        const n = Math.round((i / bars.length) ** 1.5 * (bins.length - 4))
        bars[i] = active ? Math.max(bins[n], bins[n + 1], bins[n + 2]) / 255 : .12 + (Math.sin(i * .8) + 1) * .14
      }
      ctx.clearRect(0, 0, width, height)
      drawVisualizer(ctx, { audioID: '', style, color: rgba(1, 1, 1, .91) }, bars, width, height)
      if (active) frame = requestAnimationFrame(draw)
    }
    const element = player.current
    const play = async () => {
      if (!element) return
      if (!graph.current) {
        const context = new AudioContext()
        const analyser = context.createAnalyser()
        analyser.fftSize = 512
        context.createMediaElementSource(element).connect(analyser).connect(context.destination)
        graph.current = { context, analyser }
      }
      await graph.current.context.resume().catch(() => undefined)
      cancelAnimationFrame(frame)
      draw()
    }
    element?.addEventListener('play', play)
    element?.addEventListener('pause', draw)
    if (element && !element.paused) void play()
    else draw()
    return () => { cancelAnimationFrame(frame); element?.removeEventListener('play', play); element?.removeEventListener('pause', draw) }
  }, [aspect, audio, style])
  return <section className="music-review" aria-label={t('studio.musicPreview')}>
    <h2>{t('studio.musicPreview')}</h2>
    <div className="music-preview" data-testid="music-preview" style={{ aspectRatio: `${width} / ${height}`, maxWidth: `${Math.round(width * ratio)}px` }}>
      {image && <img src={mediaURL(image)} alt="" />}
      <canvas ref={canvas} width={Math.round(width * ratio)} height={Math.round(height * ratio)} />
    </div>
    <audio ref={player} src={audio ? mediaURL(audio) : undefined} crossOrigin="anonymous" controls hidden={!audio} preload="metadata" />
  </section>
}

export function MusicVideoDialog({ onClose }: { onClose: () => void }) {
  const t = useEditor((s) => s.t)
  const [image, setImage] = useState<string | null>(null)
  const [audio, setAudio] = useState<string | null>(null)
  const [style, setStyle] = useState<VisualizerLayer['style']>('bars')
  const [aspect, setAspect] = useState<AspectPreset>('landscape16x9')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pick = async (test: RegExp, set: (p: string) => void) => { const p = (await window.api.openMedia()).find((x) => test.test(x)); if (p) set(p) }

  const create = async () => {
    if (!image || !audio) return
    setBusy(true); setError(null)
    try {
      const d = (await probeMedia(audio))?.duration
      if (!d) throw new Error(t('desk.unreadableAudio'))
      const project = musicVideoProject(image, audio, d, style, aspect)
      if (await openDraft(project)) onClose()
    } catch (e) { setError(String((e as Error).message ?? e)) } finally { setBusy(false) }
  }

  return (
    <Modal title={t('tool.music')} onClose={onClose}>
      <div className="music-workbench">
      <div className="music-controls">
      <p className="hint">{t('desk.musicHelp')}</p>
      <div className="row"><span>{t('music.pickImage')}</span>
        <span className="pair"><button data-testid="music-image" onClick={() => pick(/\.(png|jpe?g|webp|gif|heic|avif)$/i, setImage)}>{t('music.pickImage')}…</button><span className="hint">{name(image)}</span></span>
      </div>
      <div className="row"><span>{t('music.pickAudio')}</span>
        <span className="pair"><button data-testid="music-audio" onClick={() => pick(/\.(mp3|m4a|wav|aac|ogg|flac|mp4|mov)$/i, setAudio)}>{t('music.pickAudio')}…</button><span className="hint">{name(audio)}</span></span>
      </div>
      <label className="row"><span>{t('common.style')}</span>
        <select value={style} onChange={(e) => setStyle(e.target.value as VisualizerLayer['style'])}>{STYLES.map((s) => <option key={s} value={s}>{t(`viz.${s}`)}</option>)}</select>
      </label>
      <label className="row"><span>{t('common.aspect')}</span>
        <select value={aspect} onChange={(e) => setAspect(e.target.value as AspectPreset)}>
          {(Object.keys(ASPECTS) as AspectPreset[]).map((a) => <option key={a} value={a}>{ASPECTS[a].label}</option>)}
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      <p className="hint">{t('desk.replacesProject')}</p>
      <div className="buttons">
        <button onClick={onClose}>{t('common.cancel')}</button>
        <button className="primary" data-testid="music-create" disabled={busy || !image || !audio} onClick={create}>{t('common.create')}</button>
      </div>
      </div>
      <MusicPreview image={image} audio={audio} aspect={aspect} style={style} />
      </div>
    </Modal>
  )
}
