import { useEffect, useMemo, useRef, useState } from 'react'
import { ASPECTS } from '@engine/model'
import { mediaURL } from '@engine/media'
import { textModel, type TextModel } from '@engine/ai'
import { drawCastPortrait } from '@engine/cartoonArt'
import { cartoonStarter, STORY_FORMS, writeCartoon, type StoryForm } from '@engine/cartoonWriting'
import { releaseNarrator, previewLocal, speakLocal } from '@engine/narrator'
import type { DeliveryStyle } from '@engine/narrationPlan'
import { buildCartoon, cartoonRehearsal } from '@engine/cartoonVideo'
import {
  CARTOON_ACTIONS, CARTOON_ASPECTS, CARTOON_CAMERAS, CARTOON_HAIR, CARTOON_LOCATIONS, CARTOON_MAX_CAST, CARTOON_MAX_ONSCREEN,
  CARTOON_MAX_SCENES, CARTOON_MAX_SCRIPT, CARTOON_PROPS, CARTOON_SAMPLE, CARTOON_STYLES, CAST_LOOKS, cartoonLanguage, newCartoonActor, parseCartoonLines, planCartoon,
  type CartoonActor, type CartoonAspect, type CartoonBoard, type CartoonScene, type CartoonStyle
} from '@engine/cartoonStory'
import { buildAndOpenDraft } from '../actions'
import { useEditor } from '../store'
import { CartoonPreview } from './CartoonPreview'
import { CartoonPublish } from './CartoonPublish'
import { NarrationDelivery } from './NarrationDelivery'
import { Icon } from './Icons'
import { startTour } from './Tour'
import './cartoon.css'

type Mode = 'story' | 'cast' | 'scenes' | 'publish'
type VoiceInfo = Awaited<ReturnType<typeof window.api.systemVoices>>[number]
type CartoonDraft = {
  title: string; script: string; plannedScript: string; board: CartoonBoard; aspect: CartoonAspect
  style: CartoonStyle; narrator: string; delivery: DeliveryStyle; captions: boolean
  minimum: number; topic: string; form: StoryForm
}
const initialDraft: CartoonDraft = {
  title: '', script: '', plannedScript: '', board: { cast: [], scenes: [] },
  aspect: 'portrait9x16', style: 'illustrated', narrator: 'female', delivery: 'story', captions: true,
  minimum: 0, topic: '', form: 'mystery'
}
const DRAFT_KEY = 'filmify.cartoonDraft.v1'
function readDraft(): CartoonDraft {
  try {
    const stored = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
    return stored && typeof stored.script === 'string' && Array.isArray(stored.board?.cast) && Array.isArray(stored.board?.scenes)
      ? { ...initialDraft, ...stored } : initialDraft
  } catch { return initialDraft }
}

const filename = (path: string) => path.split(/[\\/]/).at(-1)
const imageFile = /\.(png|jpe?g|webp|gif|apng)$/i
const soundFile = /\.(wav|m4a|mp3|aac|ogg|flac|webm)$/i

function Options({ values, prefix }: { values: readonly string[]; prefix: string }) {
  const t = useEditor((s) => s.t)
  return values.map((value) => <option value={value} key={value}>{t(`${prefix}.${value}`)}</option>)
}

function VoiceOptions({ voices }: { voices: VoiceInfo[] }) {
  const t = useEditor((s) => s.t)
  return <>
    <Options values={['female', 'male', 'none']} prefix="cartoon.voice" />
    {voices.length > 0 && <optgroup label={t('cartoon.systemVoices')}>
      {voices.map((voice) => <option key={voice.id} value={`system:${voice.id}`}>{voice.name} · {voice.languageCode}</option>)}
    </optgroup>}
  </>
}

function CastPortrait({ look }: { look: (typeof CAST_LOOKS)[number] }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) drawCastPortrait(ctx, { ...newCartoonActor('', 0), ...look })
  }, [look])
  return <canvas ref={canvas} width={68} height={56} aria-hidden />
}

export function CartoonPage() {
  const t = useEditor((s) => s.t)
  const lang = useEditor((s) => s.lang)
  const [data, set] = useState(readDraft)
  const [mode, setMode] = useState<Mode>('story')
  const [selected, setSelected] = useState('')
  const [actorId, setActorId] = useState('')
  const [playing, setPlaying] = useState(false)
  const [voices, setVoices] = useState<VoiceInfo[]>([])
  const [sound, setSound] = useState('')
  const [auditioning, setAuditioning] = useState(false)
  const [status, setStatus] = useState<{ stage: 'voice' | 'video'; progress: number }>()
  const [error, setError] = useState('')
  const [writer, setWriter] = useState<TextModel | null>(null)
  const [writing, setWriting] = useState(false)
  const alive = useRef(true)
  const renderJob = useRef<AbortController | null>(null)
  const voiceJob = useRef<AbortController | null>(null)
  const scriptFile = useRef<HTMLInputElement>(null)
  const patch = (changes: Partial<CartoonDraft>) => set((current) => ({ ...current, ...changes }))
  const { title, script, board, aspect, style, narrator, delivery, captions, minimum, topic, form } = data
  const active = board.scenes.find((scene) => scene.id === selected) ?? board.scenes[0]
  const actor = board.cast.find((person) => person.id === actorId) ?? board.cast[0]
  const activeIndex = active ? board.scenes.indexOf(active) : 0
  const sample = useMemo(() => planCartoon(CARTOON_SAMPLE[lang].script), [lang])
  const sampleScene = active ?? sample.scenes[0]
  const sampleCast = active ? board.cast : sample.cast
  const dirty = !!board.scenes.length && script !== data.plannedScript
  const takes = board.scenes.filter((scene) => scene.include)
  const minimumShot = minimum / Math.max(1, takes.length)
  const estimate = Math.ceil(takes.reduce((sum, shot) => sum + cartoonRehearsal(shot, minimumShot).duration, 0))
  const tooMany = takes.length > CARTOON_MAX_SCENES
  const hasUnnamedCast = board.cast.some((person) => !person.name.trim()) ||
    new Set(board.cast.map((person) => person.name.trim().toLocaleLowerCase())).size < board.cast.length

  useEffect(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(data)) } catch { /* The open draft can still be edited. */ }
  }, [data])
  useEffect(() => {
    alive.current = true
    void window.api.systemVoices().then((list) => { if (alive.current) setVoices(list) }).catch(() => undefined)
    void window.api.aiSettings().then((settings) => { if (alive.current) setWriter(textModel(settings)) }).catch(() => undefined)
    return () => { alive.current = false; renderJob.current?.abort(); voiceJob.current?.abort() }
  }, [])
  useEffect(() => () => { if (sound.startsWith('blob:')) URL.revokeObjectURL(sound) }, [sound])

  const newBoard = (text: string, name = title) => {
    const next = planCartoon(text, board.cast.filter((person) => person.name.trim()))
    patch({ title: name, script: text, plannedScript: text, board: next })
    setSelected(next.scenes[0]?.id ?? '')
    setMode(next.scenes.length ? 'scenes' : 'story')
    setPlaying(false)
    setSound('')
    setError('')
  }
  const loadSample = () => {
    const example = CARTOON_SAMPLE[lang]
    const next = planCartoon(example.script)
    patch({ title: example.title, script: example.script, plannedScript: example.script, board: next })
    setSelected(next.scenes[0].id)
    setActorId(next.cast[0]?.id ?? '')
    setMode('scenes')
    setPlaying(false)
    setSound('')
    setError('')
  }
  const editScene = (change: Partial<CartoonScene>) => {
    if (!active) return
    set((current) => ({ ...current, board: { ...current.board,
      scenes: current.board.scenes.map((scene) => scene.id === active.id ? { ...scene, ...change } : scene) } }))
  }
  const selectShot = (id: string) => { setSelected(id); setMode('scenes'); setPlaying(false); setSound('') }
  const moveScene = (delta: number) => {
    const target = activeIndex + delta
    if (!active || target < 0 || target >= board.scenes.length) return
    const rest = board.scenes.filter((scene) => scene.id !== active.id)
    rest.splice(target, 0, active)
    patch({ board: { ...board, scenes: rest } })
  }
  const addScene = () => {
    if (board.scenes.length >= CARTOON_MAX_SCENES) return
    const shot: CartoonScene = { id: crypto.randomUUID(), lines: [], cast: [], location: 'village', camera: 'medium', action: 'listen', include: true }
    patch({ board: { ...board, scenes: [...board.scenes, shot] } })
    selectShot(shot.id)
  }
  const addActor = (look?: Pick<CartoonActor, 'hair' | 'skin' | 'outfit'>) => {
    if (board.cast.length >= CARTOON_MAX_CAST) return
    let number = board.cast.length + 1
    while (board.cast.some((person) => person.name === `${t('cartoon.character')} ${number}`)) number++
    const person = { ...newCartoonActor(`${t('cartoon.character')} ${number}`, board.cast.length), ...look }
    patch({ board: { ...board, cast: [...board.cast, person] } })
    setActorId(person.id)
    setMode('cast')
  }
  const editActor = (change: Partial<CartoonActor>) => {
    if (!actor) return
    setSound('')
    patch({ board: { ...board, cast: board.cast.map((person) => person.id === actor.id ? { ...person, ...change } : person) } })
  }
  const draftScript = async (useAI: boolean) => {
    if (!topic.trim() || writing || (useAI && !writer)) return
    const language = cartoonLanguage(topic)
    setWriting(true)
    setError('')
    try {
      const result = useAI && writer ? await writeCartoon(writer, topic, form, minimum || 30, language) : cartoonStarter(topic, form, language)
      if (alive.current) patch(result)
    } catch (error) {
      if (alive.current) setError(error instanceof Error ? error.message : t('cartoon.buildError'))
    } finally {
      if (alive.current) setWriting(false)
    }
  }
  const audioSource = (text: string, selection: string, speed: number, signal: AbortSignal) => {
    if (selection === 'none') return Promise.resolve(null)
    if (selection.startsWith('system:')) return window.api.systemSpeak(text, selection.slice(7), speed).then((result) => result.path)
    return speakLocal(text, cartoonLanguage(text), selection === 'male' ? 'male' : 'female', delivery, speed, signal)
  }
  const listen = async (person?: CartoonActor) => {
    if (voiceJob.current || renderJob.current) return
    const ctrl = new AbortController()
    voiceJob.current = ctrl
    setAuditioning(true)
    setSound('')
    setError('')
    try {
      const voice = person?.voice ?? narrator
      const words = active?.lines.find((line) => line.actor === person?.id)?.text ||
        (lang === 'bn' ? 'চলো, গল্পটা এখান থেকেই শুরু করি।' : 'Come on, this is where the story begins.')
      if (voice.startsWith('system:')) {
        const result = await window.api.systemSpeak(words, voice.slice(7), person?.rate ?? 1)
        if (!ctrl.signal.aborted) setSound(mediaURL(result.path))
      } else if (voice !== 'none') {
        const blob = await previewLocal(words, cartoonLanguage(words), voice === 'male' ? 'male' : 'female', delivery, ctrl.signal, person?.rate)
        if (!ctrl.signal.aborted) setSound(URL.createObjectURL(blob))
      }
    } catch (reason) {
      if (!ctrl.signal.aborted) setError(reason instanceof Error ? reason.message : t('cartoon.voiceError'))
    } finally {
      voiceJob.current = null
      if (!ctrl.signal.aborted) setAuditioning(false)
    }
  }
  const choose = async (type: 'background' | 'recording') => {
    setError('')
    try {
      const [path] = await window.api.openMedia()
      if (!path) return
      if (!(type === 'background' ? imageFile : soundFile).test(path)) { setError(t(`cartoon.${type}Error`)); return }
      editScene({ [type]: path })
    } catch { setError(t(`cartoon.${type}Error`)) }
  }
  const make = async () => {
    if (!takes.length || tooMany || dirty || hasUnnamedCast || renderJob.current || voiceJob.current || writing) return
    const ctrl = new AbortController()
    renderJob.current = ctrl
    setPlaying(false)
    setSound('')
    setError('')
    setStatus({ stage: 'voice', progress: 0 })
    useEditor.setState({ studioBusy: true })
    try {
      const opened = await buildAndOpenDraft(async () => {
        try {
          return await buildCartoon({ title: title.trim() || t('cartoon.untitled'), board, aspect, style, captions, minimumDuration: minimum,
            signal: ctrl.signal,
            speak: (text, speaker) => audioSource(text, speaker?.voice ?? narrator, speaker?.rate ?? 1, ctrl.signal),
            onProgress: (stage, progress) => setStatus({ stage, progress }) })
        } catch (reason) {
          if (!ctrl.signal.aborted) setError(reason instanceof Error ? reason.message : t('cartoon.buildError'))
          return null
        }
      })
      if (opened) useEditor.getState().setPage('editor')
    } finally {
      releaseNarrator()
      renderJob.current = null
      setStatus(undefined)
      useEditor.setState({ studioBusy: false })
    }
  }

  const voiceChoices = <VoiceOptions voices={voices} />
  const valid = !!takes.length && !tooMany && !dirty && !hasUnnamedCast && !status && !auditioning && !writing
  return <div className="page cartoon" data-testid="cartoon-studio">
    <header className="cartoon-header">
      <div>
        <h1>{t('cartoon.title')}</h1>
        <p>{t('cartoon.intro')}</p>
      </div>
      <div className="cartoon-header-actions">
        <button type="button" disabled={!!status} title={t('cartoon.guide')} aria-label={t('cartoon.guide')}
          onClick={() => startTour('cartoonStudio')} data-testid="cartoon-guide"><Icon name="help" size={19} /></button>
        <button type="button" className="primary cartoon-create" disabled={!valid} onClick={() => void make()} data-testid="cartoon-create">
          <Icon name="play" size={19} /> {t('cartoon.create')}
        </button>
      </div>
    </header>

    {(status || error || tooMany || dirty || hasUnnamedCast) && <div className="cartoon-feedback">
      {status && <div role="status" className="cartoon-progress">
        <span>{t(`cartoon.progress.${status.stage}`)}</span>
        <progress max={1} value={status.progress} aria-label={t('cartoon.progress.label')} />
        <button onClick={() => renderJob.current?.abort()}>{t('common.cancel')}</button>
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
      {dirty && <p>{t('cartoon.replan')}</p>}
      {tooMany && <p>{t('cartoon.sceneLimit').replace('%d', String(CARTOON_MAX_SCENES))}</p>}
      {hasUnnamedCast && <p>{t('cartoon.uniqueNames')}</p>}
    </div>}

    {board.scenes.length > 0 && <div className="cartoon-strip" aria-label={t('cartoon.scenes')}>
      {board.scenes.map((scene, index) => <button type="button" key={scene.id} onClick={() => selectShot(scene.id)}
        disabled={!!status} aria-pressed={active?.id === scene.id} data-testid={`cartoon-shot-${index + 1}`}>
        <strong>{index + 1} · {t(`cartoon.location.${scene.location}`)}</strong>
        <span>{scene.include ? scene.lines[0]?.text ?? t('cartoon.lines') : t('cartoon.excluded')}</span>
      </button>)}
    </div>}

    <div className="cartoon-layout">
      <section className="cartoon-card cartoon-board" aria-label={t('cartoon.board')}>
        <div className="cartoon-tabs" aria-label={t('cartoon.board')}>
          {(['story', 'cast', 'scenes', 'publish'] as const).map((tab) => <button type="button" key={tab} disabled={!!status || writing}
            data-testid={`cartoon-tab-${tab}`} aria-pressed={mode === tab} onClick={() => { setMode(tab); setSound('') }}>{t(`cartoon.${tab}`)}</button>)}
        </div>
        <fieldset disabled={!!status || auditioning || writing}>
          {mode === 'story' && <>
            <details className="cartoon-scene-media">
              <summary>{t('cartoon.scriptStarter')}</summary>
              <div className="cartoon-starter">
                <label>{t('cartoon.topic')}<input type="text" maxLength={100} value={topic} data-testid="cartoon-topic"
                  onChange={(event) => patch({ topic: event.target.value })} /></label>
                <label>{t('cartoon.form')}<select value={form} onChange={(event) => patch({ form: event.target.value as StoryForm })}>
                  <Options values={STORY_FORMS} prefix="cartoon.form" />
                </select></label>
                <div className="cartoon-button-row">
                  <button type="button" disabled={!topic.trim()} data-testid="cartoon-write-local" onClick={() => void draftScript(false)}>{t('cartoon.writeLocal')}</button>
                  {writer && <button type="button" disabled={!topic.trim()} onClick={() => void draftScript(true)}>{t('cartoon.writeAI')}</button>}
                </div>
                {writing && <p className="hint" role="status">{t('cartoon.writing')}</p>}
              </div>
            </details>
            <label>{t('cartoon.storyTitle')}<input type="text" value={title} maxLength={100} onChange={(event) => patch({ title: event.target.value })} /></label>
            <label>{t('cartoon.script')}
              <textarea data-testid="cartoon-script" value={script} maxLength={CARTOON_MAX_SCRIPT} rows={10}
                onChange={(event) => patch({ script: event.target.value })} placeholder={t('cartoon.scriptExample')} />
            </label>
            <p className="hint">{t('cartoon.scriptHelp')}</p>
            <input hidden type="file" accept=".txt,.md,text/plain,text/markdown" ref={scriptFile} onChange={async (event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!file) return
              try {
                if (file.size > CARTOON_MAX_SCRIPT * 4 || !/\.(txt|md)$/i.test(file.name)) throw new Error()
                const text = await file.text()
                if (text.length > CARTOON_MAX_SCRIPT) throw new Error()
                patch({ script: text })
                setError('')
              } catch { setError(t('cartoon.scriptError').replace('%d', String(CARTOON_MAX_SCRIPT))) }
            }} />
            <div className="cartoon-button-row">
              <button type="button" onClick={() => scriptFile.current?.click()}>{t('cartoon.importScript')}</button>
              <button type="button" onClick={loadSample}>{t('cartoon.sample')}</button>
              <button type="button" className="secondary" onClick={() => newBoard(script)} disabled={!script.trim()} data-testid="cartoon-plan">
                {t(dirty || board.scenes.length ? 'cartoon.rebuild' : 'cartoon.plan')}
              </button>
            </div>
          </>}

          {mode === 'cast' && <>
            <div className="cartoon-button-row">
              <button type="button" onClick={() => addActor()} disabled={board.cast.length >= CARTOON_MAX_CAST} data-testid="cartoon-add-actor">
                <Icon name="plus" size={16} /> {t('cartoon.addActor')}
              </button>
              {actor && <select aria-label={t('cartoon.character')} value={actor.id} onChange={(event) => { setActorId(event.target.value); setSound('') }}>
                {board.cast.map((person) => <option key={person.id} value={person.id}>{person.name || t('cartoon.character')}</option>)}
              </select>}
            </div>
            <div className="cartoon-cast-looks" aria-label={t('cartoon.looks')}>
              {CAST_LOOKS.map(({ id, ...look }, index) => <button type="button" key={id}
                onClick={() => actor ? editActor(look) : addActor(look)} data-testid={`cartoon-look-${id}`}>
                <CastPortrait look={CAST_LOOKS[index]} /><span>{t(`cartoon.look.${id}`)}</span>
              </button>)}
            </div>
            {actor && <>
              <label>{t('cartoon.name')}<input type="text" value={actor.name} maxLength={29} onChange={(event) => editActor({ name: event.target.value })} /></label>
              <div className="cartoon-pair cartoon-appearance">
                <label>{t('cartoon.hair')}<select value={actor.hair} onChange={(event) => editActor({ hair: event.target.value as CartoonActor['hair'] })}>
                  <Options values={CARTOON_HAIR} prefix="cartoon.hair" />
                </select></label>
                <label>{t('cartoon.outfit')}<input aria-label={t('cartoon.outfit')} type="color" value={actor.outfit} onChange={(event) => editActor({ outfit: event.target.value })} /></label>
                <label>{t('cartoon.skin')}<input aria-label={t('cartoon.skin')} type="color" value={actor.skin} onChange={(event) => editActor({ skin: event.target.value })} /></label>
              </div>
              <label>{t('cartoon.characterVoice')}<select value={actor.voice} data-testid="cartoon-character-voice"
                onChange={(event) => editActor({ voice: event.target.value })}>{voiceChoices}</select></label>
              <label>{t('cartoon.voiceSpeed')}<select value={actor.rate} onChange={(event) => editActor({ rate: Number(event.target.value) })}>
                <option value={.88}>{t('cartoon.rate.slow')}</option><option value={1}>{t('cartoon.rate.normal')}</option><option value={1.12}>{t('cartoon.rate.fast')}</option>
              </select></label>
              <button type="button" disabled={actor.voice === 'none'} onClick={() => void listen(actor)}>{t('cartoon.listen')}</button>
            </>}
            <div className="cartoon-preview-options">
              <label>{t('cartoon.narrator')}<select value={narrator} data-testid="cartoon-narrator" onChange={(event) => { patch({ narrator: event.target.value }); setSound('') }}>{voiceChoices}</select></label>
              <NarrationDelivery value={delivery} onChange={(value) => { patch({ delivery: value }); setSound('') }} />
              <button type="button" disabled={narrator === 'none'} onClick={() => void listen()}>{t('cartoon.listenNarrator')}</button>
            </div>
          </>}

          {mode === 'scenes' && <>
            <div className="cartoon-button-row">
              {active && <strong>{t('cartoon.sceneOf').replace('%s', `${activeIndex + 1}/${board.scenes.length}`)}</strong>}
              <button type="button" onClick={addScene} disabled={board.scenes.length >= CARTOON_MAX_SCENES}><Icon name="plus" size={16} /> {t('cartoon.addScene')}</button>
            </div>
            {active && <>
              <div className="cartoon-pair">
                <label>{t('cartoon.location')}<select value={active.location} data-testid="cartoon-location"
                  onChange={(event) => editScene({ location: event.target.value as CartoonScene['location'] })}>
                  <Options values={CARTOON_LOCATIONS} prefix="cartoon.location" />
                </select></label>
                <label>{t('cartoon.camera')}<select value={active.camera}
                  onChange={(event) => editScene({ camera: event.target.value as CartoonScene['camera'] })}>
                  <Options values={CARTOON_CAMERAS} prefix="cartoon.camera" />
                </select></label>
                <label>{t('cartoon.action')}<select value={active.action} data-testid="cartoon-action"
                  onChange={(event) => editScene({ action: event.target.value as CartoonScene['action'] })}>
                  <Options values={CARTOON_ACTIONS} prefix="cartoon.action" />
                </select></label>
                <label>{t('cartoon.prop')}<select value={active.prop ?? 'none'}
                  onChange={(event) => editScene({ prop: event.target.value as CartoonScene['prop'] })}>
                  <Options values={CARTOON_PROPS} prefix="cartoon.prop" />
                </select></label>
              </div>
              <label>{t('cartoon.lines')}
                <textarea rows={4} key={active.id} data-testid="cartoon-lines" maxLength={CARTOON_MAX_SCRIPT}
                  defaultValue={active.lines.map(({ text, actor }) => {
                    const name = board.cast.find((person) => person.id === actor)?.name
                    return name ? `${name}: ${text}` : text
                  }).join('\n')}
                  onChange={(event) => editScene({ lines: parseCartoonLines(event.target.value, (name) =>
                    board.cast.find((person) => person.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())?.id) })} />
              </label>
              <label>{t('cartoon.sceneLength')}<input type="number" value={active.minimumSeconds ?? ''} placeholder={t('cartoon.autoLength')}
                min={2.5} max={120} step={0.5} data-testid="cartoon-scene-length"
                onChange={(event) => {
                  const value = event.target.valueAsNumber
                  editScene({ minimumSeconds: Number.isFinite(value) && value > 0 ? Math.min(120, value) : undefined })
                }} /></label>
              {board.cast.length > 0 && <div className="cartoon-checks" role="group" aria-label={t('cartoon.onScreen')}>
                <strong>{t('cartoon.onScreen')}</strong>
                {board.cast.map((person) => <label className="cartoon-check" key={person.id}>
                  <input type="checkbox" checked={active.cast.includes(person.id)}
                    disabled={!active.cast.includes(person.id) && active.cast.length >= CARTOON_MAX_ONSCREEN}
                    onChange={(event) => editScene({ cast: event.target.checked ? [...active.cast, person.id] : active.cast.filter((id) => id !== person.id) })} />
                  {person.name || t('cartoon.character')}
                </label>)}
              </div>}
              <details className="cartoon-scene-media">
                <summary>{t('cartoon.sceneMedia')}</summary>
                {(['background', 'recording'] as const).map((kind) => <div className="cartoon-button-row" key={kind}>
                  <button type="button" onClick={() => void choose(kind)} data-testid={`cartoon-pick-${kind}`}>{t(`cartoon.choose.${kind}`)}</button>
                  {active[kind] && <><span title={active[kind]}>{filename(active[kind])}</span>
                    <button type="button" onClick={() => editScene({ [kind]: undefined })} aria-label={t(`cartoon.remove.${kind}`)}><Icon name="close" size={15} /></button></>}
                </div>)}
              </details>
              <div className="cartoon-button-row">
                <label className="cartoon-check"><input type="checkbox" checked={active.include} onChange={(event) => editScene({ include: event.target.checked })}
                  data-testid="cartoon-include" /> {t('cartoon.include')}</label>
                <button type="button" disabled={activeIndex === 0} onClick={() => moveScene(-1)} title={t('cartoon.earlier')}>{t('cartoon.earlier')}</button>
                <button type="button" disabled={activeIndex === board.scenes.length - 1} onClick={() => moveScene(1)} title={t('cartoon.later')}>{t('cartoon.later')}</button>
              </div>
            </>}
          </>}
          {mode === 'publish' && <CartoonPublish title={title} board={board} scene={active} aspect={aspect} style={style} />}
        </fieldset>
        {auditioning && <p className="hint" role="status">{t('cartoon.progress.voice')}</p>}
        {sound && <audio src={sound} autoPlay controls aria-label={t('cartoon.listen')} />}
      </section>

      <section className="cartoon-card cartoon-screen" aria-label={t('cartoon.preview')}>
        <header>
          <h2>{t(active ? 'cartoon.preview' : 'cartoon.sampleView')}</h2>
          <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={playing}
            disabled={!!status} data-testid="cartoon-play">{t(playing ? 'desk.pause' : 'desk.play')}</button>
        </header>
        <div className={`cartoon-stage cartoon-${aspect}`}>
          <CartoonPreview scene={sampleScene} cast={sampleCast} aspect={aspect} style={style} playing={playing} minimum={active ? minimumShot : 0} />
        </div>
        <fieldset className="cartoon-pair" disabled={!!status}>
          <label>{t('cartoon.style')}<select value={style} data-testid="cartoon-style" onChange={(event) => patch({ style: event.target.value as CartoonStyle })}>
            <Options values={CARTOON_STYLES} prefix="cartoon.style" />
          </select></label>
          <label>{t('asset.aspect')}<select value={aspect} data-testid="cartoon-aspect" onChange={(event) => patch({ aspect: event.target.value as CartoonAspect })}>
            {CARTOON_ASPECTS.map((value) => <option value={value} key={value}>{ASPECTS[value].label}</option>)}
          </select></label>
          <label>{t('cartoon.minimumDuration')}<select value={minimum} data-testid="cartoon-duration" onChange={(event) => patch({ minimum: Number(event.target.value) })}>
            <option value={0}>{t('cartoon.autoLength')}</option>
            {[15, 30, 60, 120].map((seconds) => <option key={seconds} value={seconds}>{seconds}s</option>)}
          </select></label>
          {takes.length > 0 && <p className="hint cartoon-estimate">{t('cartoon.estimate').replace('%s', `${estimate}s`)}</p>}
          <label className="cartoon-check"><input type="checkbox" checked={captions} onChange={(event) => patch({ captions: event.target.checked })} /> {t('cartoon.captions')}</label>
        </fieldset>
      </section>
    </div>
  </div>
}
