import { T, cyl, ring, node, mesh, paint, fabric, shadow, pi } from './craft.js'

// Revolved profiles keep the shoulders and recessed ends in silhouette.
// Fine ribs and engraving share a texture instead of hundreds of individual meshes.
function lathe(parent, material, profile) {
  const shape = new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    40,
  )
  return mesh(parent, shape, material, 0, 0, 0)
}
function wrap(parent, y, r, h, map, arc = 2 * pi) {
  const label = new T.CylinderGeometry(r, r, h, 48, 1, true, -arc / 2, arc)
  return mesh(parent, label, paint(0xffffff, { map, roughness: 0.61 }), 0, y, 0)
}
export function optics(parent, m) {
  const body = paint(0x242428, { metalness: 0.54, roughness: 0.34 })
  const chrome = paint(0xaaa298, { metalness: 0.83, roughness: 0.32 })
  const glass = paint(0x123147, { metalness: 0.43, roughness: 0.13 })
  for (const [x, z, r, h, lens] of [
    [-0.59, 0.086, 0.067, 0.248, '85 mm  1:1.8'],
    [-0.421, 0.064, 0.074, 0.179, '50 mm  1:1.4'],
    [-0.264, 0.104, 0.062, 0.115, '35 mm  1:2.8'],
  ]) {
    const g = node(parent, x, 0, z)
    shadow(g, 0, 0, 0, r * 3, r * 2.6)
    cyl(g, chrome, 0, 0.01, 0, r * 0.83, 0.019)
    lathe(g, body, [
      [r * 0.79, 0.016],
      [r, 0.023],
      [r, h - 0.025],
      [r * 1.035, h - 0.021],
      [r * 1.035, h],
      [r * 0.95, h],
      [r * 0.89, h - 0.009],
      [r * 0.65, h - 0.012],
      [r * 0.62, h - 0.021],
    ])
    cyl(g, glass, 0, h - 0.021, 0, r * 0.64, 0.005)
    ring(g, chrome, 0, h, 0, r, 0.0016)
    ring(g, m.gold, 0, h - 0.021, 0, r * 1.02, 0.0016)
    const dial = fabric(768, 256, (c, w, h) => {
      c.fillStyle = '#272429'
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < w; i += 6) {
        c.fillStyle = '#131215'
        c.fillRect(i, 7, 2, 88)
        c.fillStyle = '#535053'
        c.fillRect(i + 2, 7, 1, 88)
        if (i % 12) continue
        c.fillStyle = '#dfdbc6'
        c.fillRect(i, 110, 2, i % 48 ? 12 : 24)
      }
      c.textAlign = 'center'
      c.fillStyle = '#ffe7a7'
      c.font = '22px Georgia'
      c.fillText('2     2.8     4     5.6     8     11     16     22', 384, 158)
      c.fillStyle = '#d74021'
      c.fillRect(378, 166, 10, 15)
      c.fillStyle = '#f9f2e5'
      c.font = 'bold 31px Georgia'
      c.fillText(lens, 384, 222)
    })
    wrap(g, h / 2, r * 1.006, h - 0.047, dial)
    ring(g, chrome, 0, 0.029, 0, r, 0.0014)
  }
}
export function inkBottles(parent, m) {
  const lid = paint(0x39231e, { roughness: 0.42 })
  for (const [x, z, r, h, color, title, number] of [
    [-0.218, -0.012, 0.064, 0.133, 0x165044, '松 烟', '03'],
    [-0.085, -0.102, 0.052, 0.188, 0x86431e, '琥 珀', '05'],
    [0.018, -0.004, 0.05, 0.105, 0x293b56, '黛 蓝', '09'],
  ]) {
    const g = node(parent, x, 0, z)
    g.rotation.y = -0.24 + x * 1.7
    const glaze = paint(color, { roughness: 0.14, metalness: 0.14 })
    shadow(g, 0, 0, 0, 3.6 * r, 3.3 * r)
    lathe(g, glaze, [
      [0.001, 0.001],
      [r * 0.8, 0.001],
      [r * 0.94, 0.004],
      [r, 0.012],
      [r, h * 0.68],
      [r * 0.95, h * 0.76],
      [r * 0.84, h * 0.81],
      [r * 0.58, h * 0.89],
      [r * 0.5, h * 0.916],
      [r * 0.5, h],
    ])
    cyl(g, lid, 0, h + 0.008, 0, r * 0.62, 0.029)
    ring(g, m.gold, 0, h - 0.004, 0, r * 0.616, 0.002)
    cyl(g, m.bronze, 0, h + 0.024, 0, r * 0.605, 0.004)
    const paper = fabric(320, 226, (c, w, h) => {
      c.fillStyle = '#f0deb5'
      c.fillRect(0, 0, w, h)
      c.strokeStyle = c.fillStyle = '#' + color.toString(16)
      c.lineWidth = 4
      c.strokeRect(12, 12, w - 24, h - 24)
      c.textAlign = 'center'
      c.font = '26px Georgia'
      c.fillText('JOURNAL   /   ' + number, 160, 56)
      c.font = 'bold 70px KaiTi, serif'
      c.fillText(title, 160, 142)
      c.font = '23px Georgia'
      c.fillText('WRITING   INK', 160, 188)
    })
    wrap(g, h * 0.395, r + 0.0004, h * 0.476, paper, 1.88)
  }
}
