// Filmify's adapter for the bundled jasperliu Motion Kit. It accepts layout data and time only.
'use strict'
const frame = document.getElementById('frame')
let kit
let timeScale = 1

const textCopy = {
  en: { title: 'Make the first frame count', detail: 'A practical guide', label: 'FIELD NOTES', labels: ['Draft', 'Review', 'Launch', 'Follow-up'] },
  bn: { title: 'প্রথম ফ্রেমেই গল্প শুরু হোক', detail: 'সহজ একটি গাইড', label: 'ফিল্ড নোটস', labels: ['ড্রাফট', 'রিভিউ', 'লঞ্চ', 'পরের ধাপ'] }
}
function element(parent, className, bounds, text) {
  const el = document.createElement('div')
  if (className) el.className = className
  if (bounds) Object.assign(el.style, { position: 'absolute', ...bounds })
  if (text) el.textContent = text
  parent.append(el)
  return el
}

function dataFor(settings) {
  const copy = textCopy[settings.lang]
  const title = settings.title || copy.title
  const detail = settings.detail || copy.detail
  const rows = settings.rows.length ? settings.rows : copy.labels.map((label, i) => ({ label, value: [28, 45, 64, 87][i] }))
  const series = rows.map((row, i) => ({ ...row, hot: i === rows.length - 1 }))
  const items = rows.map((row, i) => ({ title: row.label, body: String(row.value), year: String(2024 + i), label: row.label, value: String(row.value) }))
  const card = { kicker: copy.label, title, lead: detail, sub: detail, n: '01', text: title, by: detail, name: title, role: detail,
    value: String(rows[0].value), label: title, cap: detail, mark: title, meta: detail, items,
    left: { label: rows[0].label, text: String(rows[0].value) }, right: { label: rows.at(-1).label, text: String(rows.at(-1).value) } }
  const head = settings.lang === 'bn' ? ['নাম', 'মান'] : ['Name', 'Value']
  const table = { head, rows: rows.map((row) => [row.label, String(row.value)]) }
  const heat = { rows: rows.map((row) => row.label), cols: head, data: rows.map((row) => [row.value, Math.round(row.value * .75)]) }
  return { title, detail, series, items, card, table, heat, rows }
}

function setup(settings) {
  const p = Object.values(window.MK_PRESETS).flat().find((preset) => preset.id === settings.id)
  if (!p) throw new Error('Unknown motion asset.')
  const { title, detail, series, items, card, table, heat, rows } = dataFor(settings)
  frame.replaceChildren()
  const scale = Math.min(innerWidth / 1920, innerHeight / 1080)
  frame.style.transform = 'translate(-50%, -50%) scale(' + scale + ')'
  document.body.style.background = settings.transparent ? 'transparent' : '#111923'
  frame.style.background = settings.transparent ? 'transparent' : 'radial-gradient(ellipse at 80% 30%, #233751, #111923 68%)'
  frame.style.setProperty('--accent', settings.accent)
  kit = new window.MotionKit(frame, { w: 1920, h: 1080 })
  timeScale = 1

  const full = { inset: '0' }
  if (p.cat === 'scene') {
    const fields = { ...card, question: title, answer: detail, label: title,
      takeaway: detail, cap: detail, caption: detail, note: detail, line: detail, source: detail,
      series, funnel: series, items, table, heat, value: rows[0].value }
    kit.scene(p.id, element(frame, '', full), fields, { at: .08 })
    timeScale = p.dur / settings.seconds
  } else if (p.cat === 'type') {
    kit.use(p.id, element(frame, 'asset-type', undefined, title), null, { at: .12 })
  } else if (p.cat === 'layout') {
    kit.use(p.id, element(frame, '', { inset: '112px' }), card, { at: .1 })
  } else if (p.cat === 'chart' || p.cat === 'table') {
    element(frame, 'asset-title', undefined, title)
    const kind = p.params.kind
    const compact = kind === 'donut' || kind === 'gauge'
    const target = element(frame, '', compact ? { left: '720px', top: '286px', width: '460px', height: '460px' } :
      { left: '150px', right: '150px', top: '278px', height: '620px' })
    const chart = compact ? Math.max(0, Math.min(100, rows[0].value)) : kind === 'stacked' ?
      rows.map(({ label, value }) => ({ label, parts: [{ value: value * .65 }, { value: value * .35 }] })) :
      kind === 'heat' ? heat : series
    kit.use(p.id, target, p.cat === 'chart' ? chart : { ...table, head: p.params.noHead ? [] : table.head }, { at: .18 })
  } else {
    if (!settings.transparent) element(frame, 'asset-type', undefined, title)
    if (p.cat === 'transition') {
      kit.use(p.id, null, null, { at: .12, inDur: .4, hold: .09, outDur: .45 })
      timeScale = 1.1 / settings.seconds
    }
    if (p.cat === 'texture') kit.use(p.id, null, null, {})
  }
  kit.tick(0)
  return kit.ready()
}

window.filmifyMotion = {
  setup,
  draw(time) {
    kit.tick(time * timeScale)
    // Capture only after Chromium has painted the updated animation state.
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))
  }
}
