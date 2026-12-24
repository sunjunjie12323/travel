import { T, xyz } from './craft.js'

// Separate UVs for architectural surfaces. Pack in a stable order before instancing.
const size = 2048
export function layout(room) {
  const patches = []
  room.updateWorldMatrix(true, true)
  const origin = xyz(),
    a = xyz(),
    b = xyz()
  room.traverse((o) => {
    if (o.isInstancedMesh || !o.isMesh || o.geometry.type !== 'BoxGeometry' || o.material.transparent)
      return
    const s = o.getWorldScale(xyz())
    if (Math.max(s.x * s.y, s.x * s.z, s.y * s.z) < 0.079) return
    o.geometry = o.geometry.clone()
    const pos = o.geometry.attributes.position
    const uv = o.geometry.attributes.uv
    const attr = uv.clone()
    o.geometry.setAttribute('uv1', attr)
    o.userData.lightmapped = true
    for (let i = 0; i < 24; i += 4) {
      origin.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
      a.fromBufferAttribute(pos, i + 1)
        .applyMatrix4(o.matrixWorld)
        .sub(origin)
      b.fromBufferAttribute(pos, i + 2)
        .applyMatrix4(o.matrixWorld)
        .sub(origin)
      const n = b.clone().cross(a).normalize()
      const mid = origin.clone().addScaledVector(a, 0.5).addScaledVector(b, 0.5)
      const main = Math.abs(mid.x) < 1.4 && Math.abs(mid.z) < 0.83 && Math.abs(mid.y) < 0.06 && n.y > 0.9
      const density = main ? 248 : mid.z < 0.8 && mid.x < 3.74 && mid.y < 1.5 ? 85 : 60
      const w = Math.ceil(a.length() * density) + 2,
        h = Math.ceil(b.length() * density) + 2
      for (let j = 0; j < 4; j++) {
        if (o.name !== 'woven')
          uv.setXY(i + j, ((j % 2) * a.length()) / 1.8, ((1 - (j >> 1)) * b.length()) / 1.15)
      }
      patches.push({
        p: origin.toArray(),
        a: a.toArray(),
        b: b.toArray(),
        n: n.toArray(),
        w,
        h,
        attr,
        i,
      })
    }
  })
  let x = 0,
    y = 0,
    line = 0
  patches.sort((a, b) => b.h - a.h)
  for (const p of patches) {
    if (x + p.w > size) {
      y += line
      x = 0
      line = 0
    }
    p.x = x
    p.y = y
    for (let j = 0; j < 4; j++)
      p.attr.setXY(
        p.i + j,
        (x + 1.5 + (p.w - 3) * (j % 2)) / size,
        1 - (y + 1.5 + (p.h - 3) * (j >> 1)) / size,
      )
    x += p.w
    line = Math.max(line, p.h)
  }
  if (y + line > size) throw Error('Lightmap capacity exceeded')
  return patches.map(({ attr, i, ...data }) => data)
}

export function illuminate(room, redraw) {
  layout(room)
  const atlas = new T.TextureLoader().load('journal/scene/occlusion.jpg', redraw)
  atlas.channel = 1
  atlas.generateMipmaps = false
  atlas.minFilter = T.LinearFilter
  const sky = new T.TextureLoader().load('journal/scene/daylight.jpg', redraw)
  sky.channel = 1
  sky.generateMipmaps = false
  sky.minFilter = T.LinearFilter
  const variants = new Map()
  room.traverse((o) => {
    if (!o.userData.lightmapped) return
    const base = o.material
    if (!variants.has(base)) {
      const mat = base.clone()
      mat.aoMap = atlas
      mat.aoMapIntensity = 1
      mat.lightMap = sky
      mat.lightMapIntensity = 1.87
      variants.set(base, mat)
    }
    o.material = variants.get(base)
  })
  return (amount) =>
    variants.forEach((mat) => {
      mat.lightMapIntensity = 1.87 * amount
    })
}
