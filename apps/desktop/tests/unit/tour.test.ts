import { describe, expect, it } from 'vitest'
import { TOURS, back, finishTour, markTip, memoryKV, next, resetAll, searchFeatures, shouldAutoStart, stepsOf, tipFor, titleOf, tourResult } from '../../src/renderer/src/engine/tour'
import { PAGES } from '../../src/renderer/src/engine/intents'

describe('feature tours', () => {
  it('covers every editor tool and page, each step in both languages', () => {
    const editor = TOURS.tours.find((t) => t.id === 'editor')!.features
    for (const f of ['preview', 'timeline', 'split', 'delete', 'speed', 'zoom', 'text', 'stickers', 'transitions', 'effects', 'audio', 'voice', 'captions', 'filters', 'canvas', 'background', 'undo', 'clipbar', 'hooks', 'advanced', 'export']) expect(editor).toContain(f)
    const pages = new Set(TOURS.features.map((f) => f.page))
    for (const p of PAGES) expect(pages.has(p) || p === 'editor').toBe(true)
    for (const f of TOURS.features) {
      expect(f.steps.length).toBeGreaterThan(0)
      for (const s of f.steps) {
        expect(s.title.en && s.title.bn && s.text.en && s.text.bn).toBeTruthy()
        expect(/[ঀ-৿]/.test(s.text.bn)).toBe(true)
        expect(PAGES).toContain(s.page)
        expect(s.target).toMatch(/^(\[data-testid=[a-z0-9-]+\]|\.[a-z-]+)$/)
      }
    }
    expect(stepsOf('editor').length).toBeGreaterThanOrEqual(editor.length)
    expect(stepsOf('zoom')).toHaveLength(1)
    expect(titleOf('editor')!.en).toBe('Editor tour')
  })

  it('remembers skip and finish, and resets', () => {
    const kv = memoryKV()
    expect(shouldAutoStart(kv, 'editor')).toBe(true)
    finishTour(kv, 'editor', 'skipped')
    expect(shouldAutoStart(kv, 'editor')).toBe(false)
    expect(tourResult(kv, 'editor')).toBe('skipped')
    finishTour(kv, 'zoom', 'done')
    expect(tipFor(kv, 'zoom')).not.toBeNull()
    markTip(kv, 'zoom')
    expect(tipFor(kv, 'zoom')).toBeNull()
    kv.set('lang', 'bn')
    resetAll(kv)
    expect(shouldAutoStart(kv, 'editor')).toBe(true)
    expect(tipFor(kv, 'zoom')).not.toBeNull()
    expect(kv.get('lang')).toBe('bn')
  })

  it('replays a single feature and moves back and forward', () => {
    const p = { id: 'transitions', index: 0, total: stepsOf('transitions').length }
    expect(p.total).toBe(2)
    expect(next(p)).toEqual({ ...p, index: 1 })
    expect(next({ ...p, index: 1 })).toBeNull()
    expect(back({ ...p, index: 1 }).index).toBe(0)
    expect(back(p).index).toBe(0)
  })

  it('searches features in English and Bangla', () => {
    expect(searchFeatures('zoom').map((f) => f.id)).toContain('zoom')
    expect(searchFeatures('ট্রানজিশন').map((f) => f.id)).toContain('transitions')
    expect(searchFeatures('')).toHaveLength(TOURS.features.length)
  })
})
