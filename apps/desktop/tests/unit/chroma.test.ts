import { describe, expect, it } from 'vitest'
import { keyPixels } from '../../src/renderer/src/engine/chroma'

const key = { keyColor: { r: 0, g: 1, b: 0, a: 1 }, tolerance: 0.25, softness: 0.1 }
const px = (...rgb: number[][]) => Uint8ClampedArray.from(rgb.flatMap((c) => [...c, 255]))

describe('green screen', () => {
  it('removes green, keeps skin, red and grey, and pulls green spill out of edges', () => {
    const d = px([30, 200, 60], [230, 30, 40], [224, 172, 140], [128, 128, 128], [0, 255, 0])
    keyPixels(d, key)
    expect(d[3]).toBe(0) // green screen
    expect(d[7]).toBe(255) // red
    expect(d[11]).toBe(255) // skin tone
    expect(d[15]).toBe(255) // grey (no saturation)
    expect(d[19]).toBe(0)
  })

  it('keys blue when blue is picked', () => {
    const d = px([40, 80, 230], [30, 200, 60])
    keyPixels(d, { ...key, keyColor: { r: 0, g: 0, b: 1, a: 1 } })
    expect(d[3]).toBe(0)
    expect(d[7]).toBe(255)
  })
})

describe('cursor effects', async () => {
  const { cursorAt, zoomAt } = await import('../../src/renderer/src/engine/cursorfx')
  const track = { samples: [{ t: 0, x: 0, y: 0 }, { t: 1, x: 1, y: 0.5 }], clicks: [{ id: 'a', t: 2, x: 0.5, y: 0.5, zoomEnabled: true }] }
  const fx = { highlight: 'ring' as const, highlightColor: { r: 1, g: 1, b: 0, a: 1 }, click: 'ripple' as const, autoZoom: true, zoomAmount: 2 }

  it('interpolates the cursor and zooms in, holds and zooms out around a click', () => {
    expect(cursorAt(track, 0.5)).toEqual({ x: 0.5, y: 0.25 })
    expect(cursorAt(track, 5)).toEqual({ x: 1, y: 0.5 })
    expect(zoomAt(fx, track, 1.9).z).toBe(1)
    expect(zoomAt(fx, track, 2.2).z).toBeCloseTo(1.5, 5)
    expect(zoomAt(fx, track, 3).z).toBe(2)
    expect(zoomAt(fx, track, 4.2).z).toBe(1)
    expect(zoomAt({ ...fx, autoZoom: false }, track, 3).z).toBe(1)
  })
})
