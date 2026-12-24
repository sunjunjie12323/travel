import { pi, fabric, node, panel, box, paint, cyl } from './craft.js'
import { chapters, provinces } from '../state.js'

// The framed wall print and the full-size map use the same local boundaries.
export function wallMap(scene, m, redraw) {
  const frame = node(scene, 4.587, 0.757, -0.76)
  box(frame, m.dark, 0, 0, 0, 1.154, 1.273, 0.053)
  for (const side of [-1, 1]) {
    box(frame, m.wood, 0.551 * side, 0, 0.033, 0.038, 1.27, 0.06)
    box(frame, m.wood, 0, 0.607 * side, 0.033, 1.142, 0.044, 0.06)
    box(frame, m.bronze, 0.523 * side, 0, 0.041, 0.005, 1.176, 0.008)
  }
  const map = fabric(960, 1072, (c, w, h) => {
    c.fillStyle = '#ecdfbc'
    c.fillRect(0, 0, w, h)
  })
  const print = panel(frame, paint(0xffffff, { map }), 0, 0, 0.035, 1.044, 1.17)
  print.castShadow = false
  const points = node(frame)
  const project = ([x, y]) => [(x - 71.55) * 14.5, 141 + (54.3 - y) * 15.97]
  let features, stamp
  function mark() {
    if (!features) return
    const places = chapters().map(([p]) => p)
    if (stamp === places.join()) return
    stamp = places.join()
    const c = map.image.getContext('2d')
    c.fillStyle = '#ede2c4'
    c.fillRect(0, 0, 960, 1072)
    c.strokeStyle = '#95774736'
    c.lineWidth = 1
    for (let i = 40; i < 940; i += 40) {
      c.beginPath()
      c.moveTo(i, 127)
      c.lineTo(i, 970)
      c.stroke()
    }
    for (let y = 128; y < 976; y += 40) {
      c.beginPath()
      c.moveTo(40, y)
      c.lineTo(920, y)
      c.stroke()
    }
    c.textAlign = 'center'
    c.fillStyle = '#64452a'
    c.font = '52px LX, KaiTi, serif'
    c.fillText('旅 行 足 迹', 480, 88)
    c.font = '23px Georgia'
    c.fillText('T H E   J O U R N E Y     /     ' + String(places.length).padStart(2, '0'), 480, 1010)
    c.strokeStyle = '#6e5038'
    c.strokeRect(20, 20, 920, 1032)
    points.clear()
    for (const f of features) {
      if (!f.geometry) continue
      const name = provinces.find((n) => f.properties.name?.startsWith(n))
      const active = places.includes(name)
      const geo = f.geometry
      c.beginPath()
      for (const poly of geo.type === 'Polygon' ? [geo.coordinates] : geo.coordinates)
        for (const ring of poly) {
          ring.forEach((pair, i) => c[i ? 'lineTo' : 'moveTo'](...project(pair)))
          c.closePath()
        }
      c.fillStyle = active ? '#3d604e' : '#b8a77c'
      c.fill('evenodd')
      c.strokeStyle = name ? '#fcf2d5' : '#8f805f'
      c.lineWidth = name ? 1.8 : 1
      c.stroke()
      const pt = f.properties.centroid || f.properties.center
      if (active && pt) {
        const [x, y] = project(pt)
        cyl(
          points,
          m.bronze,
          (x / 960 - 0.5) * 1.044,
          (0.5 - y / 1072) * 1.17,
          0.055,
          0.009,
          0.036,
        ).rotation.x = pi / 2
      }
    }
    map.needsUpdate = true
    redraw()
  }
  fetch('map/china_provinces.json')
    .then((r) => r.json())
    .then((data) => {
      features = data.features
      mark()
    })
    .catch(() => {
      frame.visible = false
    })
  return { frame, mark }
}
