import { useEffect, useState, type ReactNode } from 'react'
import { HOOK_GOALS, hookIdeas, type HookGoal, type HookIdea } from '@engine/hookAngles'
import { getHooks, HOOK_LOOKS, insertHook, type HookLook } from '@engine/hooks'
import { textModel, type TextModel } from '@engine/ai'
import { useAI } from '../aiState'
import { useEditor } from '../store'

/** Also used when reviewing a content or ad opening. The caller decides which layer the text affects. */
export function HookChoices({ ideas, choose, active, testId }: {
  ideas: HookIdea[]; choose: (line: string) => void; active?: string; testId: string
}) {
  return <ul className="hook-list hook-ideas">
    {ideas.map((idea) => <li key={idea.id}>
      <button type="button" className={active === idea.text ? 'on' : ''} onClick={() => choose(idea.text)}
        data-testid={testId} aria-pressed={active === undefined ? undefined : active === idea.text}>
        {idea.label && <span className="hook-angle">{idea.label}</span>}
        <strong>{idea.text}</strong>
        {idea.shot && <span className="hint">{idea.shot}</span>}
      </button>
    </li>)}
  </ul>
}

export function HookComposer({ topic, detail = '', initialGoal = 'all', model, testId, optionId, choose, active, children, language, initiallyShown = false }: {
  topic: string; detail?: string; initialGoal?: HookGoal; model?: TextModel | null
  testId: string; optionId?: string; choose: (line: string) => void; active?: string; children?: ReactNode
  language?: 'en' | 'bn'; initiallyShown?: boolean
}) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const [goal, setGoal] = useState<HookGoal>(initialGoal)
  const [expanded, setExpanded] = useState(false)
  const [shown, show] = useState(initiallyShown)
  const [busy, setBusy] = useState(false)
  const [ai, setAI] = useState<{ key: string; lines: string[] }>()
  const [failed, setFailed] = useState('')
  const hookLang = language ?? (/[ঀ-৿]/.test(topic + detail) ? 'bn' : /[a-z]/i.test(topic + detail) ? 'en' : lang)
  const key = JSON.stringify([topic, detail, goal, hookLang])
  const local = hookIdeas(topic, hookLang, goal, detail)
  const generated = ai?.key === key ? ai.lines : null
  const update = () => { show(true); setAI(undefined); setFailed('') }

  const ask = async () => {
    if (!model || busy) return
    setBusy(true)
    setFailed('')
    try {
      const result = await getHooks(model, topic, hookLang, goal, detail)
      if (result.ai) setAI({ key, lines: result.hooks })
      else { setAI(undefined); setFailed(key) }
      show(true)
    } finally { setBusy(false) }
  }

  return <div className="hook-composer">
    <label className="hook-field">
      <span>{t('hooks.goal')}</span>
      <select value={goal} disabled={busy} onChange={(e) => { setGoal(e.target.value as HookGoal); setExpanded(false) }} data-testid={`${testId}-goal`}>
        {HOOK_GOALS.map((id) => <option key={id} value={id}>{t(`hooks.goal.${id}`)}</option>)}
      </select>
    </label>
    {children}
    <div className="pair">
      <button type="button" className="primary" disabled={busy} onClick={update} data-testid={`${testId}-get`}>{t('hooks.browse')}</button>
      {model && <button type="button" disabled={busy || !topic.trim()} onClick={() => void ask()} data-testid={`${testId}-ai`}>{t(busy ? 'common.working' : 'ux.ad.aiHooks')}</button>}
    </div>
    {shown && <>
      {failed === key && <p className="hint" role="status">{t('hooks.fallback')}</p>}
      {generated && <p className="hint">{t('ux.hooksAI')}</p>}
      <HookChoices ideas={generated ? generated.map((text, i) => ({ id: String(i), text, shot: '', label: '' })) : local.slice(0, expanded ? local.length : 5)}
        testId={optionId ?? `${testId}-option`} choose={choose} active={active} />
      {!generated && local.length > 5 && <button className="link hook-more" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
        data-testid={`${testId}-more`}>{expanded ? t('hooks.fewer') : t('hooks.all').replace('%d', String(local.length))}</button>}
    </>}
  </div>
}

export function HookLibrary() {
  const t = useEditor((s) => s.t), name = useEditor((s) => s.project.name)
  const ai = useAI((s) => s.state), loadAI = useAI((s) => s.load)
  useEffect(() => { void loadAI().catch(() => undefined) }, [loadAI])
  const [topic, setTopic] = useState(name === 'Untitled' ? '' : name)
  const [detail, setDetail] = useState('')
  const [look, setLook] = useState<HookLook>('boxed')
  const [duration, setDuration] = useState(3)
  const choose = (line: string) => {
    const s = useEditor.getState()
    let id = ''
    s.edit((project) => { id = insertHook(project, line, 'slam', look, duration) })
    s.setPlaying(false)
    s.select(id)
    s.seek(0.6)
  }

  return <div className="hook-composer">
    <label className="hook-field">
      <span>{t('hooks.topic')}</span>
      <input type="text" value={topic} maxLength={140} onChange={(e) => setTopic(e.target.value)} placeholder={t('ux.hookTopic')} data-testid="hook-topic" />
    </label>
    <label className="hook-field">
      <span>{t('hooks.detail')}</span>
      <input type="text" value={detail} maxLength={240} onChange={(e) => setDetail(e.target.value)} placeholder={t('hooks.example')} data-testid="hook-detail" />
    </label>
    <HookComposer topic={topic} detail={detail} model={ai ? textModel(ai) : null} testId="hook" choose={choose}>
      <details className="hook-look">
        <summary>{t('hooks.appearance')}</summary>
        <label className="row"><span>{t('common.style')}</span>
          <select value={look} onChange={(e) => setLook(e.target.value as HookLook)} data-testid="hook-look">
            {HOOK_LOOKS.map((option) => <option key={option} value={option}>{t(`hooks.look.${option}`)}</option>)}
          </select>
        </label>
        <label className="row"><span>{t('desk.duration')}</span>
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value))} data-testid="hook-duration">
            {[2, 3, 4, 5].map((seconds) => <option key={seconds} value={seconds}>{seconds} s</option>)}
          </select>
        </label>
      </details>
    </HookComposer>
  </div>
}
