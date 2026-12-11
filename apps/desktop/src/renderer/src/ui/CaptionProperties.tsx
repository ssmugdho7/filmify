import { useState } from 'react'
import { captionEdits, CAPTION_STYLE_LIST } from '@engine/captions'
import { cueEnd, cueStart, cueText, type CaptionCue } from '@engine/model'
import { useEditor } from '../store'

export function CaptionProperties({ cue }: { cue: CaptionCue }) {
  const [draft, setDraft] = useState<string | null>(null)
  const s = useEditor()
  const { t } = s
  const locked = s.project.tracks.some((track) => track.kind === 'caption' && track.isLocked)
  const text = cueText(cue)
  const start = cueStart(cue)
  const end = cueEnd(cue)
  const hasNext = s.project.captions.findIndex((item) => item.id === cue.id) < s.project.captions.length - 1

  const trim = (startDelta: number, endDelta: number) => {
    if (s.edit((p) => { p.captions = captionEdits.trim(p.captions, cue.id, startDelta, endDelta) })) {
      const updated = useEditor.getState().project.captions.find((item) => item.id === cue.id)
      if (updated && (s.playhead < cueStart(updated) || s.playhead >= cueEnd(updated))) s.seek(cueStart(updated))
    }
  }

  return <section data-testid="caption-properties">
    <h3>{t('caption.edit')}</h3>
    {locked && <p className="hint">{t('studio.lockedTrack')}</p>}
    <fieldset className="property-fields" disabled={locked}>
      <label className="property-text">
        <span>{t('ux.captionText')}</span>
        <textarea data-primary-edit="" data-testid="caption-input" rows={3} value={draft ?? text}
          onBlur={() => setDraft(null)}
          onChange={(event) => {
            const value = event.target.value
            setDraft(value)
            const clean = value.trim().replace(/\s+/g, ' ')
            if (clean && clean !== text) s.edit((p) => { p.captions = captionEdits.setText(p.captions, cue.id, clean) })
          }} />
      </label>
      <CaptionTime label={t('caption.nudgeStart')} value={start} change={(v) => trim(v - start, 0)} />
      <CaptionTime label={t('caption.nudgeEnd')} value={end} change={(v) => trim(0, v - end)} />
      <label className="row"><span>{t('ux.captionStyleAll')}</span>
        <select value={s.project.captionStyle} onChange={(event) => {
          const style = CAPTION_STYLE_LIST.find((item) => item.id === event.target.value)
          if (style) s.edit((p) => { p.captionStyle = style.id })
        }}>
          {CAPTION_STYLE_LIST.map(({ id }) => <option key={id} value={id}>{t(`caption.style.${id}`)}</option>)}
        </select>
      </label>
      <div className="chips wrap">
        <button disabled={cue.words.length < 2} onClick={() => s.edit((p) => { p.captions = captionEdits.split(p.captions, cue.id) })}>{t('caption.split')}</button>
        <button disabled={!hasNext} onClick={() => s.edit((p) => { p.captions = captionEdits.mergeWithNext(p.captions, cue.id) })}>{t('caption.merge')}</button>
        <button className="link" onClick={s.deleteSelected}>{t('menu.delete')}</button>
      </div>
    </fieldset>
  </section>
}

function CaptionTime({ label, value, change }: { label: string; value: number; change: (value: number) => void }) {
  return <label className="row"><span>{label} (s)</span>
    <input key={value} type="number" defaultValue={Number(value.toFixed(3))} min={0} step="any"
      onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
      onBlur={(event) => {
        const input = event.currentTarget
        const next = input.valueAsNumber
        if (Number.isFinite(next) && next >= 0 && next !== Number(value.toFixed(3))) change(next)
        else input.value = String(Number(value.toFixed(3)))
      }} />
  </label>
}
