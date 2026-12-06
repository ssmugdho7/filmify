import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  canvasSize, contentKind, contentValue, fileURLToPath, newProject, parseProject, pathToFileURL, projectDuration, serializeProject
} from '@engine/model'

const samples = resolve(__dirname, '../../../../shared/samples')
const swiftText = readFileSync(resolve(samples, 'swift-project.json'), 'utf8')

describe('project files shared with the macOS app', () => {
  it('reads every layer of a project the Swift app wrote', () => {
    const p = parseProject(swiftText)
    expect(p.name).toBe('Sample')
    expect(canvasSize(p)).toEqual({ width: 1080, height: 1920 })
    expect(p.media.map((m) => m.kind)).toEqual(['image', 'video', 'audio'])
    expect(fileURLToPath(p.media[1].url)).toBe('/tmp/clip one.mp4')
    const kinds = p.tracks.flatMap((t) => t.clips.map((c) => contentKind(c.content)))
    expect(kinds).toEqual(['media', 'media', 'text', 'shape', 'gradient', 'solid', 'logo', 'carousel', 'visualizer', 'media'])
    const v = p.tracks[0].clips[0]
    expect(v.speedRamp).toEqual([1, 2, 1])
    expect(v.transitionIn).toBe('whipPan')
    expect(v.keyframes[1].easing).toBe('linear')
    const text = contentValue(p.tracks[1].clips[0].content, 'text')!
    expect(text.text).toContain('নতুন অফার')
    expect(text.stroke).toEqual({ r: 0, g: 0, b: 0, a: 1 })
    expect(text.background).toBeUndefined()
    expect(p.captions[0].words[0].text).toBe('হ্যালো')
    expect(p.duckLevel).toBe(0.25)
  })

  it('writes back exactly what the Swift app wrote', () => {
    const out = serializeProject(parseProject(swiftText))
    expect(JSON.parse(out)).toEqual(JSON.parse(swiftText))
    // The Swift test suite opens this file to prove the reverse direction (ProjectFileTests.opensDesktopProject).
    const path = resolve(samples, 'desktop-project.json')
    if (process.env.CHALCHITRA_WRITE_SHARED === '1') writeFileSync(path, out)
    else expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(JSON.parse(out))
  })

  it('opens old or minimal files with defaults filled in', () => {
    const p = parseProject('{"name":"Old","tracks":[{"kind":"visual","name":"V","clips":[{"content":{"text":{"_0":{"text":"hi"}}},"start":1,"duration":2}]}]}')
    const c = p.tracks[0].clips[0]
    expect(c.speed).toBe(1)
    expect(c.baseTransform).toEqual({ x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 })
    expect(contentValue(c.content, 'text')!.fontSize).toBe(96)
    expect(p.aspect).toBe('landscape16x9')
    expect(projectDuration(p)).toBe(3)
  })

  it('writes every key Swift requires for a new project', () => {
    const json = JSON.parse(serializeProject(newProject()))
    for (const k of ['name', 'aspect', 'fps', 'background', 'media', 'tracks', 'captions', 'captionStyle']) expect(json).toHaveProperty(k)
    for (const t of json.tracks) for (const k of ['id', 'kind', 'name', 'clips', 'isMuted', 'isHidden']) expect(t).toHaveProperty(k)
    expect(json.tracks[0].id).toMatch(/^[0-9A-F-]{36}$/)
  })

  it('rounds custom canvas sizes down to even numbers', () => {
    const p = { ...newProject(), customSize: { width: 1001, height: 7 } }
    expect(canvasSize(p)).toEqual({ width: 1000, height: 16 })
  })

  it('converts file paths and URLs on Mac and Windows', () => {
    expect(pathToFileURL('/Users/me/My Video.mp4')).toBe('file:///Users/me/My%20Video.mp4')
    expect(fileURLToPath('file:///Users/me/My%20Video.mp4')).toBe('/Users/me/My Video.mp4')
    expect(pathToFileURL('C:\\Users\\me\\ভিডিও.mp4')).toBe('file:///C:/Users/me/%E0%A6%AD%E0%A6%BF%E0%A6%A1%E0%A6%BF%E0%A6%93.mp4')
    expect(fileURLToPath('file:///C:/Users/me/a%20b.mp4')).toBe('C:/Users/me/a b.mp4')
  })
})
