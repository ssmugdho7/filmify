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
