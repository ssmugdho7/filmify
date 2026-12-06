import { useEffect, useState } from 'react'
import { captionStyle, chunkCues } from '@engine/captions'
import { Cancelled, cancelTranscription, projectAudio16k, transcribe, type Quality, type TranscribeProgress } from '@engine/transcribe'
import { useEditor } from '../store'

type Lang = 'bengali' | 'english' | 'auto'

/** Auto Caption: speech in the project → timed captions, on this computer. */
export function CaptionDialog({ onClose }: { onClose: () => void }) {
  const s = useEditor()
  const { t } = s
  const [lang, setLang] = useState<Lang>(s.lang === 'bn' ? 'bengali' : 'english')
  const [quality, setQuality] = useState<Quality>('best')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<TranscribeProgress | null>(null)
  const [downloads, setDownloads] = useState<Record<string, { loaded: number; total: number }>>({})
  const [error, setError] = useState<string | null>(null)
  const [modelBytes, setModelBytes] = useState(0)
  const refreshModels = () => { window.api.modelsInfo().then((m) => setModelBytes(m.bytes)).catch(() => undefined) }
  useEffect(refreshModels, [])

  const run = async () => {
    setBusy(true); setError(null); setProgress({ type: 'preparing' })
    try {
      const audio = await projectAudio16k(s.project)
      if (!audio) throw new Error(t('desk.noAudio'))
      const words = await transcribe(audio, lang === 'auto' ? null : lang, quality, (p) => {
        if (p.type === 'download') setDownloads((d) => ({ ...d, [p.file]: { loaded: p.loaded, total: p.total } }))
        else setProgress(p)
      })
      if (!words.length) throw new Error(t('desk.noSpeech'))
      const style = captionStyle(useEditor.getState().project.captionStyle)
      useEditor.getState().edit((p) => { p.captions = chunkCues(words, style.maxWordsPerLine) })
      refreshModels()
      onClose()
    } catch (e) {
      if (e instanceof Cancelled) return
      setError(String((e as Error).message ?? e))
    } finally { setBusy(false) }
  }

  const dl = Object.values(downloads)
  const loaded = dl.reduce((a, d) => a + d.loaded, 0), total = dl.reduce((a, d) => a + d.total, 0)
  const downloading = total > 0 && loaded < total
  const stage = !busy ? '' : downloading ? `${t('desk.downloadingModel')} ${Math.round(loaded / 1e6)} / ${Math.round(total / 1e6)} MB`
    : progress?.type === 'status' && progress.stage === 'transcribing' ? `${t('desk.listening')} (${progress.device === 'webgpu' ? 'GPU' : 'CPU'})`
    : t('common.working')

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-label={t('tool.caption')}>
        <h2>{t('tool.caption')}</h2>
        <p className="hint">{t('desk.captionHelp')}</p>
        <label className="row"><span>{t('common.language')}</span>
          <select value={lang} disabled={busy} onChange={(e) => setLang(e.target.value as Lang)}>
            <option value="bengali">বাংলা</option>
            <option value="english">English</option>
            <option value="auto">{t('common.auto')}</option>
          </select>
        </label>
        <label className="row"><span>{t('desk.quality')}</span>
          <select value={quality} disabled={busy} onChange={(e) => setQuality(e.target.value as Quality)}>
            <option value="best">{t('desk.qualityBest')}</option>
            <option value="fast">{t('desk.qualityFast')}</option>
          </select>
        </label>
        {busy && <div><div className="hint">{stage}</div><progress value={downloading ? loaded / total : undefined} max={1} /></div>}
        {error && <p className="error">{error}</p>}
        {s.project.captions.length > 0 && !busy && <p className="hint">{t('desk.replacesCaptions')}</p>}
        {modelBytes > 0 && !busy && (
          <p className="hint">
            {t('desk.modelsOnDisk').replace('%@', `${Math.round(modelBytes / 1e6)} MB`)}{' '}
            <button className="link" onClick={async () => { await window.api.deleteModels(); refreshModels() }}>{t('desk.deleteModels')}</button>
          </p>
        )}
        <div className="buttons">
          <button onClick={() => { if (busy) cancelTranscription(); setBusy(false); onClose() }}>{t('common.cancel')}</button>
          <button className="primary" disabled={busy} onClick={run}>{t('caption.generate')}</button>
        </div>
      </div>
    </div>
  )
}
