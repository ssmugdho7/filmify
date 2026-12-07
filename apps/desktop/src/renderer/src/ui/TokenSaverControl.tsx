import { useId, useState } from 'react'
import { useAI } from '../aiState'
import { useEditor } from '../store'

export function TokenSaverControl({ id }: { id: string }) {
  const t = useEditor((s) => s.t)
  const ai = useAI((s) => s.state)
  const setTokenSaver = useAI((s) => s.setTokenSaver)
  const saving = useAI((s) => s.savingTokenSaver)
  const description = useId()
  const [error, setError] = useState('')
  if (!ai) return null

  async function update(enabled: boolean) {
    setError('')
    try { await setTokenSaver(enabled) }
    catch { setError(t('ai.tokenSaverError')) }
  }

  return (
    <div className="token-saver-control" data-testid={id}>
      <label className="inline">
        <input type="checkbox" checked={ai.tokenSaver === true} disabled={saving}
          aria-describedby={description} onChange={(e) => void update(e.target.checked)} />
        <strong>{t('ai.tokenSaver')}</strong>
      </label>
      <p className="hint" id={description}>{t('ai.tokenSaverHint')}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
