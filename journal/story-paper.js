// The editor, interactive book and PDF all use the same page coordinates.
import { drawEdition } from './story-design.js'
import { image } from './ui.js'
import { styles } from './story-art.js'
const w = 768,
  h = 1038
const ink = '#163e35',
  brass = '#986135',
  paper = '#fcf6e9'
function sheet() {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')
  c.textAlign = 'center'
  c.fillStyle = paper
  c.fillRect(0, 0, w, h)
  return c
}
function line(c, value, y, size, color = ink, width = 636, face = 'LX, serif') {
  c.fillStyle = color
  c.font = size + 'px ' + face
  c.fillText(value || '', w / 2, y, width)
}
function prose(c, value, top, height, maxWidth = 614) {
  let lines = [],
    size = 36
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
  for (; size >= 16; size--) {
    c.font = size + 'px LX,serif'
    let row = ''
    lines = []
    for (const ch of text) {
      if (row && c.measureText(row + ch).width > maxWidth && !/[。！、，：；」”）》？]/.test(ch)) {
        lines.push(row)
        row = ''
      }
      row += ch
    }
    if (row) lines.push(row)
    if (lines.length * size * 1.48 <= height) break
  }
  lines.forEach((v, i) => line(c, v, top + size * (1 + 1.48 * i), size, '#34342b', maxWidth + 20))
}
function photo(c, img, x, y, width, height) {
  if (!img) return
  const k = Math.min(width / img.width, height / img.height)
  const a = k * img.width,
    b = k * img.height
  c.drawImage(img, x + (width - a) / 2, y + (height - b) / 2, a, b)
}
function rule(c, y, color) {
  c.fillStyle = color
  c.fillRect(305, y, 63, 1.5)
  c.fillRect(400, y, 63, 1.5)
  c.save()
  c.translate(384, y)
  c.rotate(Math.PI / 4)
  c.fillRect(-5, -5, 10, 10)
  c.restore()
}
// A small two-colour linocut sits on the facing page of each chapter.
function vignette(c, scene) {
  c.save()
  c.translate(w / 2, 436)
  c.fillStyle = '#d79758'
  c.beginPath()
  c.arc(64, -64, 42, 0, Math.PI * 2)
  c.fill()
  c.lineWidth = 2
  c.lineJoin = 'round'
  c.strokeStyle = '#416558'
  for (let layer = 0; layer < 3; layer++) {
    c.beginPath()
    for (let i = 0; i <= 184; i++) {
      const x = i * 2 - 184
      const rise = 1 - Math.pow(x / 185, 2)
      const y =
        (layer - 1) * 25 -
        28 * Math.sin(i * 0.043 + layer * 3) -
        9 * Math.cos(i * 0.083 + layer) -
        3 * Math.sin(i * 0.31) -
        2 * Math.sin(i * 0.86)
      c.lineTo(x, 40 + rise * (y - 40))
    }
    c.fillStyle = ['#d9d8b3', '#a3b7a0', '#5f8170'][layer]
    c.fill()
    c.stroke()
  }
  if (scene === '建筑') {
    for (const [x, y] of [
      [-48, 12],
      [-6, 4],
      [27, 16],
    ]) {
      c.fillStyle = paper
      c.fillRect(x, y, 31, 40 - y)
      c.strokeRect(x, y, 31, 40 - y)
      c.fillStyle = ink
      c.fillRect(x + 11, y + 8, 9, 11)
      c.beginPath()
      c.moveTo(x - 7, y)
      c.lineTo(x + 15, y - 14)
      c.lineTo(x + 38, y)
      c.closePath()
      c.fill()
    }
  } else {
    for (const x of [-133, -117, -94, 104, 138, 145]) {
      const tall = 32 + Math.sin(x) * 13
      c.fillStyle = ink
      for (let i = 0; i < 3; i++) {
        const dx = 5 + i * 2.7,
          y = 39 - tall + i * 8
        c.beginPath()
        c.moveTo(x, y - 9)
        c.lineTo(x - dx, y + 12)
        c.lineTo(x + dx, y + 12)
        c.fill()
      }
    }
  }
  c.lineWidth = 1.35
  for (let i = 0; i < 13; i++) {
    const y = 47 + i * 4,
      span = 155 - 10 * i
    c.beginPath()
    const start = Math.sin(i * 29) * 35
    c.moveTo(start - span, y)
    c.lineTo(start - span * 0.24, y)
    c.moveTo(start - span * 0.09, y)
    c.lineTo(start + span * 0.65, y)
    c.stroke()
  }
  c.restore()
}
function binding(c, left) {
  const g = c.createLinearGradient(left ? w : 0, 0, left ? w - 51 : 51, 0)
  g.addColorStop(0, '#39200844')
  g.addColorStop(0.39, '#44281410')
  g.addColorStop(1, '#3c260500')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
}
export function storySpread(book, number, img) {
  const c = sheet(),
    left = sheet()
  const item = book.pages[Math.max(number - 1, 0)]
  const count = book.pages.length
  const style = styles[book.style] || styles.wash
  if (book.design === 2) {
    drawEdition(left, c, book, number, img)
  } else if (!number) {
    c.fillStyle = ink
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#e7ca86'
    c.lineWidth = 2
    c.strokeRect(32, 32, w - 64, h - 64)
    c.lineWidth = 1
    c.strokeRect(42, 42, w - 84, h - 84)
    line(c, '素 旅 记     /     旅 行 绘 本', 112, 25, '#f5d698')
    line(c, book.title, 211, 67, '#ffedbe', 632)
    rule(c, 266, '#dbb174')
    photo(c, img, 74, 310, 620, 483)
    line(c, style + '    ·    全 ' + count + ' 章', 887, 29, '#ffe7ad')
    line(c, 'T R A V E L    M E M O I R S', 947, 18, '#e0cb96', 588, 'Georgia,serif')
    line(left, '序', 258, 55)
    rule(left, 321, brass)
    prose(left, book.preface, 401, 410, 500)
    line(left, '素 旅 记', 900, 26, brass)
  } else {
    line(c, '第  ' + String(number).padStart(2, '0') + '  章', 92, 25, brass)
    line(c, item.heading, 168, 51, ink, 622)
    photo(c, img, 54, 209, 660, 453)
    prose(c, item.story, 708, 248)
    line(c, number + '   /   ' + count, 986, 20, brass, 360, 'Georgia,serif')
    line(left, book.title, 221, 44)
    rule(left, 274, brass)
    vignette(left, item.brush)
    line(left, item.place || '旅行手记', 665, 43)
    line(left, item.date?.replaceAll('-', '  ·  ') || style, 730, 27, brass)
    line(left, '沿 途   /   ' + String(number).padStart(2, '0'), 890, 24, brass)
  }
  binding(c, false)
  binding(left, true)
  return [left.canvas, c.canvas]
}

// Build an offline, self-contained PDF. The file includes only painted pages,
// never the original EXIF, unselected frames, or a remote image URL.
export async function storyPdf(book) {
  const pages = []
  for (let i = 0; i <= book.pages.length; i++) {
    const img = await image(book.frames[Math.max(0, i - 1)])
    const [left, right] = storySpread(book, i, img)
    // Encode one spread at a time so long books never pin 24 RGBA canvases.
    for (const page of !i ? [right, left] : book.design === 2 ? [left, right] : [right]) {
      const blob = await new Promise((resolve) => page.toBlob(resolve, 'image/jpeg', 0.94))
      if (!blob) throw Error('生成 PDF 失败，请重试')
      pages.push(blob)
    }
    left.width = right.width = 1
  }
  const enc = new TextEncoder(),
    chunks = [],
    offsets = [0]
  let length = 0
  function write(chunk) {
    const buf = typeof chunk === 'string' ? enc.encode(chunk) : chunk
    chunks.push(buf)
    length += buf.length
  }
  function object(id, body) {
    offsets[id] = length
    write(id + ' 0 obj\n' + body + '\nendobj\n')
  }
  write('%PDF-1.4\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(
    2,
    '<< /Type /Pages /Count ' +
      pages.length +
      ' /Kids [' +
      pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ') +
      '] >>',
  )
  for (const [i, page] of pages.entries()) {
    const id = 3 + i * 3
    object(
      id,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 512 692] /Resources << /XObject << /Pic ' +
        (id + 2) +
        ' 0 R >> >> /Contents ' +
        (id + 1) +
        ' 0 R >>',
    )
    const op = 'q 512 0 0 692 0 0 cm /Pic Do Q\n'
    object(id + 1, '<< /Length ' + op.length + ' >>\nstream\n' + op + 'endstream')
    const bytes = new Uint8Array(await page.arrayBuffer())
    offsets[id + 2] = length
    write(
      id +
        2 +
        ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' +
        w +
        ' /Height ' +
        h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        bytes.length +
        ' >>\nstream\n',
    )
    write(bytes)
    write('\nendstream\nendobj\n')
  }
  const end = length
  write('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const off of offsets.slice(1)) write(String(off).padStart(10, '0') + ' 00000 n \n')
  write('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + end + '\n%%EOF\n')
  return new File(chunks, book.title.replace(/[\\/:*?"<>|]/g, '_') + '.pdf', {
    type: 'application/pdf',
  })
}
