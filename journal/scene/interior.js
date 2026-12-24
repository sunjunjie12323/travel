import {
  T,
  pi,
  xyz,
  paint,
  flat,
  node,
  mesh,
  box,
  oval,
  panel,
  cyl,
  ring,
  rod,
  arc,
  round,
  shadow,
  fabric,
  batch,
} from './craft.js'
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js'
import { mergeGeometries } from '../../vendor/three-addons/utils/BufferGeometryUtils.js'

import { imprint } from './objects.js'
const library = new Map(),
  loader = new GLTFLoader()
export function furnish(root, redraw) {
  return (name, x, y, z, width, angle = 0, height = false) => {
    const holder = node(root, x, y, z)
    holder.rotation.y = angle
    const ready =
      library.get(name) ||
      loader.loadAsync('journal/scene/' + name + '.glb').then(({ scene }) => {
        scene.updateMatrixWorld(true)
        // Reassemble the tea service from the individually spaced source pieces.
        if (name === 'tea_set_01') {
          scene.traverse((o) => {
            if (!o.isMesh) return
            if (o.name.includes('teapot')) o.position.set(-0.088, o.position.y, -0.024)
            else if (o.name.includes('cup_small')) o.position.set(0.092, 0.009, 0.063)
            else if (o.name.includes('saucer')) o.position.set(0.092, 0, 0.063)
          })
          scene.updateMatrixWorld(true)
        }
        const parts = new Map()
        scene.traverse((o) => {
          if (!o.isMesh) return
          if (name === 'tea_set_01' && !/teapot|cup_small_01|saucer_circular_03/.test(o.name)) return
          const mat = o.material
          if (!parts.has(mat)) parts.set(mat, [])
          if (name === 'Camera_01' && mat.name === 'Camera_01_lens') {
            mat.color.set(0x122639)
            mat.roughness = 0.14
            mat.metalness = 0.43
          }
          if (mat.map) mat.map.anisotropy = 4
          parts.get(mat).push(o.geometry.clone().applyMatrix4(o.matrixWorld))
        })
        const obj = new T.Group()
        for (const [m, geos] of parts) {
          const o = mesh(obj, geos.length > 1 ? mergeGeometries(geos) : geos[0], m, 0, 0, 0)
          o.castShadow = o.receiveShadow = true
        }
        return obj
      })
    library.set(name, ready)
    ready
      .then((src) => {
        const model = src.clone()
        const b = new T.Box3().setFromObject(model),
          v = b.getCenter(xyz())
        const scale = width / b.getSize(xyz())[height ? 'y' : 'x']
        v.y = b.min.y
        model.scale.setScalar(scale)
        model.position.copy(v.multiplyScalar(-scale))
        holder.add(model)
        redraw()
      })
      .catch(() => {
        holder.removeFromParent()
      })
    return holder
  }
}
function drape(p, m, side) {
  const g = new T.PlaneGeometry(0.43, 2.58, 64, 20)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / 0.43 + 0.5,
      v = pos.getY(i) / 2.58 + 0.5
    const angle = u * 9 * pi + Math.sin(v * 7) * 0.28
    const width = 0.98 + 0.33 * Math.cos(2 * pi * v)
    pos.setXYZ(
      i,
      side * (1.04 + (u - 0.5) * 0.43 * width),
      pos.getY(i) + 0.55 + 0.015 * Math.cos(angle),
      -0.65 + Math.cos(angle) * 0.048 + v * 0.02,
    )
  }
  g.computeVertexNormals()
  const cloth = mesh(p, g, m.linen, 0, 0, 0)
  cloth.material.shadowSide = T.DoubleSide
  for (let i = 0; i < 7; i++)
    ring(p, m.bronze, side * (0.797 + i * 0.079), 1.863, -0.653, 0.036, 0.005).rotation.y = pi / 2
  arc(
    p,
    m.bronze,
    [
      [side * 0.87, 0.55, -0.63],
      [side, 0.485, -0.55],
      [side * 1.28, 0.59, -0.66],
    ],
    0.008,
  )
}
function shelf(root, m, w, h, sections, rows) {
  const g = node(root)
  const panelWidth = w / sections
  box(g, m.dark, 0, h / 2, -0.19, w, h, 0.048)
  for (let j = 0; j <= sections; j++) {
    const x = j * panelWidth - w / 2
    box(g, m.trim, x, h / 2, 0, 0.061, h, 0.41)
    box(g, m.wood, x, h / 2, 0.198, 0.081, h, 0.027)
  }
  for (let r = 0; r <= rows; r++) {
    const y = 0.06 + (r * (h - 0.11)) / rows
    box(g, m.wood, 0, y, 0, w, 0.042, 0.425)
    box(g, m.dark, 0, y - 0.016, 0.221, w, 0.011, 0.017)
    if (!r || r === rows) box(g, m.trim, 0, y + 0.031, 0, w + 0.123, 0.072, 0.483)
  }
  return g
}
function chair(root, m) {
  const g = node(root, -0.36, -0.8, 1.26)
  g.rotation.y = pi - 0.265
  for (const i of [-1, 1]) {
    for (const j of [-1, 1])
      rod(g, m.dark, xyz(i * 0.25, 0, j * 0.232), xyz(i * 0.183, 0.438, j * 0.177), 0.025)
    rod(g, m.wood, xyz(i * 0.201, 0.402, -0.18), xyz(i * 0.26, 0.912, -0.265), 0.022)
    arc(
      g,
      m.wood,
      [
        [0.226 * i, 0.689, -0.24],
        [0.27 * i, 0.653, 0.063],
        [0.218 * i, 0.592, 0.178],
        [0.203 * i, 0.413, 0.142],
      ],
      0.018,
    )
  }
  const seat = round(g, m.trim, 0, 0.415, 0, 0.512, 0.484, 0.066, 0.102)
  seat.rotation.x = pi / 2
  oval(g, m.pad, 0, 0.465, 0, 0.247, 0.046, 0.22)
  arc(
    g,
    m.wood,
    [
      [-0.272, 0.9, -0.224],
      [0, 0.914, -0.29],
      [0.272, 0.9, -0.224],
    ],
    0.038,
  )
  for (let i = -3; i <= 3; i++)
    rod(g, m.trim, xyz(i * 0.057, 0.417, -0.194), xyz(i * 0.065, 0.88, -0.28), 0.011)
  shadow(g, 0, 0.001, 0, 0.97, 0.96)
}
function doorway(g, m) {
  const door = node(g, 4.79, -0.8, 3.555)
  box(door, m.wood, 0, 1.07, 0, 1.04, 2.14, 0.08)
  for (const i of [-1, 1]) {
    box(door, m.trim, 0.55 * i, 1.12, 0, 0.107, 2.24, 0.157)
    for (const y of [0.53, 1.55]) {
      box(door, m.dark, 0.224 * i, y, -0.045, 0.381, 0.854, 0.021)
      box(door, m.wood, 0.224 * i, y, -0.067, 0.32, 0.793, 0.033)
    }
  }
  box(door, m.trim, 0, 2.19, 0, 1.28, 0.15, 0.167)
  box(door, m.bronze, -0.43, 0.929, -0.085, 0.076, 0.201, 0.022)
  oval(door, m.gold, -0.44, 0.93, -0.134, 0.042, 0.042, 0.045)
}
export function interior(p, m, add) {
  const { trim, bronze, dark, wood } = m
  box(p, m.wall, 2, 2.32, 1.36, 8, 0.13, 4.88)
  for (const x of [-1.7, 5.75]) box(p, trim, x, 2.11, 1.36, 0.2, 0.184, 4.66)
  rod(p, bronze, xyz(-1.41, 1.874, -0.65), xyz(1.41, 1.874, -0.65), 0.018)
  for (const side of [-1, 1]) {
    drape(p, m, side)
    oval(p, bronze, side * 1.43, 1.874, -0.65, 0.054, 0.032, 0.032)
  }
  doorway(p, m)
  chair(p, m)
  const books = shelf(p, m, 3.92, 2.728, 4, 7)
  books.position.set(-1.536, -0.794, 1.371)
  books.rotation.y = pi / 2
  const roomBooks = node(p, 2.234, -0.795, 3.36)
  roomBooks.rotation.y = pi
  shelf(roomBooks, m, 3.06, 2.73, 3, 7)
  const endPaper = paint(0xc1aa88)
  const colors = [
    0x3b332c, 0x526051, 0x263732, 0xa97339, 0x7d3020, 0x544433, 0xc7a771, 0x313532, 0x6b5534, 0x9b7445,
  ].map((c) => paint(c))
  let seed = 525
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (const [group, columns] of [
    [books, 4],
    [roomBooks, 3],
  ]) {
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < 7; j++) {
        const base = node(
          group,
          (i - (columns - 1) / 2) * (columns === 3 ? 1.02 : 0.98),
          0.084 + j * 0.374,
          0.062,
        )
        if (j === 4 && i === 1) continue
        let x = -0.432
        while (x < 0.392) {
          const w = 0.025 + random() * 0.048,
            h = 0.201 + random() * 0.126
          const z = random() * 0.033
          const ix = Math.floor(random() * colors.length),
            col = colors[ix]
          panel(base, imprint(ix, col), x + w / 2, h / 2, z + 0.103, h, w - 0.002).rotation.z = -pi / 2
          panel(base, endPaper, x + w / 2, h + 0.0001, z, w - 0.008, 0.193, -pi / 2)
          box(base, col, x + w / 2, h / 2, z, w - 0.002, h, 0.205)
          if (random() > 0.53) {
            for (const t of [0.06, 0.87])
              box(base, bronze, x + w / 2, h * t, z + 0.104, w - 0.002, 0.002, 0.002)
          }
          x += w + 0.002
          if (random() < 0.058 && x > 0.01) {
            if (x < 0.24) {
              // One final volume leans on its neighbours, its lower corner on the shelf.
              const tilted = node(base, x + 0.086, 0.008, z)
              tilted.rotation.z = 0.274
              box(tilted, col, 0.02, 0.142, 0, 0.04, 0.284, 0.195)
              panel(tilted, imprint(ix, col), 0.02, 0.142, 0.098, 0.284, 0.04).rotation.z = -pi / 2
            }
            break
          }
        }
      }
  }
  add('mid_century_lounge_chair', -0.45, -0.791, 2.754, 1.03, 2.34)
  shadow(p, -0.45, -0.79, 2.754, 1.56, 1.54)
  const table = node(p, 0.62, -0.79, 2.41)
  cyl(table, dark, 0, 0.55, 0, 0.349, 0.056)
  cyl(table, wood, 0, 0.573, 0, 0.36, 0.029)
  for (let i = 0; i < 3; i++)
    rod(
      table,
      trim,
      xyz(Math.cos(i * 2.094) * 0.32, 0, Math.sin(i * 2.094) * 0.32),
      xyz(Math.cos(i * 2.094) * 0.184, 0.54, Math.sin(i * 2.094) * 0.184),
      0.028,
    )
  add('plant', 0.51, -0.202, 2.562, 0.314)
  const stand = node(p, -1.116, -0.795, 1.873)
  cyl(stand, bronze, 0, 0.036, 0, 0.176, 0.044)
  cyl(stand, bronze, 0, 0.811, 0, 0.014, 1.56)
  cyl(stand, m.linen, 0, 1.52, 0, 0.174, 0.325, 0.301)
  ring(stand, bronze, 0, 1.36, 0, 0.301, 0.006)
  cyl(stand, m.glow, 0, 1.4, 0, 0.23, 0.005)
  const wall = node(p, 5.795, -0.795, 1.327)
  wall.rotation.y = -pi / 2
  for (let i = 0; i < 14; i++) {
    box(wall, dark, i * 0.31 - 2.12, 0.436, 0, 0.302, 0.865, 0.051)
    box(wall, trim, i * 0.31 - 2.12, 0.436, 0.031, 0.261, 0.78, 0.029)
  }
  box(wall, wood, 0, 0.884, 0, 4.61, 0.05, 0.157)
  const opal = paint(0xffefdb, { emissive: 0xffbd6c, emissiveIntensity: 0.91, roughness: 0.28 })
  for (let i = 0; i < 3; i++) {
    const pendant = node(p, 1.65 + (i - 1) * 0.43, 2.26, 1.46)
    const len = 0.42 + (i % 2) * 0.24
    cyl(pendant, bronze, 0, -len / 2, 0, 0.005, len)
    cyl(pendant, dark, 0, -len, 0, 0.048, 0.091)
    oval(pendant, opal, 0, -len - 0.124, 0, 0.159, 0.158, 0.159)
    ring(pendant, bronze, 0, -len - 0.147, 0, 0.163, 0.005)
  }
}
