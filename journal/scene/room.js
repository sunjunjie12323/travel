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
  footprint,
  fabric,
  materials,
  batch,
} from './craft.js'
import { cup, lamp, guides, photograph, pens, rug } from './objects.js'
import { Reflector } from '../../vendor/Reflector.js'
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js'

import { optics, inkBottles } from './details.js'
import { wallMap } from './atlas.js'
import { illuminate } from './lighting.js'
import { interior, furnish } from './interior.js'
const art = [
  'assets/room/art-a.jpg',
  'assets/room/art-b.jpg',
  'assets/mem_02.jpg',
  'assets/mem_04.jpg',
  'assets/formal/qingyan-live.webp',
]
// A branch outside the glazing sits between the sun and the writing surface.
// Folded leaves share one buffer and one shadow pass.
function bough(room) {
  const branch = node(room, 0, 0, -1.36)
  const vertices = [],
    colors = []
  let seed = 19
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const bark = paint(0x634728)
  const leaf = (p, axis) => {
    const len = 0.061 + rand() * 0.096
    const end = p.clone().addScaledVector(axis, len)
    const side = xyz(-axis.y, axis.x, rand() - 0.5)
      .normalize()
      .multiplyScalar(len * (0.16 + rand() * 0.12))
    const color = new T.Color().setHSL(
      0.17 + rand() * 0.076,
      0.37 + rand() * 0.32,
      0.048 + rand() * 0.23,
    )
    let prev = [p, p, p]
    for (let k = 1; k <= 5; k++) {
      const t = k / 5
      const mid = p.clone().lerp(end, t)
      mid.y += len * 0.16 * Math.sin(pi * t)
      const span = Math.sin(t * pi) * (1.47 - t)
      const next = [
        mid.clone().addScaledVector(side, span),
        mid.clone(),
        mid.clone().addScaledVector(side, -span),
      ]
      next[1].z += span * len * 0.072
      for (let j = 0; j < 2; j++) {
        const pts = []
        if (k > 1) pts.push(prev[j], prev[j + 1], next[j])
        if (k < 5) pts.push(next[j], prev[j + 1], next[j + 1])
        for (const pt of pts) {
          vertices.push(pt.x, pt.y, pt.z)
          colors.push(color.r, color.g, color.b)
        }
      }
      prev = next
    }
  }
  for (const [x, y, dx, dy] of [
    [1.68, 1.48, -1.54, -0.62],
    [1.68, 1.59, -0.76, -1.15],
    [-1.62, 1.52, 1.18, -0.78],
    [1.63, 1.45, -1.66, -0.08],
  ]) {
    const start = xyz(x, y, 0)
    const finish = xyz(x + dx, y + dy, -rand() * 0.28)
    const middle = start.clone().lerp(finish, 0.5)
    middle.y -= 0.095
    arc(branch, bark, [start.toArray(), middle.toArray(), finish.toArray()], 0.008)
    for (let i = 2; i <= 13; i++) {
      const t = i / 13
      const stem = start.clone().lerp(finish, t)
      stem.y -= 0.095 * Math.sin(pi * t)
      const tip = stem
        .clone()
        .add(xyz(dx * 0.16, (i % 2 ? 1 : -1) * (0.21 + rand() * 0.17), rand() * 0.36 - 0.18))
      rod(branch, bark, stem, tip, 0.0024)
      for (let j = 0; j < 11; j++) {
        const axis = xyz(
          (j % 2 ? 1 : -1) * (0.46 + rand()),
          rand() - 0.76,
          rand() - 0.5,
        ).normalize()
        leaf(stem.clone().lerp(tip, 0.09 + j * 0.09), axis)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  const leaves = mesh(
    branch,
    g,
    paint(0xffffff, {
      vertexColors: true,
      side: T.DoubleSide,
      emissive: 0x263112,
      roughness: 0.78,
    }),
    0,
    0,
    0,
  )
  leaves.receiveShadow = false
}
function daylight(room, m) {
  const { wood, dark, wall } = m
  box(room, wall, 3.48, 0.79, -0.94, 5, 3.3, 0.12)
  box(room, wall, -1.65, 0.79, -0.94, 1.24, 3.3, 0.12)
  box(room, wall, 0, -0.37, -0.94, 2.2, 0.94, 0.12)
  box(room, wall, 0, 2, -0.94, 2.2, 0.87, 0.12)
  for (const x of [-1.84, 5.9]) box(room, wall, x, 0.8, 1.38, 0.1, 3.3, 4.7)
  box(room, wall, 2, 0.77, 3.68, 8, 3.24, 0.1)
  box(room, m.floor, 2, -0.85, 1.32, 8, 0.1, 4.8)
  rug(room, m, 2, 1.63)
  for (const x of [-1.04, 1.01, -0.48, 0.52]) box(room, wood, x, 0.85, -0.874, 0.047, 1.55, 0.126)
  for (const y of [0.106, 0.72, 1.57]) box(room, wood, -0.01, y, -0.866, 2.12, 0.049, 0.145)
  box(room, dark, 0, 0.085, -0.782, 2.2, 0.07, 0.3)
  box(room, wood, 0, 0.112, -0.782, 2.21, 0.024, 0.312)
  const outside = panel(
    room,
    flat(0xffffff, { map: m.load('journal/scene/lake.webp') }),
    0,
    -0.4,
    -3.65,
    18,
    10,
  )
  bough(room)
  outside.name = 'valley'
  for (let i = 0; i < 8; i++) box(room, wood, i - 1.5, 2.16, 1.2, 0.098, 0.175, 4.85)
  for (const x of [-1.5, 1.7, 3.4, 5.46]) {
    box(room, dark, x, 0.67, -0.82, 0.11, 3, 0.11)
    for (const y of [0.02, 1.95]) box(room, wood, x, y, -0.81, 0.146, 0.07, 0.146)
  }
  for (const y of [0.04, -0.68, 1.98]) box(room, dark, 2, y, -0.827, 7.82, 0.082, 0.09)
  // The opposite wall is visible in the vanity mirror.
  for (let i = 0; i < 2; i++) {
    const x = 3.4 - i * 3.9
    box(room, dark, x, 0.96, 3.5, 0.88, 1.18, 0.06)
    const o = photograph(room, m, x, 0.96, 3.45, art[i], 0.8, 1.08)
    o.rotation.y = pi
  }
}
function worktop(p, m, x, w, d) {
  const top = node(p, x, 0, 0)
  box(top, m.wood, 0, -0.043, 0, w, 0.086, d)
  box(top, m.dark, 0, -0.099, 0, w - 0.058, 0.064, d - 0.064)
  for (const k of [-1, 1]) {
    rod(top, m.wood, xyz(-w / 2, -0.008, k * d * 0.5), xyz(w / 2, -0.008, k * d * 0.5), 0.009)
    rod(top, m.wood, xyz((k * w) / 2, -0.008, -d / 2), xyz((k * w) / 2, -0.008, d / 2), 0.009)
  }
  box(top, m.bronze, 0, -0.079, 0.5 * d, 0.99 * w, 0.005, 0.003)
  for (const k of [-1, 1]) {
    const side = k * (w / 2 - 0.132)
    for (const j of [-1, 1]) box(top, m.dark, side, -0.445, j * (d / 2 - 0.12), 0.105, 0.75, 0.105)
    box(top, m.dark, side, -0.624, 0, 0.06, 0.065, d - 0.25)
    shadow(top, side, -0.798, 0, 0.69, d * 1.6)
  }
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * w * 0.31
    box(top, m.wood, x, -0.18, d * 0.5 - 0.103, w * 0.3, 0.121, 0.12)
    for (const k of [-1, 1]) {
      box(top, m.trim, x + k * (w * 0.15 - 0.016), -0.18, d * 0.5 - 0.039, 0.011, 0.109, 0.014)
      box(top, m.trim, x, -0.18 + k * 0.049, d * 0.5 - 0.039, w * 0.3 - 0.032, 0.011, 0.014)
    }
    round(top, m.bronze, x, -0.18, d * 0.5 - 0.036, 0.17, 0.035, 0.014, 0.012)
    rod(top, m.gold, xyz(x - 0.052, -0.18, d * 0.5), xyz(x + 0.052, -0.18, d * 0.5), 0.009)
    for (const a of [-0.052, 0.052])
      cyl(top, m.bronze, x + a, -0.18, d * 0.5 - 0.02, 0.008, 0.047).rotation.x = pi / 2
  }
  return top
}
function wallCase(p, m, x) {
  const g = node(p, x, 0, -0.64)
  box(g, m.dark, 0, 0.75, -0.187, 1.56, 1.52, 0.07)
  for (const k of [-1, 1]) box(g, m.wood, k * 0.75, 0.765, 0, 0.065, 1.53, 0.4)
  for (const y of [0.49, 1.01, 1.51]) {
    box(g, m.wood, 0, y, 0, 1.58, 0.05, 0.45)
    box(g, m.glow, 0, y - 0.028, 0.143, 1.45, 0.006, 0.028)
    box(g, m.bronze, 0, y, 0.226, 1.55, 0.005, 0.003)
  }

  guides(g, m, 0.42, 1.04, 0.05, 5, 0.94)

  optics(g, m)
}
export function buildRoom(scene, redraw, low, baking = false) {
  const m = materials(redraw)
  const atlas = wallMap(scene, m, redraw)
  const room = node(scene),
    add = furnish(scene, () => redraw(true))
  room.name = 'study'
  daylight(room, m)
  interior(room, m, add)
  const desk = worktop(room, m, 0, 2.63, 1.5)
  add('plant', -0.737, 0.127, -0.667, 0.594, 0.35)
  add('plant', 1.175, 0, -0.206, 0.392, -0.93)
  guides(desk, m, -0.915, 0, -0.144, 4, 1.08)
  pens(desk, m, -0.531, -0.48)
  const light = lamp(desk, m, 0.81, -0.406)
  cup(desk, m, 0.704, 0.21)
  box(desk, m.pad, 0.005, 0.008, 0.08, 1.13, 0.012, 0.838)
  for (const [x, z] of [
    [0.47, 0.16],
    [0.5, 0.19],
  ]) {
    const pen = node(desk, x, 0.03, z)
    pen.rotation.y = -0.135
    const body = cyl(pen, x === 0.47 ? m.jade : m.dark, 0, 0, 0, 0.012, 0.306)
    body.rotation.x = pi / 2
    for (const d of [-0.145, -0.039, -0.029, 0.149])
      cyl(pen, m.gold, 0, 0, d, 0.013, 0.006).rotation.x = pi / 2
    cyl(pen, m.gold, 0, 0, 0.167, 0.0001, 0.032, 0.012).rotation.x = pi / 2
    shadow(pen, -0.005, -0.015, 0, 0.061, 0.49)
    // Bent pocket clip, cap finial and the slit in the nib.
    arc(
      pen,
      m.gold,
      [
        [0, 0.01, -0.138],
        [0, 0.016, -0.13],
        [0, 0.016, -0.076],
        [0, 0.013, -0.07],
      ],
      0.0022,
    )
    oval(pen, m.bronze, 0, 0, -0.153, 0.012, 0.012, 0.006)
    rod(pen, m.ink, xyz(0, 0.007, 0.166), xyz(0, 0.001, 0.182), 0.00055)
  }
  footprint(desk, 0.005, 0.0007, 0.08, 1.136, 0.844)
  const seam = fabric(1024, 768, (c) => {
    c.lineWidth = 2
    c.strokeStyle = '#e4be86ba'
    c.setLineDash([6, 5])
    c.beginPath()
    c.roundRect(12, 12, 1000, 744, 11)
    c.stroke()
    c.setLineDash([])
    c.strokeStyle = '#200e05aa'
    c.strokeRect(18, 18, 988, 732)
  })
  panel(
    desk,
    paint(0xffffff, { map: seam, transparent: true, depthWrite: false }),
    0.005,
    0.0143,
    0.08,
    1.13,
    0.838,
    -pi / 2,
  ).castShadow = false
  const negatives = []
  const film = node(scene)
  for (const [i, x] of [-0.34, -0.034, 0.268].entries()) {
    const print = photograph(
      film,
      m,
      x,
      [0.226, 0.199, 0.233][i],
      -0.47,
      art[i + 1],
      0.245,
      0.28,
      [0.1, -0.083, 0.051][i],
    )
    print.rotation.x = -0.17
    negatives.push(print)
    // A pair of wooden jaws grips both the cord and the paper.
    for (const k of [-1, 1]) {
      const jaw = round(print, m.wood, 0, 0.142, 0.01 * k, 0.019, 0.058, 0.009, 0.003)
      jaw.rotation.x = k * 0.16
    }
    box(print, m.bronze, 0, 0.145, 0.015, 0.021, 0.006, 0.003)
    cyl(print, m.gold, 0, 0.145, 0, 0.005, 0.023).rotation.z = pi / 2
  }
  arc(
    desk,
    m.dark,
    [
      [-0.54, 0.411, -0.487],
      [-0.08, 0.337, -0.494],
      [0.48, 0.406, -0.48],
    ],
    0.0028,
  )
  for (const a of [-0.54, 0.48]) cyl(desk, m.bronze, a, 0.205, -0.48, 0.006, 0.41)
  for (const [i, x] of [-0.57, -0.42].entries()) {
    const print = photograph(film, m, x, 0.019 + i * 0.008, 0.29, art[i + 3], 0.24, 0.28)
    print.rotation.order = 'YXZ'
    print.rotation.set(-pi / 2, i ? -0.25 : 0.18, 0)
    negatives.push(print)
    footprint(desk, x, 0.0148, 0.29, 0.247, 0.292, print.rotation.y)
    if (!i) footprint(desk, x, 0.001, 0.29, 0.26, 0.31, print.rotation.y)
  }
  const deskCam = add('Camera_01', -0.865, 0.297, -0.12, 0.411, 0.5)
  shadow(desk, -0.84, 0.299, -0.14, 0.48, 0.29)
  const cabinet = worktop(room, m, 2.53, 2.24, 1.13)
  for (const k of [-1, 1]) {
    const x = k * 0.529
    box(cabinet, m.trim, x, -0.5, -0.039, 1.052, 0.572, 0.972)
    box(cabinet, m.dark, x, -0.49, 0.451, 1.009, 0.515, 0.035)
    box(cabinet, m.wood, x, -0.49, 0.48, 0.903, 0.429, 0.028)
    oval(cabinet, m.gold, k * 0.126, -0.414, 0.51, 0.021, 0.021, 0.031)
    box(cabinet, m.trim, k * 0.97, 0.764, -0.65, 0.343, 1.536, 0.374)
    for (let i = 0; i < 4; i++) {
      box(cabinet, m.dark, k * 0.97, 0.2 + i * 0.38, -0.461, 0.29, 0.339, 0.02)
      const y = 0.2 + i * 0.38,
        cx = k * 0.97
      round(cabinet, m.bronze, cx, y, -0.444, 0.113, 0.051, 0.013, 0.009)
      box(cabinet, m.paper, cx, y, -0.436, 0.085, 0.031, 0.002)
      const tag = fabric(128, 42, (c) => {
        c.fillStyle = '#291b0b'
        c.font = 'bold 27px Georgia'
        c.textAlign = 'center'
        c.fillText((k < 0 ? 'A' : 'B') + ' — 0' + (4 - i), 64, 31)
      })
      panel(cabinet, paint(0xffffff, { map: tag, transparent: true }), cx, y, -0.434, 0.084, 0.03)
      arc(
        cabinet,
        m.bronze,
        [
          [cx - 0.035, y - 0.021, -0.439],
          [cx - 0.034, y - 0.047, -0.411],
          [cx + 0.034, y - 0.047, -0.411],
          [cx + 0.035, y - 0.021, -0.439],
        ],
        0.004,
      )
    }
  }
  box(cabinet, m.trim, 0, 1.568, -0.619, 2.35, 0.089, 0.532)
  add('book_encyclopedia_set_01', 2.156, 0.52, -0.617, 0.54)
  add('mantel_clock_01', 2.24, 1.037, -0.627, 0.49)
  wallCase(cabinet, m, 0)
  const mainCam = add('Camera_01', 2.191, 0, 0.134, 0.577, 0.26)
  const cameraBag = node(scene, 3, 0, 0.05)
  add('plant', 3.24, 1.614, -0.57, 0.445, -1.5)
  shadow(cabinet, -0.36, 0, 0.08, 0.684, 0.54)
  box(cabinet, m.bronze, 0.213, 0.759, -0.511, 0.585, 0.398, 0.056)
  const screen = photograph(film, m, 2.743, 0.759, -0.478, art[4], 0.545, 0.36)
  negatives.push(screen)
  new GLTFLoader().load(
    'assets/models/camera-bag/camera-bag.glb',
    ({ scene: bag }) => {
      const bounds = new T.Box3().setFromObject(bag),
        center = bounds.getCenter(xyz())
      center.y = bounds.min.y
      const scale = 0.627 / Math.max(...bounds.getSize(xyz()).toArray())
      bag.scale.setScalar(scale)
      bag.position.copy(center.multiplyScalar(-scale))
      bag.traverse((o) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = true
      })
      cameraBag.rotation.y = -0.27
      cameraBag.add(bag)
      redraw(true)
    },
    undefined,
    () => {},
  )
  shadow(cabinet, 0.47, 0, 0.06, 0.87, 0.57)
  footprint(cabinet, 0.47, 0.0015, 0.054, 0.511, 0.255, -0.27)
  const nook = node(room, 5.13, 0, 1.18)
  nook.rotation.y = -pi / 2
  const vanity = worktop(nook, m, 0, 1.94, 1.07)
  add('plant', 5.44, -0.797, -0.45, 1.28, -0.74)
  add('plant', 5.21, 0, 1.88, 0.575, 0.61)
  add('tea_set_01', 0.686, -0.201, 2.29, 0.366, -0.38)
  for (const k of [-1, 1]) {
    box(vanity, m.trim, k * 0.93, 0.712, -0.611, 0.07, 1.487, 0.093)
    box(vanity, m.gold, k * 0.93, 1.34, -0.556, 0.018, 0.127, 0.02)
  }
  const mirror = new Reflector(new T.CircleGeometry(0.585, 72), {
    textureWidth: low ? 256 : 640,
    textureHeight: low ? 256 : 640,
    color: 0xf2e8da,
    radius: 0.585,
    previewSize: low ? 160 : 288,
  })
  mirror.position.set(5.743, 0.797, 1.18)
  mirror.rotation.y = -pi / 2
  scene.add(mirror)
  for (const r of [0.596, 0.623]) ring(vanity, m.bronze, 0, 0.797, -0.612, r, 0.021).rotation.x = 0

  guides(vanity, m, -0.634, 0, 0.067, 3, 1.12)
  const portrait = photograph(film, m, 5.1, 0.456, 0.546, art[0], 0.366, 0.43, -0.04)
  portrait.rotation.order = 'YXZ'
  portrait.rotation.y = -pi / 2
  portrait.rotation.x = -0.14
  negatives.push(portrait)
  round(portrait, m.trim, 0, 0, -0.016, 0.399, 0.46, 0.024, 0.012)
  for (const k of [-1, 1]) {
    rod(portrait, m.bronze, xyz(k * 0.187, -0.222, 0.001), xyz(k * 0.187, 0.222, 0.001), 0.006)
    rod(portrait, m.bronze, xyz(-0.187, k * 0.221, 0.001), xyz(0.187, k * 0.221, 0.001), 0.006)
  }
  box(portrait, m.dark, 0, -0.097, -0.084, 0.063, 0.246, 0.016).rotation.x = 0.51
  cup(vanity, m, 0.315, 0.16)
  inkBottles(vanity, m)
  // Objects stay in the same world coordinates from the door to the desk.
  for (const [x, y, z, w, h] of [
    [-0.731, 0.127, -0.66, 0.34, 0.26],
    [1.175, 0, -0.206, 0.34, 0.36],
    [5.21, 0, 1.88, 0.54, 0.53],
    [5.44, -0.797, -0.45, 0.95, 0.98],
    [0.51, -0.199, 2.562, 0.36, 0.36],
    [0.686, -0.199, 2.29, 0.48, 0.25],
    [3.24, 1.613, -0.57, 0.46, 0.43],
    [2.24, 1.037, -0.627, 0.65, 0.36],
  ]) {
    shadow(room, x, y, z, w, h)
  }
  // Dedicated shelf recesses look back beyond the five prints on the desk.
  for (const [i, x] of [-0.262, 0, 0.262].entries()) {
    const frame = photograph(
      film,
      m,
      2.234 + x,
      0.927,
      3.264,
      art[(4 + i) % art.length],
      0.215,
      0.258,
    )
    frame.rotation.order = 'YXZ'
    frame.rotation.y = pi + x * 0.63
    frame.rotation.x = -0.153
    round(frame, m.bronze, 0, 0, -0.013, 0.234, 0.277, 0.017, 0.008)
    negatives.push(frame)
  }
  const skylight = illuminate(room, redraw)
  if (!baking) batch(room)
  let lastSlot = -1
  function updatePhotos(list, slot = 0) {
    atlas.mark()
    negatives.forEach((o, i) => {
      const cover = o.userData.picture
      const index =
        i === 5 ? slot : i === 6 ? list.findIndex((s) => s.favorite) : i >= 7 ? i - 2 : i
      const item = list[index]
      const src = item?.photo || item?.frame || null
      o.userData.record = item?.id
      if (!cover.userData.initial) cover.userData.initial = cover.material.map
      if (cover.userData.src === src) return
      cover.userData.src = src
      const prev = cover.material.map
      if (prev !== cover.userData.initial) prev.dispose()
      cover.material.map = src
        ? m.load(src, 1, 1, false, cover.userData.ratio)
        : cover.userData.initial
    })
    lastSlot = slot
    redraw()
  }
  return {
    m,
    atlas,
    light,
    skylight,
    mirror,
    film,
    deskCam,
    mainCam,
    cameraBag,
    updatePhotos,
    get slot() {
      return lastSlot
    },
  }
}
