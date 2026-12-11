import type { CartoonActor, CartoonLocation, CartoonProp, CartoonScene, CartoonStyle } from './cartoonStory'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
type Paint = string | CanvasGradient
const INK = '#263133'
const PAPER = '#ffefd2'
const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n))

function fill(ctx: Ctx, color: Paint, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

function ellipse(ctx: Ctx, color: Paint, x: number, y: number, rx: number, ry = rx, angle = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI)
  ctx.fillStyle = color
  ctx.fill()
}

function rounded(ctx: Ctx, color: Paint, x: number, y: number, w: number, h: number, radius = 10, edge?: string) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, radius)
  ctx.fillStyle = color
  ctx.fill()
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 2.3; ctx.stroke() }
}

function polygon(ctx: Ctx, color: Paint, points: number[], edge?: string) {
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 2.3; ctx.stroke() }
}

function stroke(ctx: Ctx, color: string, size: number, points: number[]) {
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = size
  ctx.stroke()
}

function fade(ctx: Ctx, x: number, y: number, dx: number, dy: number, a: string, b: string) {
  const gradient = ctx.createLinearGradient(x, y, dx, dy)
  gradient.addColorStop(0, a)
  gradient.addColorStop(1, b)
  return gradient
}

function cloud(ctx: Ctx, x: number, y: number, size: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size, size)
  ellipse(ctx, '#fff6dd', -28, 5, 35, 12)
  ellipse(ctx, '#fff6dd', 6, -3, 35, 20)
  ellipse(ctx, '#fff6dd', 37, 5, 31, 12)
  ctx.restore()
}

function tree(ctx: Ctx, x: number, y: number, scale: number, color: string, dark: string, edge?: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ellipse(ctx, '#243d3b45', 9, 2, 45, 9)
  polygon(ctx, '#68453a', [-12, 0, 14, 0, 10, -88, 30, -119, 24, -131, 6, -107, -6, -136, -15, -135, -8, -85], edge)
  ellipse(ctx, dark, -21, -136, 58, 40)
  ellipse(ctx, dark, 31, -137, 45, 38)
  ellipse(ctx, color, -31, -153, 47, 35)
  ellipse(ctx, color, 21, -174, 55, 45)
  ellipse(ctx, color, 51, -148, 34, 28)
  ellipse(ctx, '#fff2bc32', 2, -187, 34, 11, -.18)
  ctx.restore()
}

function house(ctx: Ctx, x: number, y: number, scale: number, wall: string, roof: string, depth: boolean, edge?: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ellipse(ctx, '#3540444d', 6, 4, 109, 13)
  if (depth) polygon(ctx, '#804943', [68, 0, 118, -24, 118, -136, 69, -101], edge)
  polygon(ctx, wall, [-84, 0, 70, 0, 70, -109, -84, -109], edge)
  polygon(ctx, roof, [-103, -104, -44, -168, 31, -164, 91, -104], edge)
  if (depth) polygon(ctx, '#70454b', [31, -164, 91, -104, 130, -135, 72, -176], edge)
  for (let i = 0; i < 4; i++) stroke(ctx, '#362f3933', 1.6, [-71 + i * 18, -114 - i * 13, 60 - i * 17, -114 - i * 13])
  rounded(ctx, '#65423b', -14, -71, 43, 71, 3, edge)
  ellipse(ctx, '#eac380', 18, -35, 2.6)
  rounded(ctx, '#ffe5a3', -65, -69, 33, 38, 4, edge)
  stroke(ctx, '#90523e', 2.8, [-49, -69, -49, -31])
  stroke(ctx, '#90523e', 2.8, [-65, -50, -32, -50])
  stroke(ctx, '#82483966', 2, [-82, -18, -31, -18])
  stroke(ctx, '#82483966', 2, [34, -17, 68, -17])
  ctx.restore()
}

function hills(ctx: Ctx, w: number, color: string, horizon: number, rise: number, phase: number) {
  ctx.beginPath()
  ctx.moveTo(-30, 700)
  ctx.lineTo(-30, horizon)
  const counties = Math.ceil(w / 55)
  for (let i = 0; i <= counties; i++) {
    const x = i * 55
    const y = horizon - rise * (.5 + .35 * Math.sin(i * .31 + phase) + .12 * Math.cos(i * 1.03 - phase))
    ctx.quadraticCurveTo(x - 25, y + 8, x, y)
  }
  ctx.lineTo(w + 40, 700)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

function windowFrame(ctx: Ctx, x: number, y: number, w: number, h: number, edge?: string) {
  rounded(ctx, '#956351', x - 8, y - 8, w + 16, h + 16, 9, edge)
  rounded(ctx, '#abdae0', x, y, w, h, 4)
  polygon(ctx, '#def1e7', [x + 5, y + h * .8, x + w * .63, y + 6, x + w - 4, y + 6, x + w - 4, y + h * .17, x + w * .23, y + h - 5, x + 5, y + h - 5])
  fill(ctx, '#946150', x + w * .49, y, 5, h)
  fill(ctx, '#946150', x, y + h * .55, w, 5)
}

function indoors(ctx: Ctx, w: number, location: CartoonLocation, style: CartoonStyle) {
  const edge = style === 'illustrated' ? '#423b3a' : undefined
  const school = location === 'classroom'
  fill(ctx, style === 'flat' ? '#ead6af' : fade(ctx, 0, 30, w, 470, '#fbebce', '#ccab8b'), 0, 0, w, 478)
  fill(ctx, '#aa826c', 0, 474, w, 14)
  fill(ctx, style === 'flat' ? '#c89d79' : fade(ctx, 0, 470, 0, 700, '#a87a64', '#d4a982'), 0, 488, w, 212)
  for (let i = -6; i <= 6; i++) stroke(ctx, '#70495346', 1.8, [w / 2 + i * 65, 488, w / 2 + i * 142, 700])
  for (const y of [512, 548, 596, 661]) stroke(ctx, '#70495346', 1.4, [0, y, w, y])
  windowFrame(ctx, 32, 105, Math.min(w * .22, 155), 162, edge)
  if (school) {
    const width = Math.min(440, w * .55)
    const x = w * .37
    rounded(ctx, '#936045', x - 7, 105, width + 14, 172, 8, edge)
    rounded(ctx, '#285952', x, 111, width, 158, 6)
    const line = ['#f4e7b8', '#d8eac4', '#f9c681']
    for (let i = 0; i < 3; i++) stroke(ctx, line[i], 3, [x + 21, 145 + i * 28, x + width * (.73 - i * .12), 145 + i * 28])
    rounded(ctx, '#995d40', w * .71, 353, 127, 26, 4, edge)
    stroke(ctx, '#704b38', 9, [w * .71 + 14, 376, w * .71 + 14, 468])
    stroke(ctx, '#704b38', 9, [w * .71 + 117, 376, w * .71 + 117, 468])
  } else {
    rounded(ctx, '#ad7157', w * .63, 89, 94, 74, 8, edge)
    rounded(ctx, '#f8dfa9', w * .63 + 8, 97, 78, 58, 4)
    polygon(ctx, '#497866', [w * .63 + 12, 149, w * .63 + 40, 108, w * .63 + 65, 149])
    ellipse(ctx, '#cb6d4e', w * .63 + 69, 112, 7)
    rounded(ctx, '#a66b54', w * .72, 345, 135, 132, 8, edge)
    rounded(ctx, '#c58862', w * .72 + 7, 355, 123, 50, 4)
    rounded(ctx, '#c58862', w * .72 + 7, 411, 123, 58, 4)
    ellipse(ctx, '#80553b', w * .72 + 68, 380, 5)
    ellipse(ctx, '#80553b', w * .72 + 68, 439, 5)
  }
  ellipse(ctx, '#d19a7450', w / 2, 623, w * .29, 37)
}

function outside(ctx: Ctx, w: number, location: CartoonLocation, style: CartoonStyle) {
  const night = location === 'night'
  const river = location === 'riverside'
  const forest = location === 'forest'
  const depth = style === 'diorama'
  const edge = style === 'illustrated' ? '#403935' : undefined
  const sky = night ? ['#18274b', '#53618a'] : river ? ['#6eb7c6', '#ccebd7'] : ['#83bec1', '#ffdfac']
  fill(ctx, style === 'flat' ? sky[0] : fade(ctx, 0, 0, 0, 480, sky[0], sky[1]), 0, 0, w, 700)
  if (night) {
    for (let i = 0; i < 28; i++) ellipse(ctx, i % 3 ? '#e2e9ee' : '#ffe6a0', (i * 163.7) % w, 20 + (i * 31.7) % 255, i % 4 ? 1.1 : 2.2)
    ellipse(ctx, '#ffe9b5', w * .76, 125, 34)
    ellipse(ctx, '#28385e', w * .76 + 14, 113, 30)
  } else {
    ellipse(ctx, '#fff1bd', w * .76, 115, 46)
    cloud(ctx, w * .23, 115, 1)
    cloud(ctx, w * .53, 188, .67)
    cloud(ctx, w * .92, 159, .72)
  }
  hills(ctx, w, night ? '#3e5572' : '#a4b68a', 398, 141, .25)
  hills(ctx, w, night ? '#334a5a' : '#75a382', 446, 134, 1.85)
  fill(ctx, night ? '#2a4449' : forest ? '#748b62' : '#8ca476', 0, 443, w, 257)
  if (river) {
    polygon(ctx, fade(ctx, 0, 445, 0, 700, '#6199a3', '#38778e'), [
      0, 445, w, 445, w, 548, w * .86, 535, w * .65, 532, w * .42, 562, w * .23, 576, 0, 570
    ])
    polygon(ctx, '#d4b985', [0, 571, w * .23, 578, w * .57, 545, w, 553, w, 700, 0, 700])
    for (let i = 0; i < 11; i++) {
      const x = (i * 172) % w
      const y = 456 + (i * 21) % 70
      stroke(ctx, '#c0e1d674', 2, [x, y, x + 16 + i * 4, y])
    }
  } else {
    polygon(ctx, night ? '#5d6a67' : '#d5ba8a', [w * .47, 446, w * .57, 446, w * .77, 700, w * .24, 700])
    polygon(ctx, night ? '#687572' : '#ecce9d', [w * .49, 448, w * .52, 448, w * .71, 700, w * .45, 700])
  }

  if (location === 'village' || location === 'night') {
    house(ctx, w * .23, 471, .96, night ? '#7f6b6b' : '#e5b479', night ? '#593f58' : '#ba6649', depth, edge)
    house(ctx, w * .79, 441, .63, night ? '#7b777d' : '#efc793', night ? '#67505f' : '#946956', depth, edge)
  }
  if (location === 'town') {
    house(ctx, w * .17, 460, .95, '#bdb4bc', '#6d7391', true, edge)
    house(ctx, w * .56, 433, .8, '#e2b98c', '#ad5753', true, edge)
    house(ctx, w * .88, 481, 1.12, '#e6bc9b', '#877a94', true, edge)
  }
  if (forest) {
    for (let i = 0; i < 8; i++) tree(ctx, w * (i / 7), 430 + (i % 3) * 21, 1.25 + i % 3 * .22, '#547d67', '#3f685e', edge)
  }
  tree(ctx, -17, 516, 1.4, night ? '#365660' : '#658b59', night ? '#2a4b52' : '#497151', edge)
  tree(ctx, w + 12, 541, 1.6, night ? '#344d60' : '#688b5a', night ? '#284556' : '#507354', edge)
  for (let n = 0; n < 35; n++) {
    const x = (71.33 * n + 19) % w
    const y = 590 + (23.1 * n) % 105
    if (x > w * .27 && x < w * .74) continue
    ellipse(ctx, night ? '#415e5c' : '#78936a', x, y, 6 + n % 5, 3)
    if (n % 5 === 0) ellipse(ctx, night ? '#919478' : '#f2ce88', x + 1, y - 3, 2.5)
  }
}

function paintBackdrop(w: number, h: number, style: CartoonStyle, location: CartoonLocation, image?: ImageBitmap) {
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')!
  if (image) {
    const cover = Math.max(w / image.width, h / image.height)
    ctx.drawImage(image, (w - image.width * cover) / 2, (h - image.height * cover) / 2, image.width * cover, image.height * cover)
    return canvas
  }
  const scale = h / 700
  const width = w / scale
  ctx.scale(scale, scale)
  if (location === 'home' || location === 'classroom') indoors(ctx, width, location, style)
  else outside(ctx, width, location, style)
  if (style === 'illustrated') {
    for (let i = 0; i < 850; i++) {
      ctx.globalAlpha = .06
      ellipse(ctx, i % 2 ? '#ffe0a3' : '#462d40', (i * 193.817) % width, (i * 44.89) % 700, .8 + i % 4 * .43, .65)
    }
    ctx.globalAlpha = 1
  }
  return canvas
}

function drawProp(ctx: Ctx, prop: CartoonProp, x: number, y: number, edge?: string) {
  if (prop === 'lantern') {
    stroke(ctx, '#523a34', 4, [x - 9, y + 9, x - 7, y - 3, x + 7, y - 3, x + 9, y + 9])
    const glow = ctx.createRadialGradient(x, y + 29, 2, x, y + 29, 49)
    glow.addColorStop(0, '#ffe098a9')
    glow.addColorStop(1, '#f9cf8100')
    ellipse(ctx, glow, x, y + 29, 49)
    rounded(ctx, '#f6bb64', x - 14, y + 10, 28, 36, 7, edge)
    ellipse(ctx, '#fff0a7', x + 2, y + 29, 7, 12)
    stroke(ctx, '#694238', 4, [x - 14, y + 11, x + 14, y + 11])
    stroke(ctx, '#694238', 4, [x - 13, y + 45, x + 13, y + 45])
  } else if (prop === 'book') {
    rounded(ctx, '#59334a', x - 21, y - 18, 44, 52, 4, edge)
    fill(ctx, '#f4dcad', x - 17, y + 26, 36, 4)
    stroke(ctx, '#eacc90', 2, [x - 11, y - 6, x + 9, y - 6])
  } else if (prop === 'umbrella') {
    stroke(ctx, '#635048', 4.4, [x, y + 8, x + 4, y - 156])
    ctx.beginPath()
    ctx.moveTo(x - 73, y - 150)
    ctx.bezierCurveTo(x - 51, y - 225, x + 56, y - 225, x + 78, y - 150)
    ctx.quadraticCurveTo(x + 53, y - 166, x + 31, y - 150)
    ctx.quadraticCurveTo(x + 4, y - 166, x - 22, y - 150)
    ctx.quadraticCurveTo(x - 48, y - 166, x - 73, y - 150)
    ctx.fillStyle = '#a85169'
    ctx.fill()
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 2.2; ctx.stroke() }
  }
}

function drawActor(ctx: Ctx, actor: CartoonActor, style: CartoonStyle, time: number,
  scale: number, action: CartoonScene['action'], speaking: number, index: number, looking: number, prop: CartoonProp) {
  const { skin, outfit, hair } = actor
  const edge = style === 'illustrated' ? INK : undefined
  const dimensional = style === 'diorama'
  const phase = time * (action === 'walk' ? 10.2 : 3.5) + index * 1.14
  const stride = action === 'walk' ? Math.sin(phase) * 19 : 0
  const arm = action === 'wave' ? -38 - Math.sin(phase * 1.3) * 12 : -Math.abs(speaking) * (22 + 10 * Math.sin(phase))
  const bob = action === 'walk' ? Math.abs(Math.sin(phase)) * 8 : Math.sin(phase * .67) * 2.5
  const hairColor = ['#332a31', '#3b2925', '#292633', '#51352b', '#476964'][['crop', 'curl', 'braids', 'swept', 'scarf'].indexOf(hair)] ?? '#332a31'
  ctx.scale(scale, scale)
  ellipse(ctx, dimensional ? '#1d232b65' : '#20323946', 0, 2, 79, dimensional ? 16 : 10)
  ctx.translate(0, -bob)
  // Limbs are layered behind the body, so their cuffs remain attached as the pose changes.
  for (const side of [-1, 1]) {
    const step = stride * side
    stroke(ctx, '#333847', 28, [side * 27, -111, side * 29 + step * .55, -62, side * 31 + step, -17])
    rounded(ctx, '#31303b', side * 31 + step - 22, -24 - Math.max(0, step * .21), 45, 24, 12, edge)
    stroke(ctx, '#fff6d28a', 1.7, [side * 31 + step - 15, -8, side * 31 + step + 11, -8])
    const handX = side * (71 + Math.abs(stride) * .3)
    const handY = side > 0 ? -121 + arm * 1.7 : -124 + stride * .65
    stroke(ctx, edge ?? outfit, 29, [side * 42, -185, side * 66, -155 + arm * (side > 0 ? .54 : .06), handX, handY])
    stroke(ctx, outfit, 22, [side * 42, -185, side * 66, -155 + arm * (side > 0 ? .54 : .06), handX, handY])
    if (side > 0) drawProp(ctx, prop, handX + 7, handY + 4, edge)
    ellipse(ctx, skin, handX, handY, 13, 14)
  }
  rounded(ctx, dimensional ? fade(ctx, -46, -160, 54, -117, outfit, '#3e394d') : outfit, -57, -203, 114, 111, 26, edge)
  rounded(ctx, '#fff3d039', -48, -121, 96, 22, 9)
  stroke(ctx, '#fff1d19e', 2, [-28, -161, -28, -141, -12, -138, 6, -142])
  ellipse(ctx, '#ffedc2', 0, -173, 3)
  rounded(ctx, skin, -19, -233, 38, 45, 10, edge)

  const turn = looking * 6
  ctx.translate(turn, -257)
  // Silhouette, ear and hair detail stay recognisable between shots.
  if (hair === 'braids') {
    stroke(ctx, hairColor, 22, [-51, -12, -62, 39, -64, 53])
    stroke(ctx, hairColor, 22, [51, -12, 63, 39, 64, 53])
    ellipse(ctx, outfit, -64, 52, 9, 5); ellipse(ctx, outfit, 64, 52, 9, 5)
  }
  if (hair === 'scarf') {
    rounded(ctx, hairColor, -69, -74, 138, 154, 53, edge)
    polygon(ctx, hairColor, [-56, 51, 47, 50, 64, 90, -49, 78], edge)
  } else ellipse(ctx, hairColor, 0, -21, 65, 66)
  ellipse(ctx, skin, -56, 5, 13, 17)
  ellipse(ctx, skin, 56, 5, 13, 17)
  const face = dimensional ? fade(ctx, -52, -51, 63, 50, '#ffe2b8', skin) : skin
  rounded(ctx, face, -55, -57, 110, 113, 48, edge)
  if (hair === 'curl') {
    for (let i = 0; i < 7; i++) ellipse(ctx, hairColor, -48 + i * 16, -53 - Math.sin(i * Math.PI / 6) * 18, 18, 17)
    ellipse(ctx, '#ffffff17', -24, -67, 30, 4)
  } else if (hair !== 'scarf') {
    ctx.beginPath()
    ctx.moveTo(-58, -41)
    ctx.bezierCurveTo(-60, -91, 63, -101, 55, -23)
    ctx.bezierCurveTo(39, -29, 27, -35, hair === 'swept' ? 26 : 8, -58)
    ctx.bezierCurveTo(-5, -36, -36, -40, -54, -16)
    ctx.fillStyle = hairColor
    ctx.fill()
    stroke(ctx, '#fff2cc28', 2.4, [-40, -55, -17, -67, 17, -73])
  }

  const blink = time > .25 && (time + index * .71 + .6) % 3.73 < .13
  const shock = action === 'surprised' && speaking < .1
  for (const side of [-1, 1]) {
    const x = side * 22
    stroke(ctx, hairColor, 3.1, [x - 8, -24 - (shock ? 6 : 0), x, -27 - (shock ? 6 : 0), x + 7, -25 - (shock ? 6 : 0)])
    if (blink) stroke(ctx, INK, 2.6, [x - 6, -8, x + 6, -8])
    else {
      ellipse(ctx, PAPER, x, -9, 10, shock ? 13 : 9)
      ellipse(ctx, INK, x + looking * 2.8, -8, 4.7, shock ? 7 : 6)
      ellipse(ctx, '#fff', x + looking * 2.8 - 1.4, -10, 1.3)
    }
    ellipse(ctx, '#aa4d494b', side * 34, 13, 8, 5)
  }
  ellipse(ctx, '#742a2c49', looking * 4, 11, 5.2, 4)
  if (speaking > .13 || shock) {
    const opening = shock ? 8 : 4 + speaking * 11
    ellipse(ctx, '#502d37', 1, 31, shock ? 9 : 15, opening)
    if (opening > 7) ellipse(ctx, '#dd817b', 1, 33, 8, opening * .28)
  } else {
    ctx.beginPath()
    ctx.moveTo(-12, 29)
    ctx.quadraticCurveTo(2, 39, 14, 28)
    ctx.strokeStyle = '#683642'
    ctx.lineWidth = 2.7
    ctx.stroke()
  }
}

interface ShotFrame {
  time: number
  duration: number
  speaker?: string
  mouth: number
}

export function drawCastPortrait(ctx: CanvasRenderingContext2D, actor: CartoonActor, style: CartoonStyle = 'illustrated') {
  const { width, height } = ctx.canvas
  ctx.fillStyle = '#29343e'
  ctx.fillRect(0, 0, width, height)
  ctx.save()
  const scale = width / 169
  ctx.translate(width / 2, height * .55 + 257 * scale)
  drawActor(ctx, actor, style, .2, scale, 'listen', 0, 0, 0, 'none')
  ctx.restore()
}

export function cartoonPainter(width: number, height: number, style: CartoonStyle, shot: CartoonScene,
  actors: CartoonActor[], background?: ImageBitmap) {
  const plate = paintBackdrop(width, height, style, shot.location, background)
  const proportions = height / 700
  const w = width / proportions
  const cast = shot.cast.flatMap((id) => {
    const actor = actors.find((person) => person.id === id)
    return actor ? [actor] : []
  })
  const step = Math.min(w / (cast.length + .2), 235)
  const room = shot.location === 'classroom' || shot.location === 'home'
  const shade = new OffscreenCanvas(1, height)
  const sh = shade.getContext('2d')!
  fill(sh, fade(sh, 0, height * .76, 0, height, '#1c263500', '#18203354'), 0, 0, 1, height)
  return (ctx: Ctx, frame: ShotFrame) => {
    const ratio = clamp(frame.time / Math.max(.1, frame.duration))
    const zoom = shot.camera === 'close' ? 1.36 : shot.camera === 'medium' ? 1.08 : 1
    const focusY = shot.camera === 'close' ? .55 : .53
    const push = zoom + ratio * (shot.camera === 'wide' ? .025 : .045)
    ctx.save()
    ctx.translate(width / 2, height * focusY)
    ctx.scale(push, push)
    ctx.translate(-width / 2, -height * focusY)
    ctx.drawImage(plate, 0, 0)
    ctx.scale(proportions, proportions)
    if (!room && !background) {
      const night = shot.location === 'night'
      for (let n = 0; n < 8; n++) {
        const x = ((n * 167.3 + frame.time * (night ? 4.5 : 13)) % (w + 48)) - 24
        const y = (night ? 360 : 245) + (n * 41.6) % 185 + Math.sin(frame.time * 1.8 + n) * 11
        ellipse(ctx, night ? '#ffdb7fb3' : '#fff4c99a', x, y, night ? 2.3 : 1.65, night ? 2.3 : .85, -.2)
      }
    }
    const walking = shot.action === 'walk'
    for (let i = 0; i < cast.length; i++) {
      const actor = cast[i]
      const cx = w / 2 + (i - (cast.length - 1) / 2) * step
      const travel = walking ? (ratio - .5) * Math.min(110, w * .19) : 0
      ctx.save()
      ctx.translate(cx + travel, 602 + (i % 2) * 12)
      const size = Math.min(cast.length === 3 ? .91 : 1.03, (step * 1.04) / 149) - i * .023
      const looking = cast.length <= 1 ? .25 : i < (cast.length - 1) / 2 ? .8 : -.8
      drawActor(ctx, actor, style, frame.time, size, shot.action, frame.speaker === actor.id ? frame.mouth : 0,
        i, looking, i === cast.length - 1 ? shot.prop ?? 'none' : 'none')
      ctx.restore()
    }
    ctx.restore()
    ctx.drawImage(shade, 0, 0, width, height)
  }
}
