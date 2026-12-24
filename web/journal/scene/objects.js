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
  grainOnPaper,
} from './craft.js'

export function lamp(p, m, x, z) {
  const g = node(p, x, 0, z),
    { bronze: b, gold, glow, jade } = m
  shadow(g, 0, 0, 0, 0.46, 0.36)
  ring(g, m.dark, 0, 0.004, 0, 0.125, 0.005)
  cyl(g, b, 0, 0.014, 0, 0.115, 0.026, 0.129)
  cyl(g, jade, 0, 0.033, 0, 0.081, 0.022, 0.106)
  ring(g, gold, 0, 0.021, 0, 0.115, 0.003)
  cyl(g, b, 0, 0.06, 0, 0.028, 0.04, 0.061)
  cyl(g, b, 0, 0.23, 0, 0.012, 0.32)
  for (const y of [0.082, 0.11, 0.313, 0.33, 0.36]) cyl(g, gold, 0, y, 0, 0.019, 0.009)
  arc(
    g,
    b,
    [
      [0, 0.34, 0],
      [0, 0.42, -0.01],
      [-0.042, 0.464, 0.034],
      [-0.14, 0.468, 0.09],
      [-0.17, 0.43, 0.101],
    ],
    0.012,
  )
  const shade = node(g, -0.17, 0.43, 0.1)
  shade.rotation.z = 0.2
  cyl(shade, b, 0, -0.01, 0, 0.034, 0.045)
  const profile = [
    [0.015, 0.001],
    [0.047, -0.001],
    [0.097, -0.019],
    [0.142, -0.056],
    [0.172, -0.102],
    [0.18, -0.135],
    [0.184, -0.15],
  ]
  const enamel = paint(0x0e553c, { roughness: 0.142, metalness: 0.16, side: T.DoubleSide })
  mesh(
    shade,
    new T.LatheGeometry(
      profile.map((v) => new T.Vector2(...v)),
      64,
    ),
    enamel,
    0,
    -0.023,
    0,
  )
  ring(shade, b, 0, -0.165, 0, 0.182, 0.0016)
  for (const y of [-0.019, 0.008, 0.012]) ring(shade, gold, 0, y, 0, 0.034, 0.0011)
  for (let i = 0; i < 14; i++)
    oval(shade, gold, 0.115, -0.18 - 0.0104 * i, 0, 0.0026, 0.0026, 0.0026)
  ring(shade, gold, 0, -0.173, 0, 0.184, 0.004)
  ring(shade, b, 0, -0.024, 0, 0.044, 0.005)
  cyl(shade, glow, 0, -0.154, 0, 0.175, 0.003)
  oval(shade, glow, 0, -0.161, 0, 0.062, 0.037, 0.062)
  cyl(shade, b, 0.115, -0.252, 0, 0.001, 0.16)
  oval(shade, gold, 0.115, -0.33, 0, 0.007, 0.012, 0.007)
  const light = new T.PointLight(0xffb25a, 0.46, 1.28, 2)
  shade.add(light)
  light.position.set(0, -0.21, 0)
  return light
}
// Crema follows the meniscus, with an uneven rim and tiny bubbles clustered
// on one side. A single texture supplies both colour and surface relief.
const coffeeSurface = fabric(384, 384, (c, w) => {
  let seed = 59
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const mid = w / 2
  c.translate(mid, mid)
  const g = c.createRadialGradient(12, 15, 12, 0, 0, mid)
  for (const [at, col] of [
    [0, '#351309'],
    [0.77, '#4c2110'],
    [0.95, '#884020'],
    [1, '#edb869'],
  ])
    g.addColorStop(at, col)
  c.fillStyle = g
  c.fillRect(-mid, -mid, w, w)
  for (let j = 0; j < 1300; j++) {
    const a = rand() * 2 * pi
    const radius = mid - rand() ** 2 * (8 + 7 * (1 + Math.sin(a * 3)) + 20 * (1 + Math.cos(a)))
    const r = 0.6 + 3 * rand() ** 3
    c.beginPath()
    c.arc(radius * Math.cos(a), radius * Math.sin(a), r, 0, 2 * pi)
    c.fillStyle = r > 2 ? '#623213ca' : '#dfa05b88'
    c.fill()
    c.strokeStyle = '#ffdc9466'
    c.stroke()
  }
})
const coffee = paint(0xffffff, {
  map: coffeeSurface,
  bumpMap: coffeeSurface,
  bumpScale: 0.00044,
  roughness: 0.19,
  metalness: 0.05,
})
export function cup(p, m, x, z) {
  const g = node(p, x, 0, z)
  shadow(g, 0, 0, 0, 0.31, 0.26)
  cyl(g, m.dark, 0, 0.006, 0, 0.119, 0.011)
  ring(g, m.bronze, 0, 0.011, 0, 0.112, 0.0012)
  shadow(g, 0, 0.011, 0, 0.182, 0.18)
  const rim = [
    [0.001, 0.012],
    [0.056, 0.012],
    [0.065, 0.016],
    [0.07, 0.024],
    [0.076, 0.046],
    [0.082, 0.132],
    [0.083, 0.151],
    [0.08, 0.155],
    [0.077, 0.15],
    [0.075, 0.04],
    [0.001, 0.04],
  ]
  mesh(
    g,
    new T.LatheGeometry(
      rim.map((v) => new T.Vector2(...v)),
      64,
    ),
    m.cream,
    0,
    0,
    0,
  )
  ring(g, m.cream, 0, 0.014, 0, 0.059, 0.004)
  ring(g, m.bronze, 0, 0.151, 0, 0.083, 0.002)
  ring(g, m.cream, 0, 0.155, 0, 0.08, 0.0035)
  ring(g, m.bronze, 0, 0.141, 0, 0.0828, 0.00086)
  ring(g, m.cream, 0, 0.042, 0, 0.0753, 0.0015)
  const drink = mesh(g, new T.CircleGeometry(0.077, 64), coffee, 0, 0.133, 0)
  drink.rotation.x = -pi / 2
  drink.castShadow = false
  ring(g, paint(0x9f6234), 0, 0.134, 0, 0.076, 0.00115)
  arc(
    g,
    m.cream,
    [
      [0.072, 0.128, 0],
      [0.13, 0.131, 0],
      [0.14, 0.091, 0],
      [0.115, 0.057, 0],
      [0.072, 0.05, 0],
    ],
    0.011,
  )
}
const spines = [0x274a3c, 0xbd814b, 0x7c392d, 0xddbf8c, 0x304b56, 0x655041].map((c) => paint(c))
const names = [
  '山 川 志',
  '草 木 图 鉴',
  '海 岸 纪 行',
  '小 城 散 步',
  '云 南 行 记',
  '植 物 手 帐',
  '岁 时 录',
  '旅 行 地 图',
  '远 方 来 信',
  '风 物 志',
  '林 间 笔 记',
  '路 上 的 光',
]
const printed = new Map()
export function imprint(i, cloth) {
  const key = cloth.id + '-' + i
  if (printed.has(key)) return printed.get(key)
  const map = fabric(768, 124, (c, w, h) => {
    c.fillStyle = '#' + cloth.color.getHexString()
    c.fillRect(0, 0, w, h)
    const g = c.createLinearGradient(0, 0, 0, h)
    for (const [a, b] of [
      [0, '#000a'],
      [0.09, '#fff1'],
      [0.25, '#fff0'],
      [0.78, '#1112'],
      [1, '#0009'],
    ])
      g.addColorStop(a, b)
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    grainOnPaper(c, w, h)
    c.fillStyle = c.strokeStyle = '#ebcd8c'
    c.font = 'bold 51px KaiTi, serif'
    c.textAlign = 'center'
    c.fillText(names[i % 12], 385, 79)
    for (const x of [30, 40, 718, 728]) c.fillRect(x, 4, x === 30 || x === 728 ? 5 : 2, h - 8)
    c.font = '24px Georgia'
    c.fillText('VOL. ' + String(i + 1).padStart(2, '0'), 627, 71)
    c.save()
    c.translate(125, 60)
    c.rotate(pi / 4)
    for (const l of [15, 21]) c.strokeRect(-l, -l, 2 * l, 2 * l)
    c.restore()
  })
  const mat = paint(0xffffff, { map })
  printed.set(key, mat)
  return mat
}
export function guides(p, m, x, y, z, count, scale = 1) {
  const g = node(p, x, y, z)
  g.scale.setScalar(scale)
  shadow(g, 0, 0, 0, 0.75, 0.53)
  const sheets = paint(0xffffff, {
    map: fabric(256, 256, (c, w) => {
      c.fillStyle = '#e1cfaf'
      c.fillRect(0, 0, w, w)
      for (let j = 0; j < 256; j += 3) {
        c.fillStyle = j % 2 ? '#90755380' : '#ffefcc'
        c.fillRect(0, j, w, 1)
      }
    }),
  })
  for (let i = 0; i < count; i++) {
    const book = node(g, 0, i * 0.069, 0)
    book.rotation.y = Math.sin(i * 12.7 + count) * 0.25 + 0.08 * i
    const col = spines[(i * 5 + 2) % 6]
    box(book, sheets, 0, 0.034, 0, 0.399, 0.056, 0.27)
    for (const h of [0.004, 0.064])
      round(book, col, 0, h, 0, 0.42, 0.295, 0.006, 0.007).rotation.x = -pi / 2
    round(book, col, 0, 0.034, 0.14, 0.417, 0.064, 0.017, 0.007)
    panel(book, imprint((i + count * 2) % 12, col), 0, 0.034, 0.1499, 0.414, 0.063)
  }
}
export function photograph(p, m, x, y, z, src, w = 0.25, h = 0.29, angle = 0) {
  const g = node(p, x, y, z)
  g.rotation.z = angle
  box(g, m.paper, 0, 0, 0, w, h, 0.004)
  const mount = panel(
    g,
    paint(0xfff8ed, { map: m.load(src, 1, 1, false, (w * 0.91) / (h * 0.81)), roughness: 0.63 }),
    0,
    h * 0.047,
    0.0023,
    w * 0.91,
    h * 0.81,
  )
  mount.castShadow = false
  mount.userData.ratio = (w * 0.91) / (h * 0.81)
  g.userData.picture = mount
  return g
}
export function pens(p, m, x, z) {
  const g = node(p, x, 0, z)
  shadow(g, 0, 0, 0, 0.3, 0.22)
  cyl(g, m.jade, 0, 0.084, 0, 0.075, 0.168, 0.067)
  for (const y of [0.01, 0.151, 0.167]) ring(g, m.gold, 0, y, 0, 0.068 + y * 0.04, 0.002)
  cyl(g, m.ink, 0, 0.17, 0, 0.071, 0.005)
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4,
      r = 0.033 + 0.02 * (i % 2)
    const base = xyz(Math.cos(a) * r, 0.166, Math.sin(a) * r),
      end = xyz(base.x * 2, 0.31 + (i % 4) * 0.03, base.z * 2)
    rod(g, spines[i % 6], base, end, 0.009)
    cyl(g, m.paper, end.x, end.y + 0.012, end.z, 0.001, 0.025, 0.009)
  }
}
export function rug(p, m, x, z) {
  const mat = paint(0xe4cba6, {
    map: m.load('journal/scene/carpet.jpg'),
    normalMap: m.load('journal/scene/weave-normal.jpg', 6, 4, true),
    roughness: 0.97,
  })
  const rug = box(p, mat, x, -0.795, z, 4, 0.012, 2.5)
  rug.name = 'woven'
}
