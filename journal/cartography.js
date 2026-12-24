// The paper atlas and downloaded print use the same geometry and hit-test paths.
import { provinces } from './state.js'
export const W = 1080,
  H = 914
const cache = new Map()
export const prefectures = ['贵阳', '遵义', '安顺', '黔东南', '黔南', '黔西南', '毕节', '铜仁', '六盘水']
export const cityName = (s) =>
  String(s || '')
    .trim()
    .replace(/市$|(?:苗族|布依族|侗族).*$/, '')
export const provinceName = (s) => provinces.find((n) => s?.startsWith(n)) || ''
const adjust = {
  河北: [115.4, 38.35],
  甘肃: [100.15, 38.9],
  内蒙古: [111.9, 42.7],
  陕西: [108.86, 34],
  宁夏: [106, 37.55],
  重庆: [107.53, 29.52],
  安徽: [117, 31.6],
  辽宁: [123.3, 41.5],
  江苏: [119.8, 33.3],
  黑龙江: [127.6, 47.9],
  安顺: [105.88, 26.02],
  黔南: [107.47, 25.9],
}
const callouts = {
  香港: [868, 591],
  澳门: [767, 636],
  天津: [840, 294],
  北京: [752, 145],
  上海: [887, 432],
  台湾: [899, 553],
}
export async function shapes(gz) {
  if (cache.has(gz)) return cache.get(gz)
  const response = await fetch('map/' + (gz ? 'guizhou_cities' : 'china_provinces') + '.json')
  if (!response.ok) throw Error('当前无法读取地图')
  const { features } = await response.json()
  const project = ([x, y]) =>
    gz ? [(x - 103.24) * 162, (29.55 - y) * 173] : [(x - 71.45) * 16.42, (55.38 - y) * 16.74]
  const zones = features.map(({ geometry, properties }) => {
    const name = gz ? cityName(properties.name) : provinceName(properties.name)
    const path = new Path2D()
    if (geometry)
      for (const poly of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
        for (const ring of poly) {
          ring.forEach((v, i) => path[i ? 'lineTo' : 'moveTo'](...project(v)))
          path.closePath()
        }
      }
    const pt = adjust[name] || properties.centroid || properties.center
    const anchor = pt ? project(pt) : [0, 0]
    return { name, path, anchor, label: callouts[name] || anchor }
  })
  cache.set(gz, zones)
  return zones
}
const tau = Math.PI * 2
function compass(c) {
  c.save()
  c.translate(959, 759)
  c.fillStyle = c.strokeStyle = '#335e5f'
  c.lineWidth = 1.4
  for (const r of [47, 53]) {
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.stroke()
  }
  for (let i = 0; i < 32; i++) {
    c.rotate(tau / 32)
    c.fillRect(-0.9, 54, 1.8, i % 4 ? 4 : 10)
  }
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 34 : 62,
      b = i % 2 ? 6 : 10
    c.beginPath()
    c.moveTo(0, -r)
    c.lineTo(b, 0)
    c.lineTo(0, 0)
    c.fill()
    c.beginPath()
    c.moveTo(0, -r)
    c.lineTo(-b, 0)
    c.lineTo(0, 0)
    c.stroke()
    c.rotate(tau / 8)
  }
  c.font = 'bold 24px Georgia'
  c.textAlign = 'center'
  c.fillText('N', 0, -73)
  c.restore()
}
function paper(c, gz) {
  const water = c.createLinearGradient(120, 0, W, H)
  water.addColorStop(0, '#f4efda')
  water.addColorStop(0.36, '#dee9d7')
  water.addColorStop(1, '#b8dad7')
  c.fillStyle = water
  c.fillRect(0, 0, W, H)
  c.strokeStyle = '#44737422'
  c.lineWidth = 1
  for (let x = 40; x < W; x += 62) {
    c.beginPath()
    c.moveTo(x, 0)
    c.lineTo(x - 60, H * 0.55)
    c.lineTo(x, H)
    c.stroke()
  }
  for (let y = 40; y < H; y += 62) {
    c.beginPath()
    c.moveTo(0, y)
    c.quadraticCurveTo(W / 2, y + 82, W, y)
    c.stroke()
  }
  // Tiny ink waves in the margins.
  for (let k = 0; k < 52; k++) {
    const x = (k * 193) % W,
      y = 70 + ((k * 291) % (H - 92))
    c.strokeStyle = '#25686a33'
    c.lineWidth = 1.5
    for (let i = 0; i < 2; i++) {
      c.beginPath()
      c.moveTo(x - 13, y + i * 6)
      for (let a = -12; a <= 12; a++) c.lineTo(x + a, y + i * 6 + Math.sin(a * 0.52) * 2)
      c.stroke()
    }
  }
  const sunX = gz ? 112 : 203,
    sunY = gz ? 120 : 680
  c.fillStyle = '#e9ae65b8'
  c.beginPath()
  c.arc(sunX, sunY, gz ? 39 : 63, 0, tau)
  c.fill()
  for (let i = 0; i < 5; i++) {
    const x = sunX - 101 + i * 47,
      y = sunY - 62 - Math.sin(i * 2) * 20
    c.strokeStyle = '#2d5951'
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(x - 10, y - 4)
    c.quadraticCurveTo(x - 3, y - 4, x, y + 3)
    c.quadraticCurveTo(x + 5, y - 5, x + 11, y - 5)
    c.stroke()
  }
  for (let j = 0; j < 4; j++) {
    const end = gz ? 250 : 535
    c.beginPath()
    c.moveTo(0, H)
    for (let x = 0; x < end; x += 2) {
      const amp = 1 - x / end
      const top =
        (gz ? 135 : 248) -
        j * 39 +
        62 * Math.sin(x * 0.017 + 1.8 * j) +
        22 * Math.sin(x * 0.055 + j) +
        4 * Math.sin(x * 0.34)
      c.lineTo(x, H - amp * top)
    }
    c.lineTo(end, H)
    c.closePath()
    c.fillStyle = ['#89ab985e', '#58857682', '#3d746bc4', '#2d635a'][j]
    c.fill()
  }
  if (!gz) compass(c)
}
function relief(c, zone, gz) {
  const {
    path,
    anchor: [x, y],
    name,
  } = zone
  c.save()
  c.clip(path, 'evenodd')
  if (!gz && ['西藏', '新疆', '青海', '四川', '内蒙古', '云南', '甘肃', '黑龙江'].includes(name)) {
    c.lineWidth = 1.6
    c.strokeStyle = '#4b735362'
    for (let i = 0; i < 16; i++) {
      const dx = x - 124 + i * 19,
        dy = y + 36 + 16 * Math.sin(i * 0.79)
      c.beginPath()
      c.moveTo(dx - 19, dy + 10)
      c.lineTo(dx - 3, dy - 9)
      c.lineTo(dx + 4, dy - 1)
      c.lineTo(dx + 8, dy - 4)
      c.lineTo(dx + 19, dy + 10)
      c.moveTo(dx - 2, dy - 8)
      c.lineTo(dx - 10, dy + 6)
      c.stroke()
    }
  }
  c.restore()
}
export function paintMap(canvas, zones, counts, gz, selected, hover = '', small = false) {
  const c = canvas.getContext('2d')
  c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
  paper(c, gz)
  const palette = ['#e1d7a8', '#d0d9aa', '#eddaaf', '#bed4ac', '#ddcc9f', '#ccd5a9', '#e1d2ab']
  const shade = ['', '#569a7f', '#32816c', '#196052']
  c.lineJoin = 'round'
  c.textAlign = 'center'
  c.save()
  c.translate(0, 7)
  c.fillStyle = '#597e6c'
  c.shadowColor = '#3262575c'
  c.shadowBlur = 15
  c.shadowOffsetY = 6
  for (const { path, name } of zones) if (name) c.fill(path, 'evenodd')
  c.restore()
  for (const [i, z] of zones.entries()) {
    const { name, path } = z
    const n = counts.get(name) || 0
    const a = palette[(i * 3 + 2) % 7]
    c.fillStyle = name ? (n ? shade[n > 9 ? 3 : n > 3 ? 2 : 1] : a) : '#5b857d'
    c.fill(path, 'evenodd')
    c.strokeStyle = name ? '#fcf9e9' : '#618d85'
    c.lineWidth = name ? 2.9 : 1.25
    c.stroke(path)
    if (!n) relief(c, z, gz)
  }
  for (const z of zones) {
    if (!z.name || ![selected, hover].includes(z.name)) continue
    c.strokeStyle = z.name === selected ? '#af5026' : '#426961'
    c.lineWidth = z.name === selected ? 4 : 3
    c.stroke(z.path)
    c.fillStyle = z.name === selected ? '#f2a3494d' : '#fff8c56b'
    c.fill(z.path, 'evenodd')
  }
  for (const {
    name,
    anchor: [ax, ay],
    label: [x, y],
  } of zones) {
    if (!name) continue
    const n = counts.get(name) || 0
    if (callouts[name]) {
      c.beginPath()
      c.strokeStyle = '#668581'
      c.lineWidth = 1.6
      c.moveTo(ax, ay)
      c.lineTo(x, y)
      c.stroke()
    }
    const featured = n || name === selected
    const size = gz ? (small ? 38 : 28) : small ? 28 : 21
    c.font = '600 ' + size + 'px LX,serif'
    c.lineWidth = 4
    c.strokeStyle = featured && n && !callouts[name] ? '#276454' : '#f3efcf'
    c.fillStyle = featured && n && !callouts[name] ? '#fff9e3' : '#335a50'
    c.strokeText(name, x, y + size * 0.37)
    c.fillText(name, x, y + size * 0.37)
  }
  // Keep each counter away from neighbouring labels in the dense eastern provinces.
  const labelSize = gz ? (small ? 38 : 28) : small ? 28 : 21
  const boxes = zones
    .filter((z) => z.name)
    .map(({ name, label: [x, y] }) => [x, y, (name.length * labelSize) / 2 + 1, labelSize * 0.55])
  const marks = []
  for (const {
    name,
    label: [x, y],
  } of zones) {
    const n = counts.get(name)
    if (!n) continue
    const r = gz ? 23 : 16,
      dy = r + labelSize * 0.65 + 3,
      dx = labelSize * name.length * 0.5 + r + 6
    const options = [
      [0, -dy],
      [0, dy],
      [dx, 0],
      [-dx, 0],
      [dx * 0.75, -dy],
      [-dx * 0.75, -dy],
      [dx * 0.75, dy],
      [-dx * 0.75, dy],
    ]
    const best = options.find(
      ([u, v]) =>
        !boxes.some(
          ([a, b, w, h]) => Math.abs(x + u - a) < w + r + 1 && Math.abs(y + v - b) < h + r + 1,
        ),
    )
    if (!best) continue
    const [u, v] = best,
      cx = x + u,
      cy = y + v
    boxes.push([cx, cy, r, r])
    marks.push({ name, cx, cy, r })
    c.save()
    c.translate(cx, cy)
    c.rotate(Math.atan2(u, -v))
    c.beginPath()
    c.arc(0, 0, r, Math.PI * 0.78, Math.PI * 2.22)
    c.lineTo(0, r + 5)
    c.closePath()
    c.fillStyle = '#b54c2d'
    c.strokeStyle = '#fffae8'
    c.lineWidth = 3
    c.fill()
    c.stroke()
    c.restore()
    c.font = 'bold ' + (r + 1) + 'px Georgia'
    c.fillStyle = '#fff7df'
    c.fillText(n > 99 ? '99+' : String(n), cx, cy + r * 0.35, r * 1.65)
  }
  counters.set(canvas, marks)
  // Subtle, reproducible paper grain, including on the coloured land.
  if (!grain) {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 160
    const tc = tile.getContext('2d'),
      pixels = tc.createImageData(160, 160)
    let seed = 846
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const tone = seed % 2 ? 0 : 255
      pixels.data.set([tone, tone, tone, seed % 18], i)
    }
    tc.putImageData(pixels, 0, 0)
    grain = c.createPattern(tile, 'repeat')
  }
  c.fillStyle = grain
  c.fillRect(0, 0, W, H)
}
const counters = new WeakMap()
let grain
export function zoneAt(canvas, zones, x, y) {
  const c = canvas.getContext('2d'),
    r = canvas.getBoundingClientRect()
  const u = (x - r.left) / r.width,
    v = (y - r.top) / r.height
  const mark = counters.get(canvas)?.find(({ cx, cy, r }) => Math.hypot(cx - u * W, cy - v * H) < r + 3)
  if (mark) return mark.name
  const label = zones.find(
    (z) => z.name && Math.abs(z.label[0] - u * W) < 26 && Math.abs(z.label[1] - v * H) < 15,
  )
  return (
    label?.name ||
    zones.find((z) => z.name && c.isPointInPath(z.path, u * canvas.width, v * canvas.height, 'evenodd'))
      ?.name
  )
}
