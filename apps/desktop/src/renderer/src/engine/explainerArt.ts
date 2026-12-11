import { explainerFocus, explainerNumber } from './explainerIllustration'

// Portrait illustrations use a shared coordinate system so the moving subject stays registered to its background.
export const ART_WIDTH = 360
export const ART_HEIGHT = 640
export const EXPLAINER_ART = ['topic', 'process', 'compare', 'data', 'technology', 'business', 'learning', 'wellbeing',
  'food', 'energy', 'space', 'travel', 'people', 'canopy', 'bamboo', 'roots', 'trunk', 'water'] as const
export type ExplainerArt = (typeof EXPLAINER_ART)[number]
export type ArtPlate = 'background' | 'subject'

type Point = [number, number]
type Context = CanvasRenderingContext2D

const ink = '#222d2d'
const cream = '#faeeda'
const gold = '#fbc774'
const teal = '#61e0cb'

function path(ctx: Context, points: Point[], fill?: string, stroke?: string, width = 1) {
  ctx.beginPath()
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  if (fill) { ctx.closePath(); ctx.fillStyle = fill; ctx.fill() }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke() }
}

function oval(ctx: Context, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, angle = 0) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
  ctx.fillStyle = fill; ctx.fill()
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke() }
}

function box(ctx: Context, x: number, y: number, w: number, h: number, radius: number, fill: string, stroke?: string) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, radius)
  ctx.fillStyle = fill; ctx.fill()
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke() }
}

function drop(ctx: Context, x: number, y: number, size: number, fill: string) {
  ctx.beginPath()
  ctx.moveTo(x, y - size)
  ctx.bezierCurveTo(x + size * 0.4, y - size * 0.48, x + size * 0.9, y + size * 0.12, x + size * 0.48, y + size * 0.56)
  ctx.quadraticCurveTo(x, y + size * 1.05, x - size * 0.48, y + size * 0.56)
  ctx.bezierCurveTo(x - size * 0.9, y + size * 0.12, x - size * 0.4, y - size * 0.48, x, y - size)
  ctx.fillStyle = fill; ctx.fill()
}

function arrow(ctx: Context, x: number, y: number, angle: number, color: string) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle)
  path(ctx, [[-14, 0], [7, 0], [1, -6], [7, 0], [1, 6]], undefined, color, 2)
  ctx.restore()
}

function backdrop(ctx: Context, top: string, mid: string, bottom: string, glow: string) {
  const gradient = ctx.createLinearGradient(0, 0, 0, ART_HEIGHT)
  gradient.addColorStop(0, top); gradient.addColorStop(0.52, mid); gradient.addColorStop(1, bottom)
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT)
  const light = ctx.createRadialGradient(198, 277, 12, 198, 292, 244)
  light.addColorStop(0, glow); light.addColorStop(1, '#00000000')
  ctx.fillStyle = light; ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT)
}

function paperGrain(ctx: Context, light: string, dark: string) {
  // A fixed seed gives the same pattern in preview and export.
  let seed = 89
  const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  for (let i = 0; i < 2100; i++) {
    ctx.fillStyle = i % 2 ? light : dark
    ctx.fillRect(next() * ART_WIDTH, next() * ART_HEIGHT, 0.4 + next() * 1.15, 0.4 + next() * 0.85)
  }
}

function foliage(ctx: Context, roots: boolean) {
  backdrop(ctx, '#172d2a', '#52785b', '#132720', '#c5a54d78')
  oval(ctx, 274, 202, 34, 34, '#f5cb79')
  oval(ctx, 274, 202, 43, 43, '#ffdf8a27')
  path(ctx, [[0, 306], [51, 261], [90, 277], [170, 229], [224, 254], [260, 249], [360, 307], [360, 393], [0, 393]], '#6a8060')
  path(ctx, [[0, 327], [50, 312], [106, 323], [176, 279], [251, 306], [307, 277], [360, 309], [360, 400], [0, 400]], '#355d45')
  path(ctx, [[0, 356], [94, 349], [182, 358], [255, 345], [360, 350], [360, 560], [0, 560]], roots ? '#82573b' : '#2c4935')
  if (roots) {
    path(ctx, [[0, 402], [95, 425], [162, 408], [262, 440], [360, 416], [360, 565], [0, 565]], '#65422f')
    path(ctx, [[0, 466], [53, 480], [117, 467], [217, 498], [360, 471], [360, 570], [0, 570]], '#52382e')
    for (let i = 0; i < 33; i++) {
      const x = (i * 77 + 23) % 346, y = 374 + (i * 29 % 150)
      oval(ctx, x, y, 2 + i % 5, 1.8 + i % 3, i % 2 ? '#aa7150' : '#4d3a30', undefined, i * 0.2)
    }
  }
  for (let i = 0; i < 25; i++) {
    const x = i * 16, y = 353 + Math.sin(i * 0.4) * 6
    path(ctx, [[x, y + 6], [x + 2, y], [x + 8, y + 6], [x + 8, y - 7]], undefined, '#a6b576', 1.4)
  }
  const shade = ctx.createLinearGradient(0, 452, 0, 640)
  shade.addColorStop(0, '#14262100'); shade.addColorStop(1, '#11201b')
  ctx.fillStyle = shade; ctx.fillRect(0, 452, 360, 188)
  paperGrain(ctx, '#fff9d52c', '#191d2533')
}

function tree(ctx: Context, roots: boolean, scene: number) {
  const trunk: Point[] = [[157, 362], [174, 312], [176, 267], [169, 227], [183, 224], [190, 261], [197, 282], [214, 257], [223, 263], [198, 300], [189, 349], [210, 362]]
  path(ctx, trunk, '#a26b40', ink, 2.5)
  path(ctx, [[170, 355], [186, 321], [184, 274], [181, 236]], undefined, '#d4a666', 3)
  const leaves: [number, number, number, number][] = [[129, 266, 41, 27], [151, 224, 46, 32], [195, 206, 47, 35], [227, 237, 48, 32], [247, 272, 37, 23], [203, 265, 42, 25]]
  leaves.forEach(([x, y, rx, ry], i) => {
    oval(ctx, x + 2, y + 9, rx, ry, '#28483b', ink, (i - 2) * 0.15)
    oval(ctx, x, y, rx, ry, ['#8fad61', '#acbd6c', '#a1bb68', '#86a85b', '#719452', '#66884b'][i], ink, (i - 2) * 0.15)
    path(ctx, [[x - rx * 0.52, y + 1], [x + rx * 0.12, y - 7], [x + rx * 0.51, y - 2]], undefined, '#d5d682', 1.2)
  })
  if (!roots) {
    for (let i = 0; i < 8; i++) oval(ctx, 74 + (i * 61 % 211), 183 + (i * 21 % 145), 2.4, 2.4, '#ffdf8aad')
    return
  }
  const veins: Point[][] = [
    [[178, 357], [161, 379], [145, 400], [118, 411], [92, 424]],
    [[187, 355], [185, 388], [198, 421], [190, 468], [211, 504]],
    [[189, 362], [217, 387], [237, 406], [265, 418], [284, 443]],
    [[164, 376], [132, 377], [106, 393], [73, 400]],
    [[185, 387], [163, 417], [154, 443], [123, 481]],
    [[199, 425], [225, 446], [239, 469], [264, 485]]
  ]
  veins.forEach((line, i) => {
    path(ctx, line, undefined, '#432e27', 6 - i * 0.55)
    path(ctx, line, undefined, '#e4ac68', 3.3 - i * 0.35)
    for (const [x, y] of line.slice(1, -1)) {
      path(ctx, [[x, y], [x - 9, y + 14], [x - 23, y + 19]], undefined, '#c18b56', 1.1)
      path(ctx, [[x, y], [x + 7, y + 9], [x + 21, y + 12]], undefined, '#c18b56', 0.9)
    }
  })
  const water: Point[] = [[124, 452], [219, 481], [273, 456], [92, 434]]
  water.forEach(([x, y], i) => drop(ctx, x, y, i === scene % water.length ? 12 : 5, i === scene % water.length ? teal : '#76bfb087'))
  arrow(ctx, 199, 399, -Math.PI / 2, cream)
}

function bamboo(ctx: Context, scene: number) {
  const stalks = [[107, 164, -14], [148, 211, -6], [183, 225, 2], [221, 191, 15], [255, 146, 21]]
  stalks.forEach(([x, height, lean], i) => {
    const top = 357 - height + 9 * ((scene + i) % 3)
    const width = i % 2 ? 16 : 13
    const shiftAt = (y: number) => x + lean * (357 - y) / (357 - top)
    path(ctx, [[x - width / 2, 361], [x + width / 2, 360], [shiftAt(top) + 4, top], [shiftAt(top) - 4, top - 2]], i % 2 ? '#bdd17c' : '#86ab68', ink, 1.8)
    for (let y = 349, segment = 0; y > top + 7; y -= 31, segment++) {
      const cx = shiftAt(y)
      path(ctx, [[cx - 6, y + 1], [cx + 6, y - 1]], undefined, '#496542', 2.5)
      if (segment < 2) continue
      const side = (i + segment) % 2 ? 1 : -1
      path(ctx, [[cx, y], [cx + 12 * side, y - 10], [cx + 33 * side, y - 23], [cx + 25 * side, y - 9]], '#60894d', ink, 1)
      path(ctx, [[cx + 10 * side, y - 8], [cx + 28 * side, y - 2], [cx + 37 * side, y + 2], [cx + 22 * side, y - 1]], '#9cbd65', ink, 0.8)
    }
  })
}

function technicalBackground(ctx: Context, water: boolean, comparing: boolean) {
  backdrop(ctx, '#172538', comparing ? '#513a55' : '#2c5863', '#131b2b', comparing ? '#bd6c635c' : '#7bbea867')
  for (let x = 18; x < 360; x += 18) {
    for (let y = 164; y < 511; y += 18) oval(ctx, x, y, 0.8, 0.8, '#e5faf83d')
  }
  if (water) {
    path(ctx, [[0, 446], [56, 424], [119, 433], [185, 422], [247, 439], [360, 407], [360, 571], [0, 571]], '#376b75')
    path(ctx, [[0, 484], [70, 450], [132, 471], [203, 457], [283, 468], [360, 442], [360, 571], [0, 571]], '#28495d')
  }
  paperGrain(ctx, '#edffef2b', '#08132944')
}

function waterCycle(ctx: Context, scene: number) {
  oval(ctx, 270, 205, 27, 27, gold)
  const cloud: Point[] = [[100, 256], [124, 238], [148, 249], [172, 258], [184, 274]]
  cloud.forEach(([x, y], i) => oval(ctx, x, y, 28 + i, 23, '#e5ede0'))
  box(ctx, 93, 259, 109, 34, 17, '#e5ede0')
  for (let i = 0; i < 6; i++) drop(ctx, 104 + i * 15, 311 + (i % 3) * 24, i === scene % 6 ? 12 : 6, i === scene % 6 ? teal : '#8cc3da')
  path(ctx, [[44, 466], [116, 364], [150, 394], [191, 344], [247, 431], [308, 467]], '#567b70', ink, 2)
  path(ctx, [[160, 384], [191, 344], [219, 388], [198, 378], [184, 390], [180, 380]], '#eef3de')
  path(ctx, [[193, 389], [197, 411], [176, 425], [182, 443], [213, 459], [199, 477], [130, 494]], undefined, '#a2deca', 6)
  for (let i = 0; i < 3; i++) arrow(ctx, 263 + 11 * i, 385 - 28 * i, -Math.PI / 2, i === scene % 3 ? gold : '#c1d9cb')
}

function diagram(ctx: Context, scene: number, comparing: boolean) {
  const nodes: Point[] = comparing ? [[105, 331], [255, 331]] : [[111, 264], [248, 348], [125, 447]]
  const active = scene % nodes.length
  path(ctx, nodes, undefined, '#a9d7ce', 3)
  if (comparing) arrow(ctx, 181, 331, 0, gold)
  else { arrow(ctx, 171, 300, 0.54, gold); arrow(ctx, 184, 400, 2.46, gold) }
  nodes.forEach(([x, y], i) => {
    const bright = i === active
    box(ctx, x - 50, y - 39, 100, 78, 13, '#172938', '#c4e5d345')
    box(ctx, x - 50, y - 42, 100, 78, 13, bright ? '#e8d4ae' : '#35576b', bright ? gold : '#98cbb7')
    const color = bright ? '#45504d' : '#d9e9d5'
    if (i === 0) {
      for (let k = 0; k < 3; k++) box(ctx, x - 27, y + 9 - 10 * k, 13 + 9 * k, 3, 1.5, color)
      oval(ctx, x + 16, y - 10, 10, 10, bright ? '#c07a42' : teal)
    } else if (i === 1) {
      path(ctx, [[x - 22, y + 9], [x - 5, y - 10], [x + 9, y + 2], [x + 24, y - 16]], undefined, color, 3)
      oval(ctx, x + 24, y - 16, 4, 4, bright ? '#c07a42' : teal)
    } else {
      oval(ctx, x, y - 4, 18, 18, bright ? '#bd7947' : '#457b77')
      path(ctx, [[x - 8, y - 4], [x - 2, y + 3], [x + 10, y - 10]], undefined, cream, 3)
    }
  })
}


const palettes = {
  topic: ['#242840', '#573649', '#f4bd8c'],
  technology: ['#172538', '#294865', '#79dedc'],
  business: ['#222839', '#4c526e', '#ffd289'],
  learning: ['#272237', '#5b466c', '#f2c0ae'],
  wellbeing: ['#1d2d36', '#365e57', '#a8e6b5'],
  food: ['#33252c', '#6c493b', '#ffca84'],
  energy: ['#222745', '#474c68', '#f9df82'],
  space: ['#191d39', '#3e3965', '#cbafff'],
  travel: ['#18313b', '#326477', '#93e2c6'],
  people: ['#382439', '#654963', '#ffbca9'],
  data: ['#20313c', '#345964', '#9ee0da']
} as const
type IllustratedTheme = keyof typeof palettes

function inPalette(art: ExplainerArt): art is IllustratedTheme {
  return Object.hasOwn(palettes, art)
}

function focusLabel(ctx: Context, narration: string, accent: string, y: number, large: boolean) {
  const copy = explainerFocus(narration)
  if (!copy) return
  ctx.font = `700 ${large ? 30 : 21}px "Hind Siliguri", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const rows: string[] = []
  for (const word of copy.split(' ')) {
    const prev = rows.at(-1)
    if (!prev || ctx.measureText(prev + ' ' + word).width > 245) rows.push(word)
    else rows[rows.length - 1] = prev + ' ' + word
  }
  const lines = rows.slice(0, large ? 4 : 2)
  if (lines.length < rows.length) lines[lines.length - 1] += '…'
  const gap = large ? 35 : 24
  const height = lines.length * gap + 24
  box(ctx, 38, y - 16, 284, height, 15, '#111a29e8', '#e7fff033')
  box(ctx, 52, y - 6, 4, height - 20, 2, accent)
  ctx.fillStyle = cream
  lines.forEach((line, i) => ctx.fillText(line, 184, y + 9 + i * gap, 240))
}

function themedSubject(ctx: Context, art: IllustratedTheme, scene: number, narration: string) {
  const [, mid, accent] = palettes[art]
  if (art === 'topic') {
    oval(ctx, 93, 261, 46, 46, '#fcd5a926')
    oval(ctx, 263, 371, 61, 61, '#e4aafd20', '#ffd7e250')
    path(ctx, [[73, 394], [287, 226]], undefined, accent, 2)
    focusLabel(ctx, narration, accent, 294, true)
    return
  }
  box(ctx, 47, 193, 266, 180, 25, '#111a29dc', '#d6ffee39')
  oval(ctx, 180, 294, 66, 66, mid, '#d6ffee68')
  oval(ctx, 180, 294, 78, 78, '#defff408', '#d6ffee35')
  for (let i = 0; i < 6; i++) oval(ctx, 66 + i * 44, 357, 2.2, 2.2, i === scene % 6 ? accent : '#b9d5de40')
  switch (art) {
    case 'technology':
      box(ctx, 116, 252, 128, 85, 10, '#14283d', accent)
      path(ctx, [[118, 270], [242, 270]], undefined, accent, 2)
      path(ctx, [[159, 288], [145, 301], [159, 314]], undefined, cream, 3)
      path(ctx, [[201, 288], [215, 301], [201, 314]], undefined, cream, 3)
      path(ctx, [[187, 286], [174, 315]], undefined, accent, 3)
      break
    case 'business':
      box(ctx, 129, 255, 102, 89, 12, '#1b2737', accent)
      for (const y of [274, 291, 309]) path(ctx, [[146, y], [180, y]], undefined, cream, 2)
      oval(ctx, 211, 314, 26, 26, accent, '#91714d')
      oval(ctx, 211, 314, 16, 16, '#c69a59')
      path(ctx, [[205, 314], [217, 314]], undefined, cream, 3)
      break
    case 'learning':
      path(ctx, [[180, 273], [135, 254], [126, 257], [126, 326], [163, 334], [180, 345],
        [198, 333], [234, 326], [234, 257], [225, 254]], cream, accent, 2)
      path(ctx, [[180, 273], [180, 344]], undefined, mid, 2)
      for (const y of [281, 294, 308]) {
        path(ctx, [[138, y], [168, y + 9]], undefined, mid, 2)
        path(ctx, [[193, y + 9], [222, y]], undefined, mid, 2)
      }
      break
    case 'wellbeing':
      ctx.beginPath()
      ctx.moveTo(180, 338); ctx.bezierCurveTo(145, 316, 125, 290, 144, 270)
      ctx.quadraticCurveTo(162, 252, 180, 276); ctx.quadraticCurveTo(199, 252, 219, 270)
      ctx.bezierCurveTo(238, 290, 215, 315, 180, 338)
      ctx.fillStyle = accent; ctx.fill()
      path(ctx, [[134, 297], [162, 297], [174, 285], [186, 309], [196, 297], [226, 297]], undefined, mid, 3)
      break
    case 'food':
      oval(ctx, 180, 298, 55, 41, accent, cream)
      oval(ctx, 180, 298, 35, 27, '#9a5d48', cream)
      for (let i = 0; i < 7; i++) oval(ctx, 157 + i * 7, 286 + (i * 9) % 22, 5, 3, i % 2 ? '#b3da89' : cream)
      path(ctx, [[117, 263], [117, 329], [117, 283], [109, 280], [108, 264]], undefined, cream, 2)
      path(ctx, [[245, 265], [240, 290], [245, 330]], undefined, cream, 2)
      break
    case 'energy':
      path(ctx, [[191, 241], [146, 303], [173, 303], [167, 349], [218, 283], [191, 283]], accent, cream, 2)
      break
    case 'space':
      ctx.beginPath(); ctx.ellipse(180, 294, 82, 31, -.37, 0, Math.PI * 2); ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke()
      oval(ctx, 180, 294, 34, 34, '#9e89d1', cream)
      oval(ctx, 225, 268, 8, 8, '#f5dd9c')
      oval(ctx, 161, 286, 11, 6, '#7661a1')
      oval(ctx, 192, 310, 10, 8, '#8064aa')
      break
    case 'travel':
      path(ctx, [[118, 321], [144, 311], [166, 326], [191, 290], [215, 302], [242, 273]], undefined, accent, 4)
      oval(ctx, 121, 321, 7, 7, cream)
      drop(ctx, 241, 267, 17, accent)
      oval(ctx, 241, 268, 4, 4, mid)
      break
    case 'people':
      for (const [x, y] of [[144, 298], [180, 275], [216, 298]]) {
        oval(ctx, x, y, 13, 13, accent)
        box(ctx, x - 20, y + 16, 40, 24, 12, cream)
      }
      break
    case 'data': {
      const number = explainerNumber(narration)
      if (number) {
        ctx.font = '700 43px "Hind Siliguri", sans-serif'
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = accent
        ctx.fillText(number, 180, 297, 139)
      } else {
        box(ctx, 137, 252, 86, 85, 11, '#18313c', accent)
        for (const y of [274, 294, 314]) {
          oval(ctx, 153, y, 3, 3, accent)
          path(ctx, [[166, y], [208, y]], undefined, cream, 2)
        }
      }
      break
    }
  }
  focusLabel(ctx, narration, accent, 398, false)
}

export function drawExplainerPlate(ctx: Context, art: ExplainerArt, scene: number, plate: ArtPlate, narration: string, image?: ImageBitmap) {
  ctx.save()
  const yScale = ctx.canvas.height / ART_HEIGHT
  const wide = ctx.canvas.width / ctx.canvas.height > 1.3
  const background = plate === 'background'
  const xScale = background ? ctx.canvas.width / ART_WIDTH : yScale
  if (!background) ctx.translate((wide ? ctx.canvas.width * .28 : ctx.canvas.width * .5) - ART_WIDTH * xScale / 2, 0)
  ctx.scale(xScale, yScale)
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  if (plate === 'background') {
    if (art === 'canopy' || art === 'bamboo' || art === 'roots' || art === 'trunk') foliage(ctx, art === 'roots')
    else if (inPalette(art)) {
      const [top, mid, accent] = palettes[art]
      backdrop(ctx, top, mid, '#121a28', accent + '37')
      paperGrain(ctx, '#fff7dd26', '#11172636')
    } else technicalBackground(ctx, art === 'water', art === 'compare')
    if (wide) {
      const shade = ctx.createLinearGradient(70, 0, 350, 0)
      shade.addColorStop(0, '#10182200'); shade.addColorStop(1, '#121a27ec')
      ctx.fillStyle = shade; ctx.fillRect(0, 0, 360, 640)
    }
  } else if (image) {
    const width = 292, height = 290
    const scale = Math.min(width / image.width, height / image.height)
    const w = image.width * scale, h = image.height * scale
    box(ctx, 176 - w / 2 - 4, 339 - h / 2 - 4, w + 16, h + 16, 15, '#101d28b5')
    ctx.save()
    ctx.beginPath(); ctx.roundRect(180 - w / 2, 331 - h / 2, w, h, 11); ctx.clip()
    ctx.drawImage(image, 180 - w / 2, 331 - h / 2, w, h)
    ctx.restore()
  } else if (art === 'canopy' || art === 'roots') tree(ctx, art === 'roots', scene)
  else if (art === 'bamboo') bamboo(ctx, scene)
  else if (art === 'trunk') {
    box(ctx, 109, 180, 142, 319, 61, '#553d31', ink)
    box(ctx, 124, 190, 112, 297, 49, '#bb8953', '#efd395')
    for (let i = 0; i < 5; i++) {
      const x = 144 + i * 18
      box(ctx, x - 4, 219, 8, 236, 4, '#677d61')
      for (let j = 0; j < 3; j++) drop(ctx, x, 251 + j * 73 + (i * 17 % 24), i === scene % 5 ? 8 : 4, teal)
    }
    arrow(ctx, 272, 333, -Math.PI / 2, cream)
  } else if (art === 'water') waterCycle(ctx, scene)
  else if (inPalette(art)) themedSubject(ctx, art, scene, narration)
  else {
    ctx.save(); ctx.scale(.9, .76); ctx.translate(20, 9)
    diagram(ctx, scene, art === 'compare')
    ctx.restore()
    focusLabel(ctx, narration, art === 'compare' ? '#efc6e4' : teal, 398, false)
  }
  ctx.restore()
}

export const EXPLAINER_SUBJECT_MOTION = {
  entrance: { x: 0.5, y: 0.526, scale: 0.95, opacity: 0.18 },
  settle: { x: 0.5, y: 0.5, scale: 1, opacity: 1 },
  exit: { x: 0.5, y: 0.493, scale: 1.04, opacity: 1 }
}
