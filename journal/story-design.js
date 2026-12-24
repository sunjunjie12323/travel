// All measurements are on the same 768 x 1038 paper used by the reader and PDF.
const W = 768,
  H = 1038
const bound = (n, a, b) => Math.max(a, Math.min(n, b))
const finite = (v, d) => (Number.isFinite(v) ? v : d)
const pick = (a, i) => a[Math.abs(i) % a.length]
const digits = (n) => String(n).padStart(2, '0')
const hash = (text) =>
  Array.from(String(text)).reduce((n, ch) => (Math.imul(n, 31) + ch.codePointAt(0)) >>> 0, 907)
function random(seed) {
  let n = seed
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}
function rgb(ink) {
  return /^#[\da-f]{6}$/i.test(ink)
    ? [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16))
    : [33, 71, 64]
}
function mix(a, b, t) {
  return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')'
}
function palette(book, page) {
  const base = rgb(book.ink)
  const tone =
    {
      日光: [244, 215, 148],
      暖棕: [204, 148, 102],
      青绿: [130, 176, 151],
      薄暮: [218, 143, 119],
      夜色: [116, 142, 179],
    }[page.palette] || base
  const dark = base.map((v) => Math.min(114, v) * 0.83 + 8)
  return {
    ink: mix(dark, [20, 30, 25], 0.17),
    paper: mix([255, 252, 242], tone, 0.075),
    tint: mix([255, 252, 242], tone, 0.26),
    faint: mix([255, 252, 242], dark, 0.22),
    copper: '#a14e31',
    muted: mix([255, 252, 242], dark, 0.8),
  }
}
export function newLayout(page, i, previous, seed = 0) {
  const key = hash((page.detail || page.heading || '') + seed + i)
  const tall = page.ratio < 0.94,
    side = tall && page.story?.length < 62
  const positions = side ? ['left', 'right', 'bottom', 'top'] : ['top', 'bottom']
  const text = pick(
    positions.filter((t) => t !== previous?.text),
    key,
  )
  const edges = (
    side ? ['arch', 'deckle', 'bleed', 'wash'] : ['bleed', 'wash', 'oval', 'deckle']
  ).filter((e) => e !== previous?.edge)
  return {
    text,
    span: 54 + (key % 13),
    inset: 3 + ((key >>> 5) % 9),
    offset: ((key >>> 8) % 13) - 6,
    edge: pick(edges, key >>> 10),
    align: pick(['left', 'center', 'right'], key >>> 7),
    emphasis: 94 + (key % 23),
  }
}
export function completeDesign(book) {
  let prev = book.cover || newLayout(book.pages[0], 0, null, book.created)
  book.cover = prev
  book.pages.forEach((page, i) => {
    let layout = page.layout || newLayout(page, i + 1, prev, book.created)
    if (prev.text === layout.text && prev.edge === layout.edge) {
      const alt = newLayout(page, i + 1, prev, book.created)
      layout = { ...layout, text: alt.text, edge: alt.edge }
    }
    page.layout = prev = layout
  })
  book.design = 2
  book.ink ||=
    { 日光: '#78472c', 暖棕: '#723b26', 薄暮: '#692e38', 夜色: '#26324d' }[book.pages[0].palette] ||
    '#194c41'
  book.mark ||= { 水面: '水', 远山: '山', 建筑: '飞鸟' }[book.pages[0].brush] || '叶'
  return book
}
let grain
function ground(c, color) {
  c.fillStyle = color
  c.fillRect(0, 0, W, H)
  if (!grain) {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 192
    const ctx = tile.getContext('2d'),
      d = ctx.createImageData(192, 192)
    const rnd = random(1193)
    for (let i = 0; i < d.data.length; i += 4) {
      const light = rnd() > 0.54
      d.data.set(light ? [255, 254, 250, rnd() * 50] : [65, 37, 11, rnd() * 13], i)
    }
    ctx.putImageData(d, 0, 0)
    grain = tile
  }
  c.fillStyle = c.createPattern(grain, 'repeat')
  c.fillRect(0, 0, W, H)
}
function words(c, text, x, y, size, color, align = 'center', limit = W - 120, face = 'LX,serif') {
  c.font = size + 'px ' + face
  c.fillStyle = color
  c.textAlign = align
  c.fillText(String(text || ''), x, y, limit)
}
function wrap(c, text, size, width) {
  c.font = size + 'px LX,serif'
  const lines = []
  for (const block of String(text || '')
    .trim()
    .split(/\n+/)) {
    let line = ''
    for (const ch of block.trim()) {
      const row = line + ch
      if (line && c.measureText(row).width > width) {
        if (/[，。！？；、…：）〉》」”]/.test(ch)) {
          line = row
          continue
        }
        let next = ''
        if (/[（《「“]/.test(line.slice(-1))) {
          next = line.slice(-1)
          line = line.slice(0, -1)
        }
        if (line) lines.push(line)
        line = next
      }
      line += ch
    }
    if (line) lines.push(line)
  }
  return lines
}
function fit(c, s, width, height, initial, leading = 1.56) {
  const text = String(s || '')
    .trim()
    .replace(/\n{2,}/g, '\n')
  for (let size = initial; size >= 18; size--) {
    const lines = wrap(c, text, size, width - 10)
    if (lines.length > 1 && lines.at(-1).length === 1 && size > 22 && lines.at(-2).length > 3) {
      const prev = lines.at(-2)
      if (leading < 1.3 && size > 32) continue
      lines[lines.length - 2] = prev.slice(0, -2)
      lines[lines.length - 1] = prev.slice(-2) + lines.at(-1)
    }
    if (lines.length * size * leading <= height)
      return { size, lines, step: size * leading, height: lines.length * size * leading }
  }
  // Extremely narrow columns or many manual breaks are reflowed to keep all text.
  const lines = wrap(c, text.replace(/\s+/g, ' '), 19, width)
  const step = Math.min(28, height / Math.max(1, lines.length))
  return { size: Math.min(19, step * 0.86), lines, step, height: step * lines.length }
}
function paragraph(c, measure, x, y, width, align, color) {
  const { size, lines, step } = measure
  const a = align === 'center' ? x + width / 2 : align === 'right' ? x + width : x
  lines.forEach((line, i) => words(c, line, a, y + size + i * step, size, color, align, width))
}
function ornament(c, kind, x, y, k, ink) {
  c.save()
  c.translate(x, y)
  c.scale(k, k)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.strokeStyle = c.fillStyle = ink
  c.lineWidth = 2.2
  const draw = (d, fill = false) => c[fill ? 'fill' : 'stroke'](new Path2D(d))
  if (kind === '水') {
    for (let i = 0; i < 3; i++) {
      draw('M-39 0 Q-29 -7 -19 0 T1 0 T21 0 T41 0')
      c.translate(i ? -5 : 6, 8)
      c.scale(0.89, 1)
    }
    c.beginPath()
    c.arc(11, -13, 8, Math.PI, Math.PI * 2)
    c.fill()
  } else if (kind === '飞鸟') {
    draw('M-46 0 Q-28 -7 -12 6 Q-5 -11 17 -11 Q-4 -4 -10 14 Q-27 2 -46 0', true)
    c.translate(30, 4)
    c.scale(0.58, 0.58)
    draw('M-34 0 Q-15 -6 -4 7 Q4 -8 24 -10 Q7 -4 -1 14 Q-14 4 -34 0', true)
  } else if (kind === '山') {
    draw(
      'M-43 13 L-14 -14 L-3 -5 L9 -22 L39 13 M-24 13 L-3 -5 L16 13 M0 -10 L10 -6 L15 -14 M-35 19 H30',
    )
    c.beginPath()
    c.arc(-32, -11, 6, 0, Math.PI * 2)
    c.fill()
  } else if (kind === '星') {
    for (const [xx, yy, r] of [
      [-4, -5, 20],
      [-32, 9, 8],
      [28, 1, 12],
    ]) {
      c.save()
      c.translate(xx, yy)
      c.scale(r / 20, r / 20)
      draw('M0 -23 Q1 -1 19 0 Q1 1 0 23 Q-1 1 -19 0 Q-1 -1 0 -23', true)
      c.restore()
    }
  } else {
    draw('M-38 16 Q-13 5 35 -11')
    for (let i = 0; i < 6; i++) {
      c.save()
      c.translate(-26 + i * 10, 11 - i * 4)
      c.rotate(i % 2 ? 0.34 : -1.36)
      c.scale(1 - i * 0.047, 1 - i * 0.047)
      draw('M0 0 Q11 -12 27 -4 Q12 6 0 0', true)
      c.restore()
    }
  }
  c.restore()
}
function clip(c, edge, x, y, w, h, seed) {
  const rnd = random(seed)
  const path = new Path2D()
  if (edge === 'oval') path.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  else if (edge === 'arch') {
    const r = Math.min(w * 0.5, h * 0.52)
    path.moveTo(x, y + h)
    path.ellipse(x + w / 2, y + r, w / 2, r, 0, Math.PI, Math.PI * 2)
    path.lineTo(x + w, y + h)
    path.closePath()
  } else if (edge === 'wash' || edge === 'deckle') {
    const wash = edge === 'wash'
    let count = 0
    const points = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ]
    for (let i = 0; i < 4; i++) {
      const [a, b] = points[i],
        [dx, dy] = [points[i + 1][0] - a, points[i + 1][1] - b]
      const steps = Math.ceil(Math.hypot(dx, dy) / 3)
      for (let n = 0; n < steps; n++) {
        const f = n / steps
        const amp = wash
          ? 10 + 7 * Math.sin(count * 0.095) + 4 * Math.sin(count * 0.46) + rnd() * 15
          : 2 + rnd() * 5
        const inset = amp + (wash ? Math.pow(Math.abs(2 * f - 1), 7) * 36 : 0)
        path[count++ ? 'lineTo' : 'moveTo'](
          a + dx * f - Math.sign(dy) * inset,
          b + dy * f + Math.sign(dx) * inset,
        )
      }
    }
    path.closePath()
  } else path.rect(x, y, w, h)
  return path
}
// A small bright subject can sit well outside the scene's overall focal point.
// Find the strongest highlight against its surroundings on a tiny copy of the painting.
const lights = new WeakMap()
function findLight(img) {
  if (lights.has(img)) return lights.get(img)
  const sample = document.createElement('canvas')
  const size = 48
  sample.width = sample.height = size
  const ctx = sample.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0, size, size)
  const pixels = ctx.getImageData(0, 0, size, size).data
  const light = (x, y) => {
    const i = 4 * (y * size + x)
    return (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4
  }
  let best = 45,
    spot = null
  for (let y = 2; y < size * 0.65; y++) {
    for (let x = 2; x < size - 2; x++) {
      const center =
        (light(x, y) + light(x - 1, y) + light(x + 1, y) + light(x, y - 1) + light(x, y + 1)) / 5
      if (center < 158) continue
      const around =
        (light(Math.max(0, x - 5), y) +
          light(Math.min(size - 1, x + 5), y) +
          light(x, Math.max(0, y - 5)) +
          light(x, y + 5)) /
        4
      const score = center - around
      if (score > best) {
        best = score
        spot = [(x + 0.5) / size, (y + 0.5) / size]
      }
    }
  }
  lights.set(img, spot)
  return spot
}
function art(c, img, page, box, edge, p, seed, zoom = 1) {
  if (!img || !img.width || !img.height) return
  let [x, y, w, h] = box
  const ratio = img.width / img.height
  // Preserve the original subject even when the proposed illustration box is very different.
  const maxCrop = page.brush === '人像' ? 1.07 : edge === 'bleed' ? 1.46 : 1.28
  if (zoom === 1) {
    if (w / h > ratio * maxCrop) {
      const nw = h * ratio * maxCrop
      x += (w - nw) / 2
      w = nw
    }
    if (w / h < ratio / maxCrop) {
      const nh = (w * maxCrop) / ratio
      y += (h - nh) / 2
      h = nh
    }
  }
  const path = clip(c, edge, x, y, w, h, seed)
  const note = zoom > 1 ? page.aside || page.heading : ''
  const reflected = /倒影|水里|水中|映在水|水面/.test(note)
  const light = !reflected && /月亮|月牙|明月|满月|太阳|落日|夕阳|朝阳/.test(note) && findLight(img)
  if (light) zoom = Math.max(zoom, 1.88)
  const scale = Math.max(w / img.width, h / img.height) * zoom
  const fx = page.focus === '左' ? 0.24 : page.focus === '右' ? 0.76 : 0.5
  const fy =
    page.brush === '人像'
      ? 0.2
      : reflected || /脚下|浪花|鞋尖|地面/.test(note)
        ? 0.91
        : /月亮|月牙|云朵|天空|星光|树梢|屋顶|屋檐|山尖|山顶/.test(note)
          ? 0.04
          : /灯|碗|窗/.test(note)
            ? 0.72
            : 0.48
  const dx = Math.max(0, img.width - w / scale)
  const dy = Math.max(0, img.height - h / scale)
  const sx = light ? bound(light[0] * img.width - w / scale / 2, 0, dx) : dx * fx
  const sy = light ? bound(light[1] * img.height - h / scale / 2, 0, dy) : dy * fy
  const draw = () => c.drawImage(img, sx, sy, w / scale, h / scale, x, y, w, h)
  if (edge === 'wash' || edge === 'deckle') {
    c.save()
    c.translate(-5, 7)
    c.fillStyle = p.tint
    c.fill(path)
    c.restore()
  }
  c.save()
  c.clip(path)
  draw()
  if (edge === 'wash') {
    for (const [ax, ay, bx, by] of [
      [x, y, x + 55, y],
      [x + w, y, x + w - 55, y],
      [x, y, x, y + 55],
      [x, y + h, x, y + h - 55],
    ]) {
      const g = c.createLinearGradient(ax, ay, bx, by)
      g.addColorStop(0, p.paper)
      g.addColorStop(1, 'transparent')
      c.fillStyle = g
      c.fillRect(x, y, w, h)
    }
  }
  c.restore()
  if (edge === 'arch' || edge === 'oval') {
    c.save()
    c.translate(x + w / 2, y + h / 2)
    c.scale(1 + 17 / w, 1 + 17 / h)
    c.translate(-x - w / 2, -y - h / 2)
    c.strokeStyle = p.copper
    c.lineWidth = 1.6
    c.globalAlpha = 0.76
    c.stroke(path)
    c.restore()
  }
}

function geometry(layout, ratio, n, cover, reserve) {
  const edge = ['oval', 'arch', 'deckle', 'bleed', 'wash'].includes(layout.edge)
    ? layout.edge
    : 'wash'
  let dir = layout.text
  if ((dir === 'right' || dir === 'left') && (ratio > 1.15 || n > 84))
    dir = dir === 'right' ? 'bottom' : 'top'
  const side = dir === 'right' || dir === 'left'
  const align = ['left', 'center', 'right'].includes(layout.align) ? layout.align : 'center'
  const inset = edge === 'bleed' ? 0 : bound(finite(layout.inset, 7), 3, 16) / 100
  const offset = bound(finite(layout.offset, 0) / 100, -inset * 0.64, inset * 0.64)
  const span = bound(
    finite(layout.span, 58) / 100,
    0.45,
    cover ? 0.712 : n > 80 ? 0.525 : n > 49 ? 0.578 : 0.69,
  )
  const emphasis = bound(finite(layout.emphasis, 100) / 100, 0.8, 1.3)
  const pad = cover ? 73 : 63
  const maxH = H - (edge === 'bleed' ? 0 : pad * 2)
  const xSpan = side ? bound(span, 0.45, cover ? 0.6 : 0.53) * W : W * (1 - 2 * inset)
  const ySpan = side
    ? maxH * (1 - inset * 2)
    : Math.min(
        span * H,
        (xSpan / ratio) * 1.4,
        H - (edge === 'bleed' ? 0 : pad) - 40 - pad - reserve,
      )
  let box, text
  const top = edge === 'bleed' ? 0 : pad
  if (side) {
    const offsetX = edge === 'bleed' ? 0 : 42
    const bw = xSpan - offsetX
    const near = dir === 'right'
    box = [near ? offsetX : W - xSpan, (H - ySpan) / 2 + offset * maxH, bw, ySpan]
    text = [near ? xSpan + 38 : 54, 82, W - xSpan - 92, H - 164]
  } else {
    const above = dir === 'top'
    box = [(inset + offset) * W, above ? H - top - ySpan : top, xSpan, ySpan]
    const space = H - top - ySpan - 40 - pad
    text = [pad, above ? pad : top + ySpan + 40, W - pad * 2, space]
  }
  return { box, text, side, align, edge, emphasis, dir }
}
function compose(c, book, page, number, img, p) {
  const cover = !number
  const d = cover ? book.cover : page.layout
  const heading = cover ? book.title : page.heading
  // Reserve a readable text block before applying the requested image share.
  const floorSize = page.story.length > 85 ? 30 : 34
  const lines = wrap(c, page.story.replace(/\s+/g, ' '), floorSize, W - 136)
  const reserve = cover ? 215 : Math.max(234, Math.ceil(lines.length * floorSize * 1.56) + 155)
  const geom = geometry(
    d || {},
    img ? img.width / img.height : page.ratio || 1,
    page.story.length,
    cover,
    reserve,
  )
  const { box, text, side, align, edge, emphasis } = geom
  const [x, y, w, h] = text
  const seed = hash(page.heading + book.title + number)
  ground(c, cover ? p.tint : p.paper)
  art(c, img, page, box, edge, p, seed)
  const anchor = align === 'left' ? x : align === 'right' ? x + w : x + w / 2
  const initial = Math.round((cover ? 75 : 48) * emphasis)
  const topLabel = cover
    ? side
      ? '素 旅 记'
      : '素 旅 记    ·    旅 行 绘 本'
    : digits(number) + '    /    ' + digits(book.pages.length)
  const maxTitle =
    heading.length <= 9 ? Math.max(36, Math.floor((w - 12) / Math.max(1, heading.length))) : initial
  const title = fit(
    c,
    heading,
    w,
    cover ? h - 75 : Math.min(h * 0.32, side ? 192 : 122),
    Math.min(initial, maxTitle),
    1.21,
  )
  const bodyHeight = h - title.height - (cover ? 74 : 76)
  const body = !cover && fit(c, page.story, w, bodyHeight, side ? 34 : 37)
  const group = title.height + (cover ? 65 : 69 + body.height)
  let cursor = y + Math.max(0, (h - group) / 2)
  words(
    c,
    topLabel,
    anchor,
    cursor + 20,
    cover ? 20 : 21,
    p.copper,
    align,
    w,
    cover ? 'LX,serif' : 'Georgia,serif',
  )
  if (align !== 'center')
    ornament(c, book.mark, align === 'right' ? x + 28 : x + w - 26, cursor + 13, 0.56, p.copper)
  else {
    const gap = cover ? 155 : 92
    if (w > gap * 2 + 42) {
      c.fillStyle = p.copper
      c.fillRect(anchor - gap - 22, cursor + 12, 38, 1.4)
      c.fillRect(anchor + gap - 16, cursor + 12, 38, 1.4)
    }
  }
  cursor += 41
  paragraph(c, title, x, cursor, w, align, p.ink)
  cursor += title.height + 20
  if (!cover) paragraph(c, body, x, cursor, w, align, '#332e26')
  if (cover && align === 'center') ornament(c, book.mark, anchor, cursor - 5, 0.66, p.copper)
  if (cover) {
    c.fillStyle = p.ink
    c.fillRect(0, 0, 19, H)
    c.fillStyle = '#d9b070'
    c.fillRect(21, 0, 2, H)
    c.fillStyle = '#38211024'
    c.fillRect(25, 0, 5, H)
    c.fillStyle = '#fff6d452'
    c.fillRect(30, 0, 2, H)
  }
}
function edgeWidth(layout) {
  return 520 - bound(finite(layout.inset, 6), 0, 16) * 7
}
function companion(c, book, item, number, img, p) {
  ground(c, p.paper)
  const seed = hash(book.title + item.heading)
  const n = digits(number)
  if (!number) {
    ornament(c, book.mark, W / 2, 177, 1.4, p.copper)
    words(c, '卷  首', W / 2, 269, 30, p.muted)
    const body = fit(c, book.preface, 512, 464, 39, 1.75)
    paragraph(c, body, 128, 318 + (464 - body.height) / 2, 512, 'center', p.ink)
    words(c, book.title, W / 2, 899, 26, p.copper)
  } else {
    const { brush, layout = {} } = item
    const meta = [item.place, typeof item.date === 'string' ? item.date.replaceAll('-', ' · ') : '']
      .filter(Boolean)
      .join('     ')
    const caption = item.aside || item.heading
    const wide = layout.text === 'right' || layout.text === 'left'
    const bottom = layout.text === 'bottom'
    const stamp = layout.edge === 'oval' || layout.edge === 'arch'
    const cy = wide ? 520 : bottom ? 650 : 338
    const aw = wide ? 650 : stamp ? 382 : edgeWidth(layout)
    const ah = wide ? 435 : stamp ? 398 : 345
    const cx = 384 + (wide ? 0 : bound(finite(layout.offset, 0) * 6, -45, 45))
    const edge = wide
      ? 'deckle'
      : brush === '人像'
        ? 'arch'
        : stamp
          ? 'wash'
          : layout.edge === 'wash'
            ? 'arch'
            : 'oval'
    // A second, closer view works as the left page's marginal illustration.
    const box = [cx - aw / 2, cy - ah / 2, aw, ah]
    c.save()
    c.translate(cx, cy)
    c.rotate(((seed % 7) - 3) * 0.009)
    c.translate(-cx, -cy)
    c.fillStyle = p.tint
    c.beginPath()
    c.ellipse(cx - 15, cy + 7, aw * 0.51, ah * 0.51, -0.05, 0, Math.PI * 2)
    c.fill()
    art(c, img, item, box, edge, p, seed, brush === '人像' ? 1 : wide ? 1.13 : 1.3)
    c.restore()
    const top = wide ? 103 : bottom ? 171 : 622
    const aside = fit(c, caption, 560, 159, wide ? 41 : 44, 1.46)
    const align = wide
      ? 'left'
      : layout.align === 'left'
        ? 'right'
        : layout.align === 'right'
          ? 'left'
          : 'center'
    const ax = align === 'center' ? 384 : align === 'left' ? 104 : 664
    const oy = wide ? 818 : bottom ? 400 : 858
    words(c, book.title, ax, top - 27, 24, p.muted, align, 550)
    paragraph(c, aside, 104, top + 22, 560, align, p.ink)
    c.save()
    c.strokeStyle = p.muted
    c.globalAlpha = 0.58
    c.lineWidth = 1.4
    c.setLineDash([2, 7])
    c.beginPath()
    c.moveTo(85, oy)
    c.bezierCurveTo(187, oy - 34, 221, oy + 27, 312, oy)
    c.moveTo(456, oy)
    c.bezierCurveTo(562, oy - 31, 605, oy + 31, 681, oy)
    c.stroke()
    c.restore()
    ornament(c, book.mark, 384, oy, 0.88, p.copper)
    words(c, meta || '·    ' + n + '    ·', 384, 945, 24, p.muted, 'center', 603)
  }
}
export function drawEdition(left, right, book, number, img) {
  const page = book.pages[Math.max(0, number - 1)]
  const colors = palette(book, page)
  compose(right, book, page, number, img, colors)
  companion(left, book, page, number, img, colors)
}
