// Start page: "What do you want to make today?" — type it in your own words or pick a card; the app shows how it is
// done (steps and tips) and Start opens the right page already set up. Recent projects are underneath.
import { useEffect, useState } from 'react'
import { INTENTS, intent, resolveIntent, type IntentID } from '@engine/intents'
import { textModel } from '@engine/ai'
import { ASPECTS } from '@engine/model'
import { finishTour, localKV, tourResult } from '@engine/tour'
import { useAI } from '../aiState'
import { useEditor } from '../store'
import { moduleEnabled, useModules } from '../modules'
import { openProject, openRecent } from '../actions'
import { Icon } from './Icons'
import { startTour } from './Tour'

export function HomePage() {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const disabled = useModules((s) => s.disabled)
  const choices = INTENTS.filter((item) => moduleEnabled(item.page, disabled))
  const quick = ['content', 'tutorial', 'edit'].flatMap((id) => choices.filter((item) => item.id === id))
  const recent = useEditor((s) => s.recent)
  const hasWork = useEditor((s) => s.project.tracks.some((tr) => tr.clips.length > 0))
  const ai = useAI((s) => s.state), loadAI = useAI((s) => s.load)
  useEffect(() => { void loadAI() }, [])
  const [wish, setWish] = useState('')
  const [picked, setPicked] = useState<IntentID | null>(null)
  const [thinking, setThinking] = useState(false)
  const [unsure, setUnsure] = useState(false)
  const tour = useEditor((s) => s.tour)
  const [dismissed, setDismissed] = useState(false)
  const showQuickStart = !tour && !dismissed && !tourResult(localKV(), 'quickStart')

  const ask = async () => {
    if (!wish.trim()) return
    setThinking(true); setUnsure(false)
    const id = await resolveIntent(wish, ai ? textModel(ai) : null, choices)
    setThinking(false)
    if (id) setPicked(id); else setUnsure(true)
  }

  const start = (id: IntentID) => {
    const i = intent(id), s = useEditor.getState()
    const empty = s.project.tracks.every((tr) => !tr.clips.length)
    if (empty && i.page === 'editor') s.setAspect(i.aspect)
    s.setGuide(id)
    useEditor.setState({ startAction: i.page === 'editor' ? i.start ?? null : null })
    s.setPage(i.page)
  }

  const chosen = choices.find((item) => item.id === picked)
  return (
    <div className="home" data-testid="home">
      <header className="home-hero">
        <h1>{t('ux.homeTitle')}</h1>
        <form className="wish" onSubmit={(e) => { e.preventDefault(); void ask() }}>
          <input type="text" value={wish} onChange={(e) => { setWish(e.target.value); setUnsure(false) }} placeholder={t('ux.wishPlaceholder')} aria-label={t('ux.wishPlaceholder')} data-testid="wish" />
          <button className="primary" type="submit" disabled={!wish.trim() || thinking}>{thinking ? t('common.working') : t('ux.suggest')}</button>
        </form>
        {unsure && <p className="hint">{t('ux.wishUnsure')}</p>}
        <div className="home-starts" data-testid="home-starts">
          {quick.map((entry) => <button key={entry.id} className="home-start" onClick={() => start(entry.id)}
            data-testid={entry.id === 'content' ? 'home-create-content' : `home-start-${entry.id}`}>
            <Icon name={entry.icon} size={20} /><span>{entry.title[lang]}</span>
          </button>)}
          <button className="home-start" data-testid="home-templates" onClick={() => {
            const state = useEditor.getState()
            state.setPage('editor')
            state.setGuide(null)
            state.setPanel('templates')
          }}><Icon name="canvas" size={20} /><span>{t('library.title')}</span></button>
        </div>
      </header>
      {showQuickStart && <section className="home-quick-start" aria-labelledby="quick-start-title" data-testid="home-quick-start">
        <div>
          <h2 id="quick-start-title">{t('ux.quickStart')}</h2>
          <p className="hint">{t('ux.quickStartHint')}</p>
        </div>
        <div className="pair">
          <button className="primary" onClick={() => startTour('quickStart')} data-testid="quick-start-play">{t('ux.takeQuickTour')}</button>
          <button className="link" onClick={() => { finishTour(localKV(), 'quickStart', 'skipped'); setDismissed(true) }} data-testid="quick-start-dismiss">{t('ux.quickStartDismiss')}</button>
        </div>
      </section>}

      <div className={`home-body ${chosen ? 'has-guide' : ''}`}>
        <div className="intent-grid" role="group" aria-label={t('ux.ideas')}>
          {choices.filter((i) => !quick.includes(i)).map((i) => (
            <button key={i.id} className={`intent-card ${picked === i.id ? 'on' : ''}`} onClick={() => setPicked(i.id)} data-testid={`intent-${i.id}`} aria-pressed={picked === i.id}>
              <Icon name={i.icon} size={30} />
              <strong>{i.title[lang]}</strong>
              <span>{i.blurb[lang]}</span>
            </button>
          ))}
        </div>

        {chosen && <aside className="howto" data-testid="howto" aria-live="polite">
              <h2><Icon name={chosen.icon} /> {chosen.title[lang]}</h2>
              <p className="hint">{chosen.page === 'record' ? t('capture.mode.screen') + ' · ' + t('capture.mode.camera') + ' · ' + t('capture.mode.audio') : ASPECTS[chosen.aspect].label}</p>
              <ol className="steps">{chosen.steps.map((s, k) => <li key={k}>{s[lang]}</li>)}</ol>
              {chosen.tips.length > 0 && (
                <div className="tips"><strong>{t('ux.tips')}</strong><ul>{chosen.tips.map((s, k) => <li key={k}>{s[lang]}</li>)}</ul></div>
              )}
              <button className="primary big" onClick={() => start(chosen.id)} data-testid="intent-start">{t('ux.start')} →</button>
        </aside>}
      </div>

      <section className="recent">
        <div className="recent-head"><h2>{t('ux.recent')}</h2>
          <button className="link" onClick={() => useEditor.getState().setPage('settings')} data-testid="home-modules">{t('modules.title')}</button>
        </div>
        <div className="recent-list">
          {hasWork && <button className="recent-item current" onClick={() => useEditor.getState().setPage('editor')}><Icon name="scissors" /> {t('ux.continue')}</button>}
          {recent.map((r) => (
            <button key={r.path} className="recent-item" title={r.path} onClick={async () => { if (await openRecent(r.path)) useEditor.getState().setPage('editor') }}>
              <Icon name="folder" /> <span>{r.name || r.path.split(/[\\/]/).pop()}</span> <small>{new Date(r.at).toLocaleDateString(lang === 'bn' ? 'bn-BD' : undefined)}</small>
            </button>
          ))}
          <button className="recent-item" onClick={async () => { if (await openProject()) useEditor.getState().setPage('editor') }}><Icon name="folder" /> {t('ux.openProject')}</button>
          {!recent.length && !hasWork && <span className="hint">{t('ux.noRecent')}</span>}
        </div>
      </section>
    </div>
  )
}
