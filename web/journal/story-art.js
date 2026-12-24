import { image } from './ui.js'

export const styles = { wash: '透明水彩', pencil: '彩铅速写', oil: '厚涂油画' }
export async function scaled(src, size) {
  const img = await image(src)
  const canvas = document.createElement('canvas')
  const k = Math.min(1, size / Math.max(img.width, img.height))
  canvas.width = Math.max(1, Math.round(img.width * k))
  canvas.height = Math.max(1, Math.round(img.height * k))
  const c = canvas.getContext('2d', { willReadFrequently: true })
  c.fillStyle = '#fff7e5'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

// The vision model chooses a palette and focal area per frame. Paint strokes
// follow isophotes, with progressively finer marks around the focal subject.
const casts = {
  日光: [255, 226, 161],
  青绿: [147, 217, 187],
  暖棕: [235, 172, 116],
  薄暮: [231, 149, 125],
  夜色: [110, 146, 203],
}
export function paintFrame(input, style, { palette, focus, brush }) {
  const w = input.width,
    h = input.height
  const oil = style === 'oil',
    pencil = style === 'pencil'
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const c = out.getContext('2d', { willReadFrequently: true })
  const cast = casts[palette] || casts.日光
  const scene = {
    水面: { span: 1.48, soft: 0.77, angle: 0.04 },
    建筑: { span: 1, soft: 1.16 },
    远山: { span: 1.32, soft: 0.66 },
    草木: { span: 0.85, soft: 0.84 },
    人像: { span: 0.7, soft: 0.5 },
  }[brush] || { span: 1, soft: 0.8 }
  const center = (focus === '左' ? 0.29 : focus === '右' ? 0.71 : 0.5) * w
  // Keep line drawing separate from the translucent washes. First smooth
  // sensor noise, then lay in broad shapes with smaller strokes over them.
  c.filter = 'blur(' + Math.max(0.5, Math.max(w, h) / 720) + 'px)'
  c.drawImage(input, 0, 0)
  c.filter = 'none'
  const pixels = c.getImageData(0, 0, w, h).data
  const luminance = new Uint8Array(w * h)
  for (let i = 0; i < luminance.length; i++)
    luminance[i] = pixels[i * 4] * 0.299 + pixels[i * 4 + 1] * 0.587 + pixels[i * 4 + 2] * 0.114
  let seed = w * h + 73
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const get = (x, y) =>
    Math.min(h - 1, Math.max(0, y | 0)) * w + Math.min(w - 1, Math.max(0, x | 0))
  const tone = (v, l, channel) => {
    const base = l + (v - l) * (oil ? 1.28 : 1.15)
    const pigment = Math.round(base / (oil ? 18 : 22)) * (oil ? 18 : 22)
    const light = pencil ? 0.37 : oil ? 0.035 : 0.2
    return Math.round(
      pigment * (1 - light) + (250 - channel * 7) * light + (cast[channel] - 185) * 0.12,
    )
  }
  c.fillStyle = '#fdf6e5'
  c.fillRect(0, 0, w, h)
  c.lineCap = 'round'
  const unit = Math.max(0.55, Math.max(w, h) / 900)
  for (const radius of [16, 7, 3.1]) {
    const r = radius * unit
    const step = Math.max(1, r * 0.84)
    c.globalAlpha = radius === 16 ? 0.87 : oil ? 0.86 : 0.55
    for (let yy = -r; yy < h + r; yy += step)
      for (let xx = -r; xx < w + r; xx += step) {
        const x = xx + rand() * step,
          y = yy + rand() * step
        const i = get(x, y),
          l = luminance[i]
        const gx = luminance[get(x + r, y)] - luminance[get(x - r, y)]
        const gy = luminance[get(x, y + r)] - luminance[get(x, y - r)]
        const detail = Math.abs(gx) + Math.abs(gy)
        if (radius < 5 && detail < 12 + (Math.abs(x - center) / w) * 35 && rand() > 0.27) continue
        let angle = pencil ? -0.93 + rand() * 0.28 : Math.atan2(gx, -gy) + (rand() - 0.5) * 0.66
        if (!pencil && brush === '水面' && detail < 28 && y > h * 0.58)
          angle = scene.angle + (rand() - 0.5) * 0.14
        if (!pencil && brush === '建筑' && detail > 32)
          angle = (Math.round((angle * 4) / Math.PI) * Math.PI) / 4
        const length = r * (oil ? 1.9 : 1.23) * scene.span
        const dx = Math.cos(angle) * length,
          dy = Math.sin(angle) * length
        const shift = (rand() - 0.5) * (oil ? 31 : 15)
        const channel = (k) => Math.round(tone(pixels[i * 4 + k], l, k) + shift)
        c.strokeStyle = 'rgb(' + channel(0) + ',' + channel(1) + ',' + channel(2) + ')'
        c.lineWidth = r * (pencil ? 1.13 : 1.27 + rand() * 0.67)
        c.beginPath()
        c.moveTo(x - dx, y - dy)
        c.quadraticCurveTo(x - dy * 0.39, y + dx * 0.39, x + dx, y + dy)
        c.stroke()
        if (oil && radius < 8) {
          c.strokeStyle = rand() > 0.46 ? '#fff5c92a' : '#381b0821'
          c.lineWidth = 0.85 * unit
          c.stroke()
        }
      }
  }
  c.globalAlpha = 1
  const layer = c.getImageData(0, 0, w, h)
  const data = layer.data
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        j = i * 4,
        v = luminance[i]
      const edge = Math.max(
        0,
        luminance[get(x - 1, y)] +
          luminance[get(x + 1, y)] +
          luminance[get(x, y - 1)] +
          luminance[get(x, y + 1)] -
          4 * v,
      )
      const contour = Math.max(
        0,
        luminance[get(x - 2, y)] +
          luminance[get(x + 2, y)] +
          luminance[get(x, y - 2)] +
          luminance[get(x, y + 2)] -
          4 * v,
      )
      const shade =
        Math.min(88, (edge * 0.3 + contour * 0.7) * (pencil ? 1.82 : oil ? 0.22 : 0.69)) *
        scene.soft *
        (0.7 + 0.5 * rand())
      const hatch = pencil && (x + y * 0.65 + (rand() - 0.5) * 2) % 5 < 1.35 ? (255 - v) * 0.3 : 0
      const grain = (rand() + rand() - 1) * (pencil ? 32 : oil ? 13 : 17)
      const detail =
        (pencil ? 0.16 : oil ? 0.065 : 0.118) +
        (brush === '人像' ? 0.48 : 0.21) * Math.max(0, 1 - (Math.abs(x - center) * 3) / w)
      const dist = Math.min(x, y, w - x, h - y) / unit
      const fade = oil
        ? 0
        : Math.max(
            0,
            Math.min(1, (17 + Math.sin(x * 0.062 + y * 0.051) * 5 + 9 * rand() - dist) / 17),
          )
      for (let k = 0; k < 3; k++) {
        const colour = data[j + k] * (1 - detail) + tone(pixels[j + k], v, k) * detail
        data[j + k] = (colour - shade - hatch + grain) * (1 - fade) + (252 - k * 6) * fade
      }
    }
  c.putImageData(layer, 0, 0)
  return out.toDataURL('image/jpeg', 0.91)
}
