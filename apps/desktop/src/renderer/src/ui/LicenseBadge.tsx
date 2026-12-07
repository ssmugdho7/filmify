import { engineInfo, type CloneEngine } from '@engine/clones'
import { useEditor } from '../store'

export function LicenseBadge({ engine }: { engine: CloneEngine }) {
  const t = useEditor((s) => s.t)
  const info = engineInfo(engine)
  return (
    <span className={`badge lic-${info.license}`} title={info.licenseName} data-testid={`badge-${info.license}`}>
      {t(`ux.mv.lic.${info.license}`)}
    </span>
  )
}
