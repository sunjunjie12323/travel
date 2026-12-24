import { T, pi, xyz } from './craft.js'
import { W, H, X, Z } from './volume.js'

const specs = (pos, look, fov, open = 0) => ({ pos: xyz(...pos), look: xyz(...look), fov, open })
const lerp = T.MathUtils.lerp
const smooth = (t, a = 0, b = 1) => T.MathUtils.smootherstep(t, a, b)

// Each stop is composed in world coordinates, leaving space for the controls.
export function pose(id) {
  const aspect = innerWidth / innerHeight,
    vertical = aspect <= 1
  if (id === 'book') {
    const single = aspect < 1.1
    const bookWidth = single ? W : W * 2
    const side = single ? 24 : innerWidth >= 1100 ? 190 : 64
    const roomY = Math.max(0.32, (innerHeight - (innerHeight < 530 ? 114 : 192)) / innerHeight)
    const fullH = Math.max(H / roomY, bookWidth / (aspect * (1 - side / innerWidth)))
    const cx = single ? X : X - W / 2
    const dist = fullH / (2 * Math.tan(pi / 9))
    return specs([cx, 0.066 + dist, Z + 0.0001], [cx, 0.066, Z], 40, 1)
  }
  if (id === 'wide')
    return specs([3.79, 0.959, 2.963], [vertical ? 0.54 : 1.09, 0.291, 0.065], vertical ? 80 : 63)
  if (id === 'cabinet') {
    // Keep both props in frame. The controls sit below them on narrow screens.
    const stacked = vertical || (innerWidth <= 810 && innerHeight > 530)
    const x = stacked ? 2.67 : 2.28
    const halfWidth = stacked ? 0.71 : 1.18
    const fit = T.MathUtils.radToDeg(2 * Math.atan(halfWidth / (1.8 * aspect)))
    return specs(
      [x, 0.832, 2],
      [x, stacked ? 0.045 : 0.27, -0.22],
      Math.max(stacked ? 48 : 41, fit),
    )
  }
  if (id === 'mirror')
    return specs(
      [vertical ? 3.12 : 3.03, 1.04, vertical ? 1.31 : 1.813],
      [5.48, 0.58, vertical ? 1.18 : 0.83],
      vertical ? 48 : 42,
    )
  const shift = vertical ? 0 : Math.min(0.42, aspect * 0.207)
  return specs(
    [X - shift + 0.235, vertical ? 1.22 : 1.028, vertical ? 1.69 : 1.709],
    [X - shift, vertical ? -0.015 : 0.114, -0.03],
    vertical ? Math.min(63, Math.max(45, 24 / aspect)) : 41.5,
  )
}

// Move the observer through free space while looking around. At the initial
// angle this matches the door view. Looking back steps away from the back shelf.
export function orbit(pan, tilt, origin, aim) {
  const base = pose('wide')
  const dir = base.look
    .clone()
    .sub(base.pos)
    .applyAxisAngle(xyz(0, 1, 0), pan)
  const yaw = Math.atan2(-dir.x, -dir.z)
  const z = Math.cos(yaw)
  const slide = 1 - Math.cos(pan)
  origin.set(
    2.124 + 2.03 * Math.sin(yaw) + 0.282 * Math.cos(pan),
    0.959 + 0.045 * slide,
    1.612 + (z < 0 ? 1.17 : 1.405) * z + 0.322 * Math.cos(pan),
  )
  const initial = Math.atan2(base.pos.x - base.look.x, base.pos.z - base.look.z)
  origin.x += base.pos.x - (2.406 + 2.03 * Math.sin(initial))
  origin.z += base.pos.z - (1.934 + 1.405 * Math.cos(initial))
  origin.z = Math.min(2.963, origin.z)
  dir.y += tilt * 3.6
  aim.copy(dir).add(origin)
}

// Cubic dolly tracks run on the aisle side of the desk. The lens, subject
// and book hinge each have their own timing. Interruptions start at the live pose.
export function take(from, to, start, instant) {
  const end = pose(to),
    distance = start.pos.distanceTo(end.pos)
  const reading = to === 'book' || from === 'book'
  const across = distance > 1.2 && !reading
  const overview = to === 'wide' || from === 'wide'
  const p = start.pos.clone().lerp(end.pos, 0.28),
    q = start.pos.clone().lerp(end.pos, 0.72)
  const subject = start.look.clone().lerp(end.look, 0.46)
  if (reading) {
    const forward = to === 'book'
    const near = forward ? q : p,
      far = forward ? p : q
    near.y += 0.15
    far.y += 0.065
    near.x += 0.085
    far.x += 0.125
    subject.set(X - 0.029, 0.107, Z + 0.025)
  } else if (across) {
    p.z = Math.max(p.z, overview ? 2.31 : 2.134)
    q.z = Math.max(q.z, 2.04)
    p.y = 1.021
    q.y = 1.04
    if (overview) {
      const door = to === 'wide' ? q : p
      door.z = 2.91
      door.x = lerp(door.x, 3, 0.5)
      subject.y += 0.23
    } else if (to === 'mirror' || from === 'mirror') {
      subject.x = 2.941
      subject.y = 0.516
      subject.z = -0.08
    }
  }
  const track = new T.CubicBezierCurve3(start.pos, p, q, end.pos)
  const focus = new T.QuadraticBezierCurve3(start.look, subject, end.look)
  const reversed =
    start.look.clone().sub(start.pos).normalize().dot(end.look.clone().sub(end.pos).normalize()) <
    -0.24
  const rotation = (at) =>
    new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(at.pos, at.look, xyz(0, 1, 0)))
  const qa = rotation(start),
    qb = rotation(end),
    rot = qa.clone()
  const duration = instant
    ? 0
    : distance < 0.002
      ? 230
      : reading
        ? 1010
        : overview
          ? 1680
          : across
            ? Math.min(1440, 880 + distance * 138)
            : 710
  const stamp = performance.now()
  return function advance(now, origin, aim, cam) {
    const u = duration ? T.MathUtils.clamp((now - stamp) / duration, 0, 1) : 1
    const k = smooth(u)
    track.getPoint(k, origin)
    if (reversed && u < 1) {
      rot.slerpQuaternions(qa, qb, k)
      aim
        .set(0, 0, -lerp(start.pos.distanceTo(start.look), end.pos.distanceTo(end.look), k))
        .applyQuaternion(rot)
        .add(origin)
    } else focus.getPoint(reading && to === 'book' ? smooth(u, 0, 0.89) : k, aim)
    if (reading && !reversed) {
      const align = to === 'book' ? smooth(u, 0.36, 0.89) : 1 - smooth(u, 0.08, 0.65)
      aim.x = lerp(aim.x, origin.x, align)
      aim.z = Math.min(aim.z, origin.z - 0.0001)
    }
    cam.fov = lerp(start.fov, end.fov, k) + (across ? 4 : 0) * Math.sin(k * pi)
    cam.updateProjectionMatrix()
    const opening = lerp(
      start.open,
      end.open,
      to === 'book' ? smooth(u, 0.19, 0.91) : smooth(u, 0.03, 0.78),
    )
    return { opening, done: u === 1 }
  }
}
