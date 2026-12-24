import * as T from '../../vendor/three.module.js'
import { mergeGeometries } from '../../vendor/three-addons/utils/BufferGeometryUtils.js'
export { T }
export const pi = Math.PI
export const xyz = (...v) => new T.Vector3(...v)
export const paint = (color, opts = {}) =>
  new T.MeshStandardMaterial({ color, roughness: 0.73, ...opts })
export const flat = (color, opts = {}) =>
  new T.MeshBasicMaterial({ color, toneMapped: false, ...opts })
export function node(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
export function mesh(parent, shape, material, x, y, z) {
  const o = new T.Mesh(shape, material)
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = !material.isMeshBasicMaterial
  parent.add(o)
  return o
}
const cube = new T.BoxGeometry(),
  pane = new T.PlaneGeometry(),
  tube = new T.CylinderGeometry(1, 1, 1, 32),
  ball = new T.SphereGeometry(1, 20, 12)
export function box(p, m, x, y, z, w, h, d) {
  const o = mesh(p, cube, m, x, y, z)
  o.scale.set(w, h, d)
  return o
}
export function oval(p, m, x, y, z, w, h, d) {
  const o = mesh(p, ball, m, x, y, z)
  o.scale.set(w, h, d)
  return o
}
export function panel(p, m, x, y, z, w, h, angle = 0) {
  const o = mesh(p, pane, m, x, y, z)
  o.scale.set(w, h, 1)
  o.rotation.x = angle
  return o
}
export function cyl(p, m, x, y, z, r, h, r2 = r) {
  const o = mesh(p, r === r2 ? tube : new T.CylinderGeometry(1, r2 / r, 1, 32), m, x, y, z)
  o.scale.set(r, h, r)
  return o
}
export function ring(p, m, x, y, z, r, line) {
  const o = mesh(p, new T.TorusGeometry(r, line, 6, r > 0.3 ? 96 : r > 0.06 ? 48 : 24), m, x, y, z)
  o.rotation.x = pi / 2
  return o
}
export function rod(p, m, a, b, r) {
  const diff = b.clone().sub(a)
  const middle = a.clone().lerp(b, 0.5)
  const o = cyl(p, m, ...middle.toArray(), r, diff.length())
  o.quaternion.setFromUnitVectors(xyz(0, 1, 0), diff.normalize())
  return o
}
export function arc(p, m, pts, r) {
  return mesh(
    p,
    new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((a) => xyz(...a))), 24, r, 8),
    m,
    0,
    0,
    0,
  )
}
export function round(p, m, x, y, z, w, h, d, r) {
  const s = new T.Shape(),
    a = w / 2 - r,
    b = h / 2 - r
  s.moveTo(-a, -h / 2)
  s.lineTo(a, -h / 2)
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -b)
  s.lineTo(w / 2, b)
  s.quadraticCurveTo(w / 2, h / 2, a, h / 2)
  s.lineTo(-a, h / 2)
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, b)
  s.lineTo(-w / 2, -b)
  s.quadraticCurveTo(-w / 2, -h / 2, -a, -h / 2)
  const g = new T.ExtrudeGeometry(s, {
    depth: d,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 2,
    curveSegments: 4,
  })
  g.translate(0, 0, -d / 2)
  return mesh(p, g, m, x, y, z)
}
export function fabric(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
// Reuse a fine grain tile across all printed covers. Painting the specks
// individually on every spine used to block input while the room loaded.
let clothGrain
export function grainOnPaper(c, w, h) {
  if (!clothGrain) {
    clothGrain = document.createElement('canvas')
    clothGrain.width = clothGrain.height = 128
    const tile = clothGrain.getContext('2d')
    let seed = 37
    const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    for (let i = 0; i < 2350; i++) {
      tile.fillStyle = i % 2 ? '#fff4ee19' : '#0002'
      tile.fillRect(rand() * 128, rand() * 128, 1 + rand() * 3, 1)
    }
  }
  c.fillStyle = c.createPattern(clothGrain, 'repeat')
  c.fillRect(0, 0, w, h)
}
const soft = fabric(256, 256, (c) => {
  const g = c.createRadialGradient(128, 128, 12, 128, 128, 128)
  g.addColorStop(0, '#2a1108d9')
  g.addColorStop(0.55, '#2a100873')
  g.addColorStop(1, '#3e1a0400')
  c.fillStyle = g
  c.fillRect(0, 0, 256, 256)
})
const shade = flat(0xffffff, { map: soft, transparent: true, depthWrite: false })
export function shadow(p, x, y, z, w, h) {
  return panel(p, shade, x, y + 0.001, z, w, h, -pi / 2)
}
// A soft rectangular footprint darkens the narrow gap below flat objects.
// The centre spans 80% of the texture, so its edge follows the actual prop.
const contactMap = fabric(256, 256, (c) => {
  c.fillStyle = '#1d0e08'
  for (const [spread, opacity] of [
    [11, 0.47],
    [3, 0.68],
  ]) {
    c.filter = 'blur(' + spread + 'px)'
    c.globalAlpha = opacity
    c.beginPath()
    c.roundRect(26, 26, 204, 204, 9)
    c.fill()
  }
})
const occlusion = flat(0xffffff, { map: contactMap, transparent: true, depthWrite: false })
export function footprint(p, x, y, z, w, h, angle = 0) {
  const o = panel(p, occlusion, x, y, z, w * 1.25, h * 1.25)
  o.rotation.set(-pi / 2, angle, 0, 'YXZ')
  return o
}
export function materials(redraw) {
  const loader = new T.TextureLoader()
  const load = (path, r = 1, v = 1, raw = false, aspect = 0) => {
    const t = loader.load(path, (map) => {
      if (aspect) {
        const ratio = map.image.width / map.image.height / aspect
        map.repeat.set(Math.min(1, 1 / ratio), Math.min(1, ratio))
        map.offset.set((1 - map.repeat.x) * 0.5, (1 - map.repeat.y) * 0.5)
      }
      redraw()
    })
    if (!raw) t.colorSpace = T.SRGBColorSpace
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(r, v)
    t.anisotropy = 4
    return t
  }
  const url = (s) => 'journal/scene/' + s + '.jpg'
  const wood = load(url('walnut'), 2.5, 1),
    grain = load(url('grain'), 2.5, 1, true)
  const varnish = load(url('varnish'), 2.5, 1, true)
  const normal = (n, x = 1, y = 1) => load(url(n + '-normal'), x, y, true)
  for (const t of [wood, grain, varnish]) t.rotation = pi / 2
  return {
    load,
    wood: paint(0xe4c9ac, {
      map: wood,
      normalMap: grain,
      roughnessMap: varnish,
      roughness: 0.96,
      normalScale: new T.Vector2(0.6, 0.6),
    }),
    dark: paint(0x9c6947, { map: load(url('trim')), normalMap: normal('trim') }),
    wall: paint(0xfbeddd, {
      map: load(url('white'), 1, 1),
      normalMap: normal('plaster'),
      normalScale: new T.Vector2(0.53, 0.53),
    }),
    linen: paint(0xffeacc, {
      map: load(url('linen'), 2, 3),
      normalMap: normal('weave', 2, 3),
      side: T.DoubleSide,
    }),
    trim: paint(0x998271, { map: load(url('trim')), normalMap: normal('trim') }),
    floor: paint(0xc09675, { map: load(url('floor')), normalMap: normal('plank') }),
    bronze: paint(0xa96932, { metalness: 0.78, roughness: 0.42, roughnessMap: varnish }),
    gold: paint(0xe7bd75, { metalness: 0.78, roughness: 0.33 }),
    ink: paint(0x182427, { roughness: 0.4 }),
    jade: paint(0x125346, { roughness: 0.19, metalness: 0.13 }),
    cream: paint(0xf6e8cf, { roughness: 0.24 }),
    paper: paint(0xffefd6),
    pad: paint(0xd0a985, {
      map: load(url('leather')),
      normalMap: normal('hide', 2.6, 2.1),
      normalScale: new T.Vector2(0.42, 0.42),
      roughness: 0.65,
    }),
    glow: flat(0xffe3a0),
  }
}
// Called only for the static shell after atlas UVs have been assigned.
export function batch(root) {
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert(),
    sets = new Map()
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.name || o.material.transparent) return
    // Preserve the second UV channel on baked panels. Keep each wall/furniture
    // group independently cullable, including in the reflected camera.
    const e = o.matrixWorld.elements
    const zone = e[14] > 2.95 ? 0 : e[12] < -1.27 ? 1 : e[12] < 1.4 ? 2 : e[12] < 3.85 ? 3 : 4
    const key = [
      zone,
      o.material.id,
      o.castShadow,
      o.receiveShadow,
      !!o.geometry.index,
      !!o.geometry.attributes.uv1,
    ].join('/')
    if (!sets.has(key)) sets.set(key, [])
    sets.get(key).push(o)
  })
  for (const list of sets.values()) {
    if (list.length < 2) continue
    const ref = list[0]
    const repeated = list.length > 5 && list.every((o) => o.geometry === ref.geometry)
    const out = repeated
      ? new T.InstancedMesh(ref.geometry, ref.material, list.length)
      : new T.Mesh(
          mergeGeometries(
            list.map((o) => o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld))),
          ),
          ref.material,
        )
    out.castShadow = ref.castShadow
    out.receiveShadow = ref.receiveShadow
    list.forEach((o, i) => {
      if (repeated) out.setMatrixAt(i, inv.clone().multiply(o.matrixWorld))
      o.removeFromParent()
    })
    root.add(out)
  }
}
