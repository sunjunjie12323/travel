import { T, xyz, fabric, pi } from './craft.js'
import { lens } from './lens.js'
import { buildRoom } from './room.js'
import { take, pose, orbit } from './director.js'
import { X, Z, makeBook } from './volume.js'
import { photos, db, memories } from '../state.js'

const clamp = (x, max = 1) => Math.max(0, Math.min(x, max))
const ease = (t) => t * t * t * (10 + t * (6 * t - 15))
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
export function createStudio(host, action) {
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(41, 1, 0.018, 32)
  scene.background = new T.Color(0xfde5b8)
  const low =
    new URLSearchParams(location.search).get('q') === 'low' || navigator.hardwareConcurrency <= 4
  const renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  const canvas = renderer.domElement
  const expose = lens(renderer, low)
  host.append(canvas)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFSoftShadowMap
  scene.add(new T.HemisphereLight(0xd4e5ff, 0xeeb48d, 1.02))
  const sun = new T.DirectionalLight(0xffe1af, 4.65)
  sun.position.set(4.83, 3.32, -3.48)
  sun.target.position.set(1.93, 0, 0.82)
  scene.add(sun.target)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -4.7,
    right: 5.5,
    top: 4.73,
    bottom: -3.72,
    near: 0.1,
    far: 13,
  })
  sun.shadow.mapSize.setScalar(low ? 1536 : 3072)
  sun.shadow.bias = -0.00021
  sun.shadow.normalBias = 0.0021
  scene.add(sun)
  const fill = new T.DirectionalLight(0xffead3, 0.42)
  fill.position.set(-1, 4, 3)
  scene.add(fill)
  let raf = 0,
    travel,
    station = 'desk',
    animateLeaf,
    changeLight,
    sleep = false,
    last = 0
  const aim = xyz(),
    origin = xyz(),
    offset = xyz(),
    pointer = xyz()
  function invalidate() {
    if (!sleep && !document.hidden && !raf) raf = requestAnimationFrame(frame)
  }
  let settled
  const ready = new Promise((resolve) => {
    settled = resolve
  })
  T.DefaultLoadingManager.onProgress = (_, done, total) => {
    const progress = document.getElementById('load-count')
    if (progress) progress.textContent = done + ' / ' + total
  }
  T.DefaultLoadingManager.onLoad = () => {
    registerSurfaces()
    setLight(ambient)
    invalidate()
    settled()
    T.DefaultLoadingManager.onLoad = T.DefaultLoadingManager.onProgress = undefined
  }
  const room = buildRoom(
      scene,
      (geometryChanged) => {
        if (geometryChanged === true) renderer.shadowMap.needsUpdate = true
        invalidate()
      },
      low,
    ),
    book = makeBook(scene, room.m)
  const ceiling = new T.PointLight(0xffbc75, 0.65, 4.2, 2)
  ceiling.position.set(1.68, 1.17, 1.42)
  scene.add(ceiling)
  const shelfLamp = new T.PointLight(0xffc179, 0.14, 1.68, 2)
  shelfLamp.position.set(2.59, 0.934, -0.279)
  scene.add(shelfLamp)
  const floorLamp = new T.PointLight(0xffad57, 0.24, 2.45, 2)
  floorLamp.position.set(-1.116, 0.495, 1.873)
  scene.add(floorLamp)
  const pm = new T.PMREMGenerator(renderer)
  const env = new T.Scene()
  env.background = new T.Color(0x49362b)
  // Window divisions, ceiling and bounced lamps have different luminance
  // and colour temperatures in the polished brass and enamel.
  function bounce(x, y, z, w, h, r, g, b) {
    const card = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: new T.Color(r, g, b) }),
    )
    card.position.set(x, y, z)
    if (Math.abs(y) > 4) card.rotation.x = -pi / 2
    else if (Math.abs(x) > 4) card.rotation.y = (-Math.sign(x) * pi) / 2
    else if (z > 0) card.rotation.y = pi
    env.add(card)
  }
  for (const x of [-2.18, -0.54, 1.1]) {
    bounce(x, 0.39, -4.8, 1.52, 1.65, 2.36, 2.31, 2.02)
    bounce(x, 2.37, -4.8, 1.52, 2.05, 3.58, 3.91, 4.17)
  }
  bounce(0, 4.8, 0, 8, 8, 0.54, 0.43, 0.33)
  bounce(-4.8, 1, 0, 2.4, 3, 1.3, 1.09, 0.72)
  bounce(4.8, 1.2, 0.7, 1.8, 3, 1.7, 1.27, 0.86)
  for (const x of [-2.55, -1.54, -0.53]) {
    bounce(x, 1.8, 4.5, 0.92, 1.82, 2.45, 2.3, 2.01)
    bounce(x, 0.24, 4.5, 0.92, 1.14, 1.2, 0.95, 0.72)
  }
  scene.environment = pm.fromScene(env, 0.01).texture
  pm.dispose()
  env.children.forEach((m) => {
    m.material.dispose()
    m.geometry.dispose()
  })
  renderer.shadowMap.needsUpdate = true
  let seed = 844
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const dustGeo = new T.BufferGeometry()
  dustGeo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: low ? 78 : 204 }, () => [
        rand() * 2 - 0.85,
        rand() * 1.14,
        rand() * 1.42 - 0.65,
      ]).flat(),
      3,
    ),
  )
  const dot = fabric(32, 32, (c) => {
    const g = c.createRadialGradient(16, 16, 0, 16, 16, 16)
    g.addColorStop(0, '#fff')
    g.addColorStop(1, '#fff0')
    c.fillStyle = g
    c.fillRect(0, 0, 32, 32)
  })
  const dust = new T.Points(
    dustGeo,
    new T.PointsMaterial({
      map: dot,
      size: 0.012,
      opacity: 0.58,
      transparent: true,
      color: 0xffe6b2,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  scene.add(dust)
  let ambient = 1
  const reflective = new Set()
  function registerSurfaces() {
    scene.traverse((o) => {
      if (o.material?.isMeshStandardMaterial) reflective.add(o.material)
    })
  }
  registerSurfaces()
  function setLight(t) {
    ambient = t
    room.skylight(t)
    sun.intensity = 4.86 * t
    for (const material of reflective) material.envMapIntensity = 0.32 + 0.61 * t
    fill.intensity = 0.12 + 0.125 * t
    ceiling.intensity = 2.33 - 1.73 * t
    floorLamp.intensity = 0.89 - 0.65 * t
    shelfLamp.intensity = 0.24 - 0.14 * t
    dust.material.opacity = 0.14 + 0.44 * t
    scene.children[0].intensity = 0.19 + 0.68 * t
    renderer.toneMappingExposure = 0.69 + 0.33 * t
    room.light.intensity = 0.97 - 0.51 * t
    scene
      .getObjectByName('valley')
      .material.color.setRGB(0.07 + 0.93 * t, 0.135 + 0.865 * t, 0.23 + 0.77 * t)
  }
  let opening = 0
  function go(id, instant = false) {
    pan = tilt = 0
    entering = false
    if (animateLeaf && id !== 'book') {
      book.turn(0)
      animateLeaf = null
    }
    travel = take(
      station,
      id,
      { pos: origin.clone().add(offset), look: aim.clone(), fov: cam.fov, open: opening },
      instant || reduced.matches,
    )
    station = id
    pointer.set(0, 0, 0)
    offset.copy(pointer)
    host.dataset.travelling = 'true'
    invalidate()
  }
  let entry = true,
    entering = false
  function resize() {
    // Bound multisampled HDR memory on large / high-DPI displays.
    const ratio = Math.min(
      devicePixelRatio,
      low ? 1.1 : 1.65,
      Math.sqrt((low ? 1500000 : 3200000) / (innerWidth * innerHeight)),
    )
    renderer.setDrawingBufferSize(innerWidth, innerHeight, ratio)
    cam.aspect = innerWidth / innerHeight
    if (entry) {
      entry = false
      const intro = !reduced.matches && !low && !db.settings.onboarded
      const start = pose(intro ? 'wide' : 'desk')
      origin.copy(start.pos)
      aim.copy(start.look)
      cam.fov = start.fov
      cam.updateProjectionMatrix()
      if (intro) {
        station = 'wide'
        entering = true
        host.dataset.travelling = 'true'
        Promise.race([ready, new Promise((r) => setTimeout(r, 1600))]).then(() => {
          if (entering) go('desk')
        })
      } else go(entering ? 'desk' : station, true)
    } else go(entering ? 'desk' : station, true)
  }
  const screen = new T.Vector3()
  function pin(id, x, y, z) {
    const el = document.getElementById('pin-' + id)
    if (!el || el.hidden) return
    screen.set(x, y, z).project(cam)
    el.style.left = (1 + screen.x) * 50 + '%'
    el.style.top = (1 - screen.y) * 50 + '%'
  }
  let orbitChanged = false
  let lastReflection = -Infinity
  const reflect = room.mirror.onBeforeRender
  room.mirror.onBeforeRender = function (...args) {
    // The projector matrix stays paired with the last captured image.
    if (this.userData.moving && last - lastReflection < (low ? 90 : 42)) return
    lastReflection = last
    reflect.apply(this, args)
  }
  function frame(now) {
    raf = 0
    const dt = Math.min(0.066, (now - last) / 1000)
    last = now
    if (travel) {
      const { opening: next, done } = travel(now, origin, aim, cam)
      if (opening !== next) {
        opening = next
        book.pose(next)
        // The spine and covers have their own moving contact shadows. Refresh
        // the full directional map once when the cover reaches its rest pose.
        if (next === 0 || next === 1) renderer.shadowMap.needsUpdate = true
      }
      if (done) {
        travel = null
        host.dataset.travelling = 'false'
      }
    }
    if (changeLight) {
      const u = clamp((now - changeLight.start) / 600)
      setLight(T.MathUtils.lerp(changeLight.from, changeLight.to, ease(u)))
      if (u === 1) changeLight = null
    }
    if (animateLeaf) {
      const t = animateLeaf
      const u = t.ms ? clamp((now - t.start) / t.ms) : 1
      book.turn(T.MathUtils.lerp(t.from, t.to, 1 - (1 - u) ** 3))
      if (u === 1) {
        animateLeaf = null
        t.done()
      }
    }
    const moving = offset.distanceToSquared(pointer) > 0.00000036
    if (moving) offset.lerp(pointer, 1 - Math.exp(-dt * 13))
    else offset.copy(pointer)
    cam.position.copy(origin).add(offset)
    cam.lookAt(aim)
    cam.updateMatrixWorld()
    if (!reduced.matches) {
      dust.position.y = Math.sin(now * 0.00038) * 0.064
      dust.position.x = Math.cos(now * 0.00023) * 0.045
    }
    pin('book', X, 0.103, Z + 0.26)
    const camera = room.mainCam.position,
      bag = room.cameraBag.position
    pin('camera', camera.x + 0.08, camera.y + 0.325, camera.z)
    pin('album', bag.x, bag.y + 0.54, bag.z)
    pin('profile', 5.74, 0.525, 1.18)
    room.mirror.visible = station === 'mirror' || station === 'wide' || (!!travel && origin.x > 1.9)
    const inMotion = !!(travel || moving || orbitChanged || changeLight)
    room.mirror.userData.moving = inMotion
    expose(scene, cam, cam.position.distanceTo(aim), opening, inMotion)
    if (inMotion || animateLeaf) invalidate()
    orbitChanged = false
  }
  // At the reading stop the camera faces the page. Project the actual mesh,
  // including book thickness, so the editing surface matches the printed page.
  function pageRect() {
    if (station !== 'book' || travel || animateLeaf || opening !== 1) return
    const project = (x, y) => xyz(x, y, 0).applyMatrix4(book.right.matrixWorld).project(cam)
    const a = project(-0.5, 0.5),
      b = project(0.5, -0.5)
    return new DOMRect(
      ((1 + a.x) * innerWidth) / 2,
      ((1 - a.y) * innerHeight) / 2,
      ((b.x - a.x) * innerWidth) / 2,
      ((a.y - b.y) * innerHeight) / 2,
    )
  }
  const ray = new T.Raycaster()
  const furniture = [
    [[0.7, -0.79, 3.18], [3.765, 1.931, 3.54], 'timeline'],
    [[-1.75, -0.79, -0.53], [-1.33, 1.931, 3.29], 'book'],
    [[-1.29, -0.27, -0.61], [1.31, 0.1, 0.75], 'desk'],
    [[1.43, -0.75, -0.87], [3.64, 1.568, 0.55], 'cabinet'],
    [[4.56, -0.24, 0.21], [5.74, 1.43, 2.14], 'mirror'],
  ].map(([lo, hi, id]) => [new T.Box3(xyz(...lo), xyz(...hi)), id])
  function pick(e) {
    ray.setFromCamera(
      { x: (2 * e.clientX) / innerWidth - 1, y: 1 - (2 * e.clientY) / innerHeight },
      cam,
    )
    if (station === 'book') {
      const hit = ray.intersectObjects([book.right, book.liner])[0]
      if (!hit) return
      return hit.object === book.right
        ? { side: 'right', x: hit.uv.x, y: 1 - hit.uv.y }
        : { side: 'left', x: 1 - hit.uv.x, y: hit.uv.y }
    }
    const candidates = [book.base, room.film, room.atlas.frame]
    if (room.mirror.visible) candidates.push(room.mirror)
    // Reject rays outside the loaded props before testing individual triangles.
    for (const obj of [room.deskCam, room.mainCam, room.cameraBag]) {
      if (!obj.children.length) continue
      const bounds = (obj.userData.hitBox ??= new T.Box3().setFromObject(obj))
      if (ray.ray.intersectsBox(bounds)) candidates.push(obj)
    }
    const hit = ray.intersectObjects(candidates, true)[0]
    if (hit) {
      for (let o = hit.object; o; o = o.parent) {
        if (o === room.atlas.frame && o.visible) return 'map'
        if (o === book.base) return 'book'
        if (o === room.mirror) return station === 'mirror' ? 'profile' : 'mirror'
        if (o === room.cameraBag) return 'album'
        if (o === room.mainCam || o === room.deskCam) return 'camera'
        if (o.parent === room.film) {
          if (station === 'mirror' && !o.userData.record) return 'showcase'
          return o.userData.record ? ['memory', o.userData.record] : 'album'
        }
      }
    }
    if (station === 'wide') {
      let nearest = Infinity,
        action
      const point = xyz()
      for (const [box, link] of furniture) {
        if (!ray.ray.intersectBox(box, point)) continue
        const d = point.distanceToSquared(cam.position)
        if (d < nearest) {
          nearest = d
          action = link
        }
      }
      return action === 'timeline' && !memories().length ? 'album' : action
    }
  }
  let hoverEvent, hoverFrame
  function hover() {
    hoverFrame = 0
    if (down || sleep || travel || station === 'book') return
    canvas.style.cursor = pick(hoverEvent) ? 'pointer' : 'grab'
  }
  let down,
    tapAction,
    pan = 0,
    tilt = 0
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) return
    tapAction = null
    if (station === 'book' || travel || e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    down = { x: e.clientX, y: e.clientY, pan, tilt }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (station === 'book' || travel) return
    if (!down && e.pointerType === 'mouse') {
      hoverEvent = e
      if (!hoverFrame) hoverFrame = requestAnimationFrame(hover)
    }
    if (station === 'wide' && down) {
      pan = down.pan + (e.clientX - down.x) * 0.005
      tilt = Math.max(-0.95, Math.min(0.95, down.tilt + (e.clientY - down.y) * 0.004))
      orbit(pan, tilt, origin, aim)
      orbitChanged = true
      invalidate()
      return
    }
    if (reduced.matches) return
    if (down)
      pointer.set(
        Math.max(-0.29, Math.min(0.29, (down.x - e.clientX) * 0.0017)),
        Math.max(-0.11, Math.min(0.11, (e.clientY - down.y) * 0.001)),
        0,
      )
    else if (e.pointerType === 'mouse') {
      const x = (e.clientX / innerWidth - 0.5) * 0.061
      const y = (0.5 - e.clientY / innerHeight) * 0.036
      if (Math.hypot(pointer.x - x, pointer.y - y) < 0.0008) return
      pointer.set(x, y, 0)
    }
    invalidate()
  })
  document.addEventListener('keydown', (e) => {
    if (sleep || travel || station !== 'wide' || !e.key.startsWith('Arrow')) return
    if (e.key === 'ArrowRight') pan -= 0.13
    if (e.key === 'ArrowLeft') pan += 0.13
    if (e.key === 'ArrowUp') tilt = Math.min(0.95, tilt + 0.09)
    if (e.key === 'ArrowDown') tilt = Math.max(-0.95, tilt - 0.09)
    orbit(pan, tilt, origin, aim)
    orbitChanged = true
    invalidate()
  })
  const reset = () => {
    down = null
    tapAction = null
    pointer.set(0, 0, 0)
    invalidate()
  }
  canvas.addEventListener('pointercancel', reset)
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !e.isPrimary) return
    const dx = e.clientX - down.x,
      dy = e.clientY - down.y
    reset()
    if (Math.hypot(dx, dy) < 9) {
      tapAction = pick(e)
    } else if (Math.abs(dx) > Math.max(66, Math.abs(dy) * 1.4) && station !== 'wide') {
      const all = ['desk', 'cabinet', 'mirror'],
        dest = all[all.indexOf(station) - Math.sign(dx)]
      if (dest) action(dest)
    }
  })
  // Opening a dialog on pointerup lets the tap's following click hit a control inside it.
  canvas.addEventListener('click', () => {
    const a = tapAction
    tapAction = null
    if (!a || travel || station === 'book') return
    if (Array.isArray(a)) action(...a)
    else action(a)
  })
  function refresh() {
    room.updatePhotos(photos().filter((s) => !s.privateOnly))
    if (book.personalize(memories().filter((s) => !s.privateOnly)))
      renderer.shadowMap.needsUpdate = true
    invalidate()
  }
  document.addEventListener('journal-change', (e) => {
    if (!e.detail?.layoutOnly) refresh()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) invalidate()
  })
  addEventListener('resize', resize)
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    sleep = true
    action('lost')
  })
  canvas.addEventListener('webglcontextrestored', () => {
    sleep = false
    lastReflection = -Infinity
    renderer.shadowMap.needsUpdate = true
    invalidate()
    action('restored')
  })
  setInterval(() => {
    if (document.hidden || sleep || !['wide', 'cabinet'].includes(station)) return
    const list = photos().filter((s) => !s.privateOnly)
    if (list.length > 1) room.updatePhotos(list, (room.slot + 1) % list.length)
  }, 7000)
  setLight(1)
  if (renderer.extensions.has('KHR_parallel_shader_compile')) expose.warm?.(scene, cam)
  refresh()
  resize()
  return {
    go,
    pageRect,
    pick,
    ready,
    canvas,
    invalidate,
    book,
    pause(value) {
      sleep = value
      if (!value) invalidate()
    },
    light(night) {
      const to = night ? 0 : 1
      if (reduced.matches) setLight(to)
      else changeLight = { start: performance.now(), from: ambient, to }
      invalidate()
    },
    flip(from, to, done) {
      animateLeaf = {
        from,
        to,
        start: performance.now(),
        ms: reduced.matches ? 0 : 160 + 440 * Math.abs(to - from),
        done,
      }
      invalidate()
    },
  }
}
