import { DELIVERY_STYLES, type DeliveryStyle } from '@engine/narrationPlan'
import { useEditor } from '../store'

export function NarrationDelivery({ value, onChange }: { value: DeliveryStyle; onChange: (style: DeliveryStyle) => void }) {
  const t = useEditor((s) => s.t)
  return (
    <label className="row"><span>{t('narration.delivery')}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as DeliveryStyle)} data-testid="narration-delivery">
        {DELIVERY_STYLES.map((style) => <option key={style} value={style}>{t(`narration.style.${style}`)}</option>)}
      </select>
    </label>
  )
}
