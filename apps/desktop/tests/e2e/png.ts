// A small PNG reader for test screenshots (8-bit RGB/RGBA, not interlaced), so tests need no image library.
import { inflateSync } from 'node:zlib'

export function decodePNG(buf: Buffer): { width: number; height: number; channels: number; data: Uint8Array } {
  let pos = 8, width = 0, height = 0, channels = 0
  const idat: Buffer[] = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8), body = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4)
      if (body[8] !== 8 || body[12] !== 0) throw new Error('unsupported PNG')
      channels = ({ 2: 3, 6: 4 } as Record<number, number>)[body[9]] ?? 0
      if (!channels) throw new Error(`unsupported PNG colour type ${body[9]}`)
    } else if (type === 'IDAT') idat.push(body)
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels
  const out = new Uint8Array(height * stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[row + x - channels] : 0, b = y ? out[row - stride + x] : 0, c = x >= channels && y ? out[row - stride + x - channels] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]
      out[row + x] = (raw[src + x] + pred) & 255
    }
  }
  return { width, height, channels, data: out }
}
