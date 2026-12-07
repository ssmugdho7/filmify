// Music Video: a photo + a song → a video with a slow zoom and an audio visualizer (replaces the project).
import { useState } from 'react'
import { musicVideoProject } from '@engine/layers'
import { probeMedia } from '@engine/media'
import { ASPECTS, type AspectPreset, type VisualizerLayer } from '@engine/model'
import { openDraft } from '../actions'
import { useEditor } from '../store'
import { Modal } from './AIDialogs'

const STYLES: VisualizerLayer['style'][] = ['bars', 'wave', 'circle']
const name = (p: string | null) => p?.split(/[\\/]/).pop() ?? ''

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
      <p className="hint">{t('desk.musicHelp')}</p>
      <div className="row"><span>{t('music.pickImage')}</span>
        <span className="pair"><button onClick={() => pick(/\.(png|jpe?g|webp|gif|heic|avif)$/i, setImage)}>{t('music.pickImage')}…</button><span className="hint">{name(image)}</span></span>
      </div>
      <div className="row"><span>{t('music.pickAudio')}</span>
        <span className="pair"><button onClick={() => pick(/\.(mp3|m4a|wav|aac|ogg|flac|mp4|mov)$/i, setAudio)}>{t('music.pickAudio')}…</button><span className="hint">{name(audio)}</span></span>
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
        <button className="primary" disabled={busy || !image || !audio} onClick={create}>{t('common.create')}</button>
      </div>
    </Modal>
  )
}
