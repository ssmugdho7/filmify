import { canvasSize, type RGBA } from '@engine/model'
import { useEditor } from '../store'

const toHex = (c: RGBA) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')

/** Project-level settings, separate from the selected clip or caption. */
export function ProjectPanel() {
  const s = useEditor()
  const { project, t } = s
  const { width, height } = canvasSize(project)
  return (
    <>
      <section>
        <h3>{t('desk.project')}</h3>
        <label className="row"><span>{t('desk.name')}</span><input value={project.name} onChange={(e) => s.edit((p) => { p.name = e.target.value })} /></label>
        <label className="row"><span>{t('desk.fps')}</span>
          <select value={project.fps} onChange={(e) => s.edit((p) => { p.fps = Number(e.target.value) })} data-testid="project-fps">
            {[...new Set([24, 25, 30, 50, 60, project.fps])].sort((a, b) => a - b).map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <form key={`${width}×${height}`} className="project-dimensions" onSubmit={(e) => {
          e.preventDefault()
          const fields = new FormData(e.currentTarget)
          const customSize = { width: Number(fields.get('width')), height: Number(fields.get('height')) }
          if (customSize.width !== width || customSize.height !== height) s.edit((p) => { p.customSize = customSize })
        }}>
          <label className="row"><span>{t('canvas.width')} (px)</span><input name="width" type="number" min={16} max={4096} step={2} required defaultValue={width} /></label>
          <label className="row"><span>{t('canvas.height')} (px)</span><input name="height" type="number" min={16} max={4096} step={2} required defaultValue={height} /></label>
          <button type="submit" data-testid="apply-canvas-size">{t('ux.applySize')}</button>
        </form>
        <label className="row"><span>{t('desk.background')}</span>
          <input type="color" value={toHex(project.background)} onChange={(e) => { const h = e.target.value; s.edit((p) => { p.background = { r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255, a: 1 } }) }} />
        </label>
      </section>
    </>
  )
}
