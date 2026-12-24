import {
  T,
  node,
  paint,
  flat,
  box,
  cyl,
  panel,
  ring,
  round,
  footprint,
  fabric,
  grainOnPaper,
  pi,
  mesh,
} from './craft.js'

export const W = 0.414,
  H = 0.56,
  X = 0.174,
  Z = 0.079
function bindingArt(c, w, h, label) {
  c.fillStyle = '#174740'
  c.fillRect(0, 0, w, h)
  let seed = 15
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  grainOnPaper(c, w, h)
  const foil = '#f2cc85'
  c.strokeStyle = foil
  c.fillStyle = foil
  c.textAlign = 'center'
  c.lineWidth = 3
  c.strokeRect(43, 35, w - 78, h - 70)
  c.lineWidth = 1
  c.strokeRect(52, 44, w - 96, h - 88)
  c.font = '600 106px LX, KaiTi, serif'
  c.fillText('素 旅 记', w / 2, 265)
  c.font = '29px Georgia'
  c.fillText('T R A V E L    J O U R N A L', w / 2, 333)
  c.fillRect(w / 2 - 28, 378, 56, 3)
  c.beginPath()
  c.arc(w * 0.595, h * 0.51, 74, 0, 2 * pi)
  c.fill()
  for (let i = 0; i < 5; i++) {
    c.beginPath()
    c.moveTo(55, 800)
    for (let j = 0; j <= 290; j++) {
      const t = j / 290,
        y =
          703 +
          i * 36 -
          133 * Math.sin(t * pi) -
          71 * Math.sin(t * 7 + i * 2.28) -
          17 * Math.cos(t * 31 + i) -
          rand() * 6
      c.lineTo(55 + t * (w - 102), y)
    }
    c.lineTo(w - 47, 854)
    c.lineTo(55, 854)
    c.closePath()
    c.fillStyle = ['#69917b', '#568571', '#316858', '#194b3f', '#10352e'][i]
    c.fill()
    c.lineWidth = 2
    c.stroke()
  }
  for (let i = 0; i < 24; i++) {
    const x = 78 + rand() * (w - 150),
      y = 817 - rand() * 74
    c.fillStyle = '#d4b97c'
    for (let j = 0; j < 3; j++) {
      c.beginPath()
      c.moveTo(x - 11 - j * 3, y + j * 10)
      c.lineTo(x, y - 28 + j * 10)
      c.lineTo(x + 11 + j * 3, y + j * 10)
      c.fill()
    }
  }
  c.fillStyle = foil
  c.font = '25px Georgia'
  c.fillText(label || '•     M E M O R I E S     •', w / 2, 946, 574)
  const g = c.createLinearGradient(0, 0, 64, 0)
  for (const [n, col] of [
    [0, '#061b1899'],
    [0.28, '#ffffff29'],
    [0.51, '#001307a6'],
    [0.64, '#ffffed21'],
    [1, '#ffffff00'],
  ])
    g.addColorStop(n, col)
  c.fillStyle = g
  c.fillRect(0, 0, 64, h)
  // Recessed border and the highlight on the outer turned edge.
  c.lineWidth = 2
  c.strokeStyle = '#0007'
  c.strokeRect(37, 29, w - 66, h - 58)
  c.strokeStyle = '#fff1bd41'
  c.strokeRect(38, 32, w - 68, h - 61)
  const edge = c.createLinearGradient(w - 32, 0, w, 0)
  edge.addColorStop(0, '#0000')
  edge.addColorStop(0.7, '#fff9e715')
  edge.addColorStop(1, '#07181091')
  c.fillStyle = edge
  c.fillRect(w - 32, 0, 32, h)
}
export function makeBook(scene, m) {
  const base = node(scene, X, 0.048, Z)
  base.rotation.y = -0.072
  const green = paint(0x123e34, { roughness: 0.5 }),
    stock = paint(0xf6dab0),
    copper = paint(0xcb6846)
  const board = (p, x, y) => {
    const o = round(p, green, x, y, 0, W, H, 0.015, 0.014)
    o.rotation.x = -pi / 2
  }
  board(base, 0, -0.022)
  const edges = fabric(512, 128, (c, w, h) => {
    c.fillStyle = '#f2dfbc'
    c.fillRect(0, 0, w, h)
    for (let i = 1; i < h; i += 2) {
      c.fillStyle = i % 9 === 1 ? '#896033ac' : '#a7835659'
      c.fillRect(0, i, w, 1)
    }
    const shade = c.createLinearGradient(0, 0, 0, h)
    shade.addColorStop(0, '#431f0ac9')
    shade.addColorStop(0.21, '#57391115')
    shade.addColorStop(0.65, '#f8d79900')
    shade.addColorStop(1, '#3619048e')
    c.fillStyle = shade
    c.fillRect(0, 0, w, h)
  })
  const paper = paint(0xffffff, { map: edges, bumpMap: edges, bumpScale: 0.00024 })
  const block = box(base, paper, 0, -0.001, 0, W - 0.018, 0.032, H - 0.019)
  const spine = cyl(base, green, -W / 2, 0.001, 0, 0.03, H - 0.005)
  spine.rotation.x = pi / 2
  const bands = [-0.24, -0.207, 0.208, 0.24].map((z) =>
    ring(base, m.bronze, -W / 2, 0, z, 0.03, 0.0027),
  )
  for (const band of bands) band.rotation.x = 0
  // The woven marker emerges from the page block, bends over the rear
  // board and comes to rest on the mat with a cut swallowtail.
  const ribbon = new T.PlaneGeometry(0.026, 0.1, 2, 6)
  const path = [
    [0.261, -0.005],
    [0.278, -0.005],
    [0.285, -0.01],
    [0.295, -0.025],
    [0.305, -0.031],
    [0.327, -0.032],
    [0.354, -0.032],
  ]
  const pos = ribbon.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const row = Math.floor(i / 3),
      [z, y] = path[row]
    pos.setXYZ(i, pos.getX(i) - 0.0005 * row * row, y, z - (row === 6 && i % 3 === 1 ? 0.011 : 0))
  }
  ribbon.computeVertexNormals()
  copper.side = T.DoubleSide
  mesh(base, ribbon, copper, 0.136, 0, 0)
  const hinge = node(base, -W / 2, 0.017, 0)
  board(hinge, W / 2, 0.01)
  const coverMap = fabric(768, 1038, bindingArt)
  const face = panel(
    hinge,
    paint(0xffffff, {
      map: coverMap,
      metalnessMap: coverMap,
      metalness: 0.28,
      bumpMap: coverMap,
      bumpScale: 0.00048,
      roughness: 0.59,
      normalMap: m.pad.normalMap,
      normalScale: new T.Vector2(0.24, 0.24),
    }),
    W / 2,
    0.0195,
    0,
    W - 0.005,
    H - 0.005,
    -pi / 2,
  )
  face.castShadow = false
  const liner = panel(hinge, stock, W / 2 - 0.003, -0.0003, 0, W - 0.01, H - 0.016, pi / 2)
  const right = panel(base, stock, -0.003, 0.0167, 0, W - 0.01, H - 0.018, -pi / 2)
  const contact = footprint(scene, X - 0.008, 0.015, Z, W + 0.043, H + 0.008, base.rotation.y)
  const leaf = node(base, -W / 2, 0.0185, 0)
  const shape = new T.PlaneGeometry(W - 0.012, H - 0.018, 36, 1)
  const shade = fabric(160, 24, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, '#301406ab')
    g.addColorStop(0.44, '#36180042')
    g.addColorStop(1, '#381d0300')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  })
  const leafShadow = panel(
    base,
    flat(0xffffff, { map: shade, transparent: true, depthWrite: false }),
    0,
    0.017,
    0,
    0.2,
    H - 0.018,
    -pi / 2,
  )
  leafShadow.visible = false
  const paperFront = mesh(leaf, shape, flat(0xffffff), 0, 0, 0)
  const paperBack = mesh(leaf, shape, flat(0xffffff, { side: T.BackSide }), 0, 0, 0)
  leaf.visible = false
  const paperMaterial = () => flat(0xfffdf8)
  right.material = paperMaterial()
  liner.material = paperMaterial()
  const texture = (c) => {
    const t = new T.CanvasTexture(c)
    t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 4
    return t
  }
  function apply(o, c, flipY = false, flipX = false) {
    if (o.material.map) {
      o.material.map.image = c
      o.material.map.needsUpdate = true
      return
    }
    const t = texture(c)
    if (flipY) {
      t.repeat.set(-1, -1)
      t.offset.set(1, 1)
    }
    if (flipX) {
      t.repeat.x = -1
      t.offset.x = 1
    }
    o.material.map = t
    o.material.needsUpdate = true
  }
  function spread(left, page) {
    apply(liner, left, true)
    apply(right, page)
  }
  let label = '',
    depth = 0,
    lastAngle = 0
  function personalize(items) {
    const visible = items.filter((s) => s.placed)
    const s = visible[0]
    const next = s
      ? [s.city || s.province, String(s.date || '').replaceAll('-', ' · '), visible.length + ' 则']
          .filter(Boolean)
          .join('    /    ')
      : ''
    if (label === next) return
    label = next
    depth = Math.min(0.019, 0.0022 * Math.sqrt(visible.length))
    block.scale.y = 0.032 + depth
    block.position.y = -0.001 + depth * 0.5
    hinge.position.y = 0.017 + depth
    right.position.y = 0.0167 + depth
    leaf.position.y = 0.0185 + depth
    spine.position.y = 0.001 + depth * 0.5
    for (const band of bands) {
      band.position.y = spine.position.y
      band.scale.x = band.scale.y = 1 + depth / 0.06
    }
    spine.scale.x = spine.scale.z = 0.03 + depth * 0.5
    bindingArt(coverMap.image.getContext('2d'), 768, 1038, label)
    coverMap.needsUpdate = true
    pose(lastAngle)
    return true
  }
  function pose(t) {
    lastAngle = t
    hinge.rotation.z = pi * t
    spine.scale.x = (0.03 + depth * 0.5) * (1 - 0.87 * t)
    spine.scale.z = (0.03 + depth * 0.5) * (1 - 0.63 * t)
    for (const band of bands) {
      band.scale.x = spine.scale.x / 0.03
      band.scale.y = spine.scale.z / 0.03
    }
    base.rotation.y = -0.072 * (1 - t)
    // The back board stays on the pad as the cover rotates around the hinge.
    contact.rotation.y = base.rotation.y
    const span = W * Math.max(0, -Math.cos(pi * t))
    contact.scale.x = (W + 0.043 + span) * 1.25
    contact.position.x = X - 0.008 - span / 2
  }
  function turn(t) {
    leaf.visible = t > 0 && t < 1
    leafShadow.visible = leaf.visible
    if (!leaf.visible) return
    const shadeWidth = 0.26 * Math.sin(t * pi)
    leafShadow.scale.x = shadeWidth
    leafShadow.position.set(-W / 2 + shadeWidth * 0.5, 0.0173 + depth, 0)
    const pts = shape.attributes.position
    for (let i = 0; i < pts.count; i++) {
      const u = (i % 37) / 36
      const ang = t * pi + Math.sin(t * pi) * (0.44 * (1 - u) - 0.08 * (i < 37 ? 1 : -1) * u)
      const len = (W - 0.012) * u
      pts.setXYZ(
        i,
        len * Math.cos(ang),
        len * Math.sin(ang) + 0.002,
        ((i < 37 ? -1 : 1) * (H - 0.018)) / 2,
      )
    }
    pts.needsUpdate = true
    shape.computeBoundingSphere()
    paperFront.material.color.setScalar(0.62 + 0.38 * Math.abs(Math.cos(t * pi)))
    paperBack.material.color.copy(paperFront.material.color)
  }
  return {
    base,
    liner,
    right,
    pose,
    spread,
    turn,
    personalize,
    prepare(prev, next, forward) {
      const [a, b] = forward ? [prev, next] : [next, prev]
      spread(a[0], b[1])
      apply(paperFront, a[1])
      apply(paperBack, b[0], false, true)
    },
  }
}
