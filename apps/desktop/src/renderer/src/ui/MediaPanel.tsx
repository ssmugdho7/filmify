import { mediaName } from '@engine/model'
import { mediaURL } from '@engine/media'
import { useEditor } from '../store'
import { importMedia } from '../actions'

export const formatTime = (s: number) => {
  const m = Math.floor(s / 60), sec = s - m * 60
  return `${m}:${sec.toFixed(1).padStart(4, '0')}`
}

export function MediaPanel() {
  const { project, t, addMediaToTimeline, importFiles } = useEditor()
  return (
    <aside
      className="panel media-panel"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }}
      onDrop={(e) => {
        e.preventDefault()
        const paths = [...e.dataTransfer.files].map((f) => window.api.pathForFile(f)).filter(Boolean)
        if (paths.length) importFiles(paths)
      }}
    >
      <div className="panel-head">
        <h2>{t('desk.media')}</h2>
        <button onClick={() => importMedia()}>+ {t('desk.import')}</button>
      </div>
      {project.media.length === 0 && <p className="hint">{t('desk.noMedia')}</p>}
      <ul className="media-list">
        {project.media.map((m) => (
          <li key={m.id} draggable onDragStart={(e) => e.dataTransfer.setData('application/x-chalchitra-media', m.id)} title={mediaName(m)}>
            <div className={`thumb ${m.kind}`}>
              {m.kind === 'image' && <img src={mediaURL(m)} alt="" loading="lazy" />}
              {m.kind === 'video' && <video src={`${mediaURL(m)}#t=0.5`} preload="metadata" muted />}
              {m.kind === 'audio' && <span aria-hidden>♪</span>}
            </div>
            <div className="meta">
              <span className="name">{mediaName(m)}</span>
              <span className="dur">{m.kind === 'image' ? '' : formatTime(m.duration)}</span>
            </div>
            <button className="add" aria-label={t('desk.addToTimeline')} title={t('desk.addToTimeline')} onClick={() => addMediaToTimeline(m)}>+</button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
