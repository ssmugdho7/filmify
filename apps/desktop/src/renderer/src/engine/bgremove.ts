// "Remove background" for product photos on a plain backdrop (studio white, a wall, a sheet of paper): the colour
// around the edges is taken as the background and everything connected to the edges in a similar colour becomes
// transparent, with a soft edge. Busy backgrounds are left alone (the result says so) rather than eaten into.
// Our own code; no machine-learning model (the good free ones are non-commercial).

export interface BgResult { removed: number; ok: boolean }

/** Works in place on RGBA pixels. `tolerance` is a 0–1 colour distance. */
export function removeBackground(px: Uint8ClampedArray, w: number, h: number, tolerance = 0.12): BgResult {
  // The background colour: the median of the border pixels, per channel.
  const border: number[][] = [[], [], []]
  const push = (i: number) => { for (let c = 0; c < 3; c++) border[c].push(px[i * 4 + c]) }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) }
  for (let y = 1; y < h - 1; y++) { push(y * w); push(y * w + w - 1) }
  const med = border.map((a) => a.sort((p, q) => p - q)[a.length >> 1])
  const dist = (i: number) => Math.hypot(px[i * 4] - med[0], px[i * 4 + 1] - med[1], px[i * 4 + 2] - med[2]) / 441.7
  // A busy border (less than 60 % close to the median) means this is not a plain backdrop.
  let near = 0
  const total = border[0].length
  for (let k = 0; k < total; k++) if (Math.hypot(border[0][k] - med[0], border[1][k] - med[1], border[2][k] - med[2]) / 441.7 < tolerance) near++
  if (near / total < 0.6) return { removed: 0, ok: false }

  const bg = new Uint8Array(w * h)
  const stack: number[] = []
  const seed = (i: number) => { if (!bg[i] && dist(i) < tolerance) { bg[i] = 1; stack.push(i) } }
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1) }
  while (stack.length) {
    const i = stack.pop()!, x = i % w, y = (i - x) / w
    if (x > 0) seed(i - 1)
    if (x < w - 1) seed(i + 1)
    if (y > 0) seed(i - w)
    if (y < h - 1) seed(i + w)
  }
  let removed = 0
  for (let i = 0; i < w * h; i++) {
    if (bg[i]) { px[i * 4 + 3] = 0; removed++; continue }
    // Soft edge: foreground pixels touching the background fade by how close their colour is to it.
    const x = i % w, y = (i - x) / w
    const touches = (x > 0 && bg[i - 1]) || (x < w - 1 && bg[i + 1]) || (y > 0 && bg[i - w]) || (y < h - 1 && bg[i + w])
    if (touches) px[i * 4 + 3] = Math.round(px[i * 4 + 3] * Math.min(1, Math.max(0.25, dist(i) / (tolerance * 2))))
  }
  return { removed, ok: removed > 0 }
}
