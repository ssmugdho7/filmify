import { useEffect, useRef, useState } from 'react'
import { answerEditorQuestion, EDITOR_GUIDES, type GuideAction } from '@engine/editorGuide'
import { useEditor } from '../store'
import { useModules } from '../modules'
import { Icon } from './Icons'
import { startTour } from './Tour'

type Answer = { question?: string; guides: ReturnType<typeof answerEditorQuestion> }

export function EditorHelp({ close, openTool, shortcuts, checkUpdates }: {
  close: () => void
  openTool: (action: GuideAction | 'aiEdit') => void
  shortcuts: () => void
  checkUpdates: () => void
}) {
  const t = useEditor((s) => s.t), lang = useEditor((s) => s.lang)
  const captureActive = useEditor((s) => s.captureActive)
  const aiEnabled = useModules((s) => !s.disabled.includes('aiEdit'))
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const focused = useRef<HTMLElement | null>(document.activeElement as HTMLElement | null)
  const form = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const previous = focused.current
    form.current?.focus()
    return () => previous?.focus({ preventScroll: true })
  }, [])

  const open = (action: GuideAction | 'aiEdit') => { close(); openTool(action) }
  return <div className="modal-backdrop" onClick={close}>
    <section className="modal wide editing-help" role="dialog" aria-modal="true" aria-labelledby="editing-help-title"
      onClick={(e) => e.stopPropagation()} data-testid="editing-help"
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.stopPropagation(); close(); return }
        if (event.key !== 'Tab') return
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')]
        if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus() }
        else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus() }
      }}>
      <header>
        <h2 id="editing-help-title"><Icon name="help" size={20} /> {t('ux.editingHelp')}</h2>
        <button className="icon-btn" aria-label={t('common.close')} onClick={close}><Icon name="close" size={18} /></button>
      </header>
      <form onSubmit={(event) => {
        event.preventDefault()
        const text = question.trim()
        if (text) { setAnswer({ question: text, guides: answerEditorQuestion(text) }); setQuestion('') }
      }}>
        <input ref={form} value={question} maxLength={500} aria-label={t('ux.askEditing')} placeholder={t('ux.helpExample')}
          onChange={(event) => setQuestion(event.target.value)} data-testid="editing-question" />
        <button type="submit" className="primary" disabled={!question.trim()}>{t('ux.ask')}</button>
      </form>
      <div role="status" className="editing-answer">
        {answer?.question && <p className="editing-question">{answer.question}</p>}
        {answer?.guides.length === 0 && <p>{t('ux.helpTopicFallback')}</p>}
        {answer?.guides.map((guide) => <article key={guide.id}>
          <h3>{guide.title[lang]}</h3>
          <ol>{guide.steps.map((step) => <li key={step.en}>{step[lang]}</li>)}</ol>
          <button onClick={() => open(guide.action)} data-testid={`help-open-${guide.action}`}>{t(`ux.helpOpen.${guide.action}`)}</button>
        </article>)}
      </div>
      <div className="editing-topics" aria-label={t('ux.helpTopics')} role="group">
        {EDITOR_GUIDES.map((guide) => <button key={guide.id} aria-pressed={!answer?.question && answer?.guides[0]?.id === guide.id}
          onClick={() => setAnswer({ guides: [guide] })} data-testid={`help-topic-${guide.id}`}>{guide.title[lang]}</button>)}
      </div>
      <footer>
        <button className="link" data-testid="help-learn" disabled={captureActive}
          onClick={() => { close(); useEditor.getState().setPage('learn') }}>{lang === 'bn' ? 'ভিডিও পাঠ' : 'Video lessons'}</button>
        <button className="link" data-testid="help-tour" onClick={() => { close(); startTour('editor') }}>{t('ux.featureTour')}</button>
        <button className="link" data-testid="help-shortcuts" onClick={shortcuts}>{t('ux.shortcuts')}</button>
        {aiEnabled && <button className="link" onClick={() => open('aiEdit')}>{t('aiEdit.title')}</button>}
        <button className="link" data-testid="help-ai-settings" onClick={() => { close(); useEditor.setState({ aiSettingsOpen: true }) }}>{t('settings.ai')}</button>
        <button className="link" data-testid="help-updates" onClick={() => { close(); checkUpdates() }}>{t('updates.check')}</button>
      </footer>
    </section>
  </div>
}
