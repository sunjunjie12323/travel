import { db, save, chapters, cleanDate, source, uid, today, memories } from './state.js'
import {
  $,
  btn,
  tool,
  view,
  show,
  actions,
  run,
  close,
  panel,
  toast,
  esc,
  field,
  form,
  row,
  image,
  crop,
  download,
  confirmAction,
} from './ui.js'

import { storySpread } from './story-paper.js'
import { placeFields, defaults, region } from './places.js'
const w = 768,
  h = 1038
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const symbols = [
  'tree',
  'sun',
  'cloud',
  'mountain',
  'heart',
  'ticket',
  'camera',
  'star',
  'bowl',
  'flag',
]
const pages = () => {
  const groups = chapters()
  const list = [{ toc: true, groups }]
  const loose = db.stickers.filter((s) => s.placed && !s.province)
  const pageOf = (s) => Number(s.page) || 0
  const extras = db.stickers.filter((s) => s.placed && s.province && s.builtin)
  const orphan = new Set(
    [...Object.keys(db.strokes), ...Object.keys(db.decors)].map(Number).filter(Number.isFinite),
  )
  const owners = new Map()
  for (const s of db.stickers)
    if (s.placed && !owners.has(pageOf(s))) owners.set(pageOf(s), s.province || '')
  for (const [province, records] of [...groups, ['', loose]]) {
    if (province) list.push({ province, cover: true, items: records })
    const stickers = extras.filter((s) =>
      province ? s.province === province : !groups.some(([name]) => s.province === name),
    )
    const items = records.concat(stickers)
    const nums = [...new Set(items.map(pageOf))]
    if (!province) nums.push(...[...orphan].filter((n) => !nums.includes(n)))
    for (const n of nums.sort((a, b) => a - b)) {
      orphan.delete(n)
      // Older books could mix several provinces on one numbered page.
      // Give the existing drawing to one stable owner and keep new strokes separate.
      const key = owners.has(n) && owners.get(n) !== province ? province + '@' + n : n
      list.push({ province, n, key, items: items.filter((s) => pageOf(s) === n) })
    }
  }
  const n = Math.max(-1, ...list.map((p) => p.n ?? -1)) + 1
  list.push({ blank: true, n, key: n, items: [] })
  return list
}
const cache = new Map()
function paper(left = false) {
  const sheet = document.createElement('canvas')
  sheet.width = w
  sheet.height = h
  const c = sheet.getContext('2d')
  const g = c.createLinearGradient(left ? w : 0, 0, left ? 0 : w, 0)
  g.addColorStop(0, '#bbab8b')
  g.addColorStop(0.06, '#f6edd8')
  g.addColorStop(0.38, '#fffaf0')
  g.addColorStop(1, '#f7efd9')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  c.strokeStyle = '#a491654f'
  c.strokeRect(33, 34, w - 66, h - 68)
  c.fillStyle = '#1c473b'
  c.textAlign = 'center'
  return c
}
function text(c, words, x, y, size, max = 640, lines = 3) {
  c.font = `${size}px LX,serif`
  let line = '',
    i = 0
  for (const ch of String(words || '')) {
    if (ch === '\n' || c.measureText(line + ch).width > max) {
      c.fillText(line, x, y)
      i++
      y += size * 1.48
      if (i >= lines) return y - size * 1.48
      line = ''
    }
    if (ch !== '\n') line += ch
  }
  c.fillText(line, x, y)
  return y
}
function art(c, s, x, y, width, height) {
  const img = cache.get(source(s))
  if (img) crop(c, img, x, y, width, height)
}
const emojiSize = (s) => 52 * (s.scale || 1)
function paintEmoji(c, value, size) {
  // A color glyph's advance can exceed its visible width. Keep the whole
  // sequence together and center the visible ink around the rotation pivot.
  c.fillStyle = '#143c33'
  c.font = `${size * 0.75}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  const m = c.measureText(value)
  const x = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2
  const y = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  if (Number.isFinite(x) && Number.isFinite(y)) c.fillText(value, x, y)
  else {
    c.textBaseline = 'middle'
    c.fillText(value, 0, 0)
  }
}
function containsSticker(s, uv) {
  const dx = (uv.x - s.x) * w
  const dy = (uv.y - s.y) * h
  const angle = ((s.rot || 0) * Math.PI) / 180
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  const x = dx * cos + dy * sin,
    y = dy * cos - dx * sin
  const { left, top, width, height } = bounds(s)
  return x >= left && x <= left + width && y >= top && y <= top + height
}
function bounds(s) {
  const emoji = s.builtin === 'emoji'
  const size = emoji ? emojiSize(s) : 354 * (s.scale || 1)
  const edge = size / 2 + (emoji ? 0 : 18)
  const bottom = s.builtin ? edge : s.text ? Math.max(edge, lastLine.get(s) || 0) : edge + 50
  return { left: -edge, top: -edge, width: 2 * edge, height: edge + bottom }
}
const lastLine = new WeakMap()
function drawSticker(c, s, active) {
  c.save()
  c.translate(s.x * w, s.y * h)
  c.rotate(((s.rot || 0) * Math.PI) / 180)
  const emoji = s.builtin === 'emoji'
  const size = emoji ? emojiSize(s) : 354 * (s.scale || 1)
  if (emoji) {
    paintEmoji(c, s.text, size)
  } else if (s.text) {
    c.fillStyle = '#143c33'
    lastLine.set(s, text(c, s.text, 0, -12, 39 * (s.scale || 1), size, 8) + 24)
  } else {
    const img = cache.get(source(s))
    c.shadowColor = '#31170349'
    c.shadowBlur = 15
    c.shadowOffsetY = 6
    if (!s.cutout && !s.builtin) {
      c.fillStyle = '#fff'
      c.fillRect(-size / 2 - 12, -size / 2 - 12, size + 24, size + 65)
      c.shadowBlur = 0
    }
    if (img) {
      const ratio = img.width / img.height
      if (s.cutout || s.builtin) crop(c, img, -size / 2, -size / 2, size, size)
      else {
        const width = Math.min(size, size * ratio),
          height = Math.min(size, size / ratio)
        c.fillStyle = '#f3eee3'
        c.fillRect(-size / 2, -size / 2, size, size)
        c.drawImage(img, -width / 2, -height / 2, width, height)
        c.fillStyle = '#c8a66994'
        c.fillRect(-size * 0.17, -size / 2 - 24, size * 0.34, 34)
      }
    }
    c.shadowBlur = 0
    c.fillStyle = '#53402b'
    if (!s.builtin) text(c, s.title || s.message, 0, size / 2 + 39, 29, size, 1)
  }
  if (active) {
    c.strokeStyle = '#af6a31'
    if (emoji) {
      c.lineWidth = Math.min(4, size / 12)
      c.setLineDash([size / 12, size / 20])
      c.strokeRect(-size / 2, -size / 2, size, size)
    } else {
      c.setLineDash([10, 7])
      const box = bounds(s)
      c.strokeRect(box.left, box.top, box.width, box.height)
    }
  }
  c.restore()
}
function render(p, index, selected, layers) {
  if (p.storyBook) return storySpread(p.storyBook, index, cache.get(p.art))
  let c = paper()
  const left = layers ? null : paper(true)
  const title = p.toc ? '旅行目录' : p.province || '旅途随笔'
  const entry = p.items?.filter((s) => !s.builtin).sort((a, b) => a.y - b.y)[0]
  const cover =
    p.items?.find((s) => !s.builtin && source(s)) ||
    (p.toc ? memories().find((s) => s.placed && source(s)) : null)
  const pic = cover && cache.get(source(cover))
  if (left) {
    text(left, entry && !p.cover ? entry.city || title : '素 旅 记', w / 2, 157, 56, 640, 1)
    if (!p.toc && entry) {
      const cities = [
        ...new Set(
          p.items
            .filter((s) => !s.builtin)
            .map((s) => s.city || s.place)
            .filter(Boolean),
        ),
      ]
      left.save()
      left.translate(383, 410)
      left.rotate(-0.081)
      left.fillStyle = '#9d452f'
      left.strokeStyle = '#a2543e'
      for (const r of [169, 153]) {
        left.lineWidth = r === 169 ? 5 : 2
        left.beginPath()
        left.arc(0, 0, r, 0, Math.PI * 2)
        left.stroke()
      }
      left.font = '23px Georgia'
      left.fillText('T R A V E L', 0, -89)
      left.lineWidth = 3
      left.beginPath()
      left.moveTo(-113, -21)
      left.lineTo(-59, -66)
      left.lineTo(-14, -31)
      left.lineTo(21, -73)
      left.lineTo(86, -20)
      left.lineTo(114, -20)
      left.stroke()
      left.fillRect(-112, -11, 224, 2)
      left.fillRect(-112, 57, 224, 2)
      left.font = 'bold 32px Georgia'
      left.fillText(cleanDate(entry).replaceAll('-', ' / '), 0, 36, 218)
      left.font = '30px LX, serif'
      left.fillText(p.province || '在路上', 0, 108, 173)
      left.restore()
      left.fillStyle = '#ae8950'
      left.fillRect(283, 649, 202, 2)
      text(left, cities.join(' · ') || '旅 途 随 笔', w / 2, 710, 30, 604, 1)
      left.fillStyle = '#1c473b'
    } else if (pic) {
      left.save()
      left.translate(w / 2, 481)
      left.rotate(-0.052)
      left.shadowColor = '#2d261d4a'
      left.shadowBlur = 20
      left.fillStyle = 'white'
      left.fillRect(-265, -234, 530, 496)
      left.shadowBlur = 0
      art(left, cover, -249, -219, 498, 433)
      left.fillStyle = '#c6ae7f9c'
      left.rotate(0.095)
      left.fillRect(-92, -249, 184, 45)
      left.restore()
    } else {
      left.fillStyle = '#e6ba72'
      left.beginPath()
      left.arc(467, 466, 89, 0, 2 * Math.PI)
      left.fill()
      for (let j = 0; j < 4; j++) {
        left.fillStyle = ['#c6cfb5', '#91ab91', '#597c6c', '#214638'][j]
        left.beginPath()
        for (let x = 80; x <= 688; x += 4)
          left.lineTo(
            x,
            540 + j * 45 + Math.sin(0.012 * x + j * 1.6) * 48 + Math.sin(0.04 * x + j) * 10,
          )
        left.lineTo(688, 738)
        left.lineTo(80, 738)
        left.fill()
      }
    }
    text(
      left,
      p.toc
        ? db.settings.name
          ? db.settings.name + ' 的旅行绘本'
          : '我的旅行绘本'
        : entry?.message || entry?.title || entry?.place || title,
      w / 2,
      822,
      38,
      630,
      2,
    )
    text(
      left,
      p.toc
        ? 'T R A V E L    J O U R N A L'
        : entry
          ? 'S U   L V   J I     /     ' + String(index).padStart(2, '0')
          : '',
      w / 2,
      949,
      26,
    )
  }
  text(c, title, w / 2, 118, 51, 620, 1)
  if (entry && !p.cover) {
    const desc = [
      entry.city !== title ? entry.city : '',
      entry.place,
      cleanDate(entry).replaceAll('-', ' / '),
    ]
      .filter(Boolean)
      .join('   ·   ')
    c.fillStyle = '#83623d'
    text(c, desc, w / 2, 184, 24, 616, 1)
  }
  c.fillStyle = '#9b733c'
  c.fillRect(w / 2 - 35, 144, 70, 3)
  c.fillStyle = '#1c473b'
  if (p.toc) {
    c.textAlign = 'left'
    p.groups.slice(0, 8).forEach(([name, group], i) => {
      const y = 238 + i * 86
      text(c, String(i + 1).padStart(2, '0') + '   ' + name, 84, y, 34)
      text(c, group.length + ' 张   ›', 544, y, 29)
      c.fillStyle = '#a9916855'
      c.fillRect(78, y + 27, 610, 1)
      c.fillStyle = '#1c473b'
    })
    c.textAlign = 'center'
    if (!p.groups.length) {
      text(c, '第一段旅程', w / 2, 430, 49)
      text(c, '贴一张照片，或写下今天的故事。', w / 2, 515, 33)
      text(c, '标注省份后，回忆会自动成章。', w / 2, 578, 31)
    } else
      text(c, p.groups.length > 8 ? '点上方目录查看全部章节' : '轻触章节或向左翻页', w / 2, 940, 26)
  } else if (p.cover) {
    if (pic) art(c, cover, 81, 214, 606, 485)
    text(c, '共 ' + p.items.length + ' 段回忆', w / 2, 794, 39)
    text(
      c,
      [...new Set([cleanDate(p.items.at(-1)), cleanDate(p.items[0])])].join('  —  '),
      w / 2,
      869,
      30,
    )
  } else {
    for (let y = 219; y < 965; y += 52) {
      c.fillStyle = '#9671451f'
      c.fillRect(68, y, 632, 2)
    }
    if (p.blank) {
      c.fillStyle = '#796950'
      text(c, '留一页，给下一次出发。', w / 2, 540, 34)
    }
    c.lineWidth = 5
    c.lineCap = 'round'
    c.strokeStyle = '#234f43'
    for (const path of db.strokes[p.key] || []) {
      c.beginPath()
      for (const point of path) c.lineTo(point.x * w, point.y * h)
      c.stroke()
    }
    for (const d of db.decors[p.key] || []) text(c, d.content, d.x * w, d.y * h, 67)
    for (const s of p.items) {
      if (layers && s === selected) {
        layers.base = c.canvas
        c = layers.top
        c.textAlign = 'center'
        c.lineWidth = 5
        c.lineCap = 'round'
      } else drawSticker(c, s, selected === s)
    }
  }
  c.fillStyle = '#876c4b'
  text(c, String(index + 1), w / 2, 988, 23)
  return [left?.canvas, c.canvas]
}
export async function proofSheet(items, number) {
  const pictures = await Promise.all(items.map(async (s) => [source(s), await image(source(s))]))
  const added = pictures.filter(([src]) => !cache.has(src))
  for (const [src, img] of added) cache.set(src, img)
  try {
    const [l, r] = render({ province: items[0].province, key: 'preview', items }, number, null)
    const c = document.createElement('canvas')
    c.width = w * 2
    c.height = h
    const ctx = c.getContext('2d')
    ctx.drawImage(l, 0, 0)
    ctx.drawImage(r, w, 0)
    return c.toDataURL('image/jpeg', 0.92)
  } finally {
    for (const [src] of added) cache.delete(src)
  }
}
export function installBook(studio) {
  const bar = $('#reader')
  let storyId,
    list = [],
    num = 0,
    current,
    selected,
    drawing = false,
    redo = [],
    gesture,
    turning = false,
    revision = 0
  const pointers = new Map()
  const canvas = studio?.canvas || document.createElement('canvas')
  if (!studio) {
    canvas.id = 'paper-2d'
    canvas.width = w
    canvas.height = h
    canvas.hidden = true
    $('#stage').append(canvas)
  }
  function display(sheets) {
    current = sheets
    if (studio) {
      studio.book.spread(...sheets)
      studio.invalidate()
    } else canvas.getContext('2d').drawImage(sheets[1], 0, 0)
  }
  // Composite three fixed rasters while dragging. Only the middle layer
  // transforms. Keep the original stacking order, even for overlapping photos.
  let floating,
    paintFrame = 0
  function clearLayer() {
    floating?.remove()
    floating = null
  }
  function lift(g) {
    const s = g.item
    const rect = studio ? studio.pageRect() : canvas.getBoundingClientRect()
    if (!rect?.width || !rect.height) return
    const surface = (width, height) => {
      const el = document.createElement('canvas')
      el.width = width
      el.height = height
      return el.getContext('2d')
    }
    const layers = { top: surface(w, h) }
    render(list[num], num, s, layers)
    if (!layers.base) return
    const scale = s.scale || 1
    const size = Math.ceil((s.builtin === 'emoji' ? 52 : 354) * scale + 114)
    const ink = surface(size, s.text && !s.builtin ? Math.ceil(950 * scale + 120) : size + 100)
    ink.lineWidth = 5
    ink.lineCap = 'round'
    ink.textAlign = 'center'
    drawSticker(
      ink,
      { ...s, x: ink.canvas.width / (2 * w), y: ink.canvas.height / (2 * h), rot: 0 },
      true,
    )
    const layer = document.createElement('div')
    layer.className = 'paper-drag'
    layer.setAttribute('aria-hidden', 'true')
    Object.assign(layer.style, {
      width: w + 'px',
      height: h + 'px',
      left: rect.x + 'px',
      top: rect.y + 'px',
      transform: 'scale(' + rect.width / w + ',' + rect.height / h + ')',
    })
    layer.append(layers.base, ink.canvas, layers.top.canvas)
    g.rect = rect
    g.move = () => {
      ink.canvas.style.transform = `translate3d(${s.x * w - ink.canvas.width / 2}px,${s.y * h - ink.canvas.height / 2}px,0) rotate(${s.rot || 0}deg) scale(${(s.scale || 1) / scale})`
    }
    g.move()
    clearLayer()
    floating = layer
    $('#stage').append(layer)
  }
  function paint() {
    if (paintFrame || bar.hidden || turning) return
    paintFrame = requestAnimationFrame(() => {
      paintFrame = 0
      if (bar.hidden || turning || gesture?.dir) return
      if (gesture?.move) {
        gesture.move()
        return
      }
      display(render(list[num], num, selected))
      // Remove after the renderer's already queued frame has the final pose.
      const old = floating
      if (old)
        requestAnimationFrame(() => {
          if (old === floating && !gesture?.move) clearLayer()
        })
    })
  }
  function controls() {
    const arrow = (sign) =>
      btn(
        'turn',
        '',
        sign < 0 ? 'chevron-left' : 'chevron-right',
        'tool',
        String(sign),
        `aria-label="${sign < 0 ? '上一页' : '下一页'}" ${!list[num + sign] ? 'disabled' : ''}`,
      )
    if (storyId) {
      bar.innerHTML = `<div class="book-nav">${tool('desk', '合上绘本', 'x') + btn('storyChapters', '目录', '', '', storyId) + arrow(-1)}<b>${num + 1} / ${list.length}</b>${arrow(1)}</div>
        <div class="book-actions">${btn('storyShelf', '书架', 'book-open') + btn('storyZoom', '大图读', 'scaling', '', storyId) + btn('editStory', '编辑', 'pencil', '', storyId) + btn('sendStory', '分享', 'download', '', storyId)}</div>`
      return
    }
    const tools = drawing
      ? btn('inkUndo', '撤销', 'undo-2') +
        btn('inkRedo', '重做', 'redo-2') +
        btn('clearInk', '清空') +
        btn('draw', '完成', 'check')
      : selected
        ? (selected.builtin ? '' : btn('memory', '详情', '', '', selected.id)) +
          btn('adjust', '缩小', '', '', 'scaleDown') +
          btn('adjust', '放大', '', '', 'scaleUp') +
          btn('adjust', '旋转', 'refresh-cw', '', 'rotate') +
          btn('detach', '取下') +
          btn('finish', '完成', 'check')
        : ''
    bar.innerHTML = `<div class="book-nav">${tool('desk', '合上绘本', 'x') + btn('toc', '目录') + arrow(-1)}<b>${num + 1} / ${list.length}</b>${arrow(1)}</div>
      <div class="book-actions">${btn('tray', '贴纸', 'shapes') + btn('write', '文字', 'type') + btn('draw', '画笔', 'pen-tool') + btn('album', '相册', 'image') + btn('export', '导出', 'download')}</div>
      ${tools ? `<div class="edit-tools">${tools}</div>` : ''}`
  }
  function sync(id) {
    if (bar.hidden) return
    const story = db.storybooks.find((b) => b.id === storyId)
    if (!story) storyId = undefined
    list = story
      ? [null, ...story.pages].map((_, i) => ({
          storyBook: story,
          art: story.frames[Math.max(0, i - 1)],
        }))
      : pages()
    if (id && !story) {
      const target = list.findIndex((p) => !p.cover && p.items?.some((t) => t.id === id))
      if (target >= 0) num = target
    }
    num = Math.min(list.length - 1, num)
    const seq = ++revision
    const needed = story
      ? new Set(
          list
            .slice(Math.max(0, num - 1), num + 2)
            .map((p) => p.art)
            .filter(Boolean),
        )
      : new Set(
          [
            memories().find((s) => s.placed && source(s)),
            ...list
              .slice(Math.max(0, num - 1), num + 2)
              .flatMap((p) => (p.cover ? [p.items.find(source)] : p.items || [])),
          ]
            .filter(Boolean)
            .map(source)
            .filter(Boolean),
        )
    for (const key of cache.keys()) if (!needed.has(key)) cache.delete(key)
    const loads = [...needed]
      .filter((src) => !cache.has(src))
      .map(async (src) => {
        try {
          const img = await image(src)
          if (revision === seq) cache.set(src, img)
        } catch {}
      })
    controls()
    paint()
    if (loads.length)
      Promise.all(loads).then(() => {
        if (revision === seq) paint()
      })
  }
  function flip(dir, from = 0, commit = true) {
    if (turning || gesture || !current || !list[num + dir]) return
    clearLayer()
    selected = null
    drawing = false
    redo = []
    const target = num + dir,
      seq = revision
    const done = () => {
      turning = false
      if (bar.hidden || seq !== revision) {
        paint()
        return
      }
      if (commit) num = target
      sync()
    }
    if (!studio) {
      done()
      return
    }
    turning = true
    studio.book.prepare(current, render(list[target], target), dir > 0)
    studio.flip(dir > 0 ? from : 1 - from, dir > 0 ? +commit : 1 - commit, done)
  }
  function pageNum() {
    const p = list[num]
    if (p.n != null) return p.n
    return list.at(-1).n
  }
  function location(item) {
    const p = list[num],
      n = pageNum()
    const province = item.builtin
      ? p.province || ''
      : (item.province ?? p.province ?? db.settings.lastProvince ?? '')
    const newPage = !item.builtin && (p.province !== province || p.items?.some((s) => !s.builtin))
    const page = newPage ? list.at(-1).n : n
    const count = db.stickers.filter(
      (s) => s.placed && s.page === page && s.province === province,
    ).length
    return {
      placed: true,
      page,
      province,
      x: !item.builtin ? 0.5 : count % 2 ? 0.68 : 0.39,
      y: !item.builtin ? (item.text ? 0.39 : 0.535) : 0.34 + (count % 3) * 0.19,
      scale: item.builtin === 'emoji' ? 1.85 : item.text ? 1.15 : item.builtin ? 0.49 : 1.35,
      rot: item.text ? 0 : count % 2 ? 5 : -5,
    }
  }
  const hit = (e) => {
    if (studio) return studio.pick(e)
    const r = canvas.getBoundingClientRect()
    return { side: 'right', x: (e.clientX - r.x) / r.width, y: (e.clientY - r.y) / r.height }
  }
  const pinch = () => {
    const [a, b] = pointers.values()
    return { d: Math.max(2, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x) }
  }
  const pagePoint = (g, pt) =>
    g.rect
      ? { x: (pt.x - g.rect.x) / g.rect.width, y: (pt.y - g.rect.y) / g.rect.height, side: 'right' }
      : hit({ clientX: pt.x, clientY: pt.y })
  canvas.addEventListener('pointerdown', (e) => {
    if (bar.hidden || turning || !current || e.button !== 0 || panel.open) return
    if (studio && $('#stage').dataset.travelling === 'true') return
    const pt = { x: e.clientX, y: e.clientY }
    if (gesture) {
      if (!gesture.item || pointers.size !== 1) return
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, pt)
      gesture.pinch = { ...pinch(), rot: gesture.item.rot || 0, scale: gesture.item.scale || 1 }
      gesture.changed = true
      return
    }
    const uv = hit(e)
    if (!uv || !e.isPrimary) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, pt)
    const p = list[num],
      right = uv.side === 'right'
    gesture = { ...pt, start: uv }
    if (drawing && right) {
      const n = p.key
      gesture.path = [uv]
      ;(db.strokes[n] ??= []).push(gesture.path)
      redo = []
    } else if (right && !p.cover && p.items) {
      const s = [...p.items].reverse().find((t) => containsSticker(t, uv))
      if (s) {
        gesture.already = s === selected
        gesture.item = s
        gesture.prev = { x: s.x, y: s.y }
        selected = s
        if (!gesture.already) controls()
        lift(gesture)
        if (!gesture.move) paint()
      }
    }
  })
  function movePointer(e) {
    if (bar.hidden || !gesture || !pointers.has(e.pointerId)) return
    const g = gesture,
      dx = e.clientX - g.x
    const pt = { x: e.clientX, y: e.clientY }
    pointers.set(e.pointerId, pt)
    if (g.pinch && pointers.size === 2) {
      const pair = pinch()
      g.item.scale = clamp((g.pinch.scale * pair.d) / g.pinch.d, 0.3, 1.85)
      g.item.rot = g.pinch.rot + ((pair.a - g.pinch.a) * 180) / Math.PI
      paint()
    } else if (g.path) {
      const uv = hit(e)
      if (uv?.side === 'right') {
        g.path.push(uv)
        paint()
      }
    } else if (g.item) {
      if (!g.changed && Math.hypot(dx, e.clientY - g.y) < 3) return
      const uv = pagePoint(g, pt)
      if (uv?.side === 'right') {
        g.item.x = clamp(g.prev.x + uv.x - g.start.x, 0.08, 0.92)
        g.item.y = clamp(g.prev.y + uv.y - g.start.y, 0.08, 0.9)
        g.changed = true
        paint()
      }
    } else if (studio && Math.abs(dx) > 9) {
      const dir = g.dir || Math.sign(-dx)
      if (!list[num + dir]) return
      if (!g.dir) {
        g.dir = dir
        studio.book.prepare(current, render(list[num + dir], num + dir), dir > 0)
      }
      g.amount = clamp((-dir * dx) / Math.min(414, innerWidth * 0.72), 0.001, 0.999)
      studio.book.turn(dir > 0 ? g.amount : 1 - g.amount)
      studio.invalidate()
    }
  }
  canvas.addEventListener('pointermove', movePointer)
  const up = (e) => {
    const g = gesture
    if (!g || !pointers.has(e.pointerId)) return
    if (e.type === 'pointerup' && g.item) movePointer(e)
    pointers.delete(e.pointerId)
    if (pointers.size) {
      // Re-anchor to the finger still on the paper so translation can resume.
      const remaining = pointers.values().next().value
      g.start = pagePoint(g, remaining) || g.start
      g.prev = { x: g.item.x, y: g.item.y }
      g.pinch = null
      return
    }
    gesture = null
    if (g.move) {
      g.move()
      paint()
    }
    if (g.path || g.changed) {
      try {
        save({ layoutOnly: true })
        if (g.path) sync()
        else paint()
      } catch (err) {
        toast(err.message)
      }
      return
    }
    if (g.dir) {
      flip(g.dir, g.amount, e.type === 'pointerup' && g.amount > 0.19)
      return
    }
    if (e.type !== 'pointerup') return
    if (g.item) {
      if (g.already && !g.item.builtin) run('memory', g.item.id)
      return
    }
    if (selected) {
      selected = null
      controls()
      paint()
      return
    }
    const dx = e.clientX - g.x
    if (Math.abs(dx) > 40) {
      flip(Math.sign(-dx))
      return
    }
    const uv = g.start,
      p = list[num]
    if (uv.side === 'left' || uv.x < 0.1) {
      flip(-1)
      return
    }
    if (p.storyBook) return flip(1)
    if (p.toc && uv.x < 0.91) {
      const group = p.groups[Math.floor((uv.y * h - 183) / 86)]
      if (group) run('chapter', group[0])
      else if (!p.groups.length) run('tray')
      return
    }
    if (uv.x > 0.8 || p.cover) flip(1)
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(type, up)
  function interrupt() {
    for (const pointerId of [...pointers.keys()]) up({ pointerId, type: 'pointercancel' })
    clearLayer()
  }
  addEventListener('resize', interrupt)
  addEventListener('blur', interrupt)
  document.addEventListener('sheet-open', interrupt)
  Object.assign(actions, {
    storyZoom(id) {
      run('storyRead', id, num)
    },
    spreadPreview(id) {
      const book = pages()
      const idx = id ? book.findIndex((p) => !p.cover && p.items?.some((s) => s.id === id)) : num
      const p = book[idx]
      if (!p || p.toc || p.blank || p.cover || !p.items?.length)
        return toast('请先翻到贴有回忆的书页')
      if (p.items.some((s) => s.privateOnly)) return toast('这页含有私密回忆，不能整页导出')
      return view(async () => {
        show('书页预览', '<p id="preparing">正在装订这一页…</p>')
        const waiting = $('#preparing')
        const fresh = p.items.map(source).filter((src) => src && !cache.has(src))
        const loaded = await Promise.all(fresh.map(async (src) => [src, await image(src)]))
        if (!waiting.isConnected) return
        for (const [key, im] of loaded) cache.set(key, im)
        const [left, right] = render(p, idx, null)
        const spread = document.createElement('canvas')
        spread.width = 2 * w
        spread.height = h
        const c = spread.getContext('2d')
        c.drawImage(left, 0, 0)
        c.drawImage(right, w, 0)
        const data = spread.toDataURL('image/jpeg', 0.97)
        for (const [key] of loaded) cache.delete(key)
        show(
          '书页预览',
          `<img src="${data}" alt="绘本展开页" class="preview"><p>保留这页的照片、寄语和手写内容，保存前请核对个人信息。</p><div class="buttons">${btn('saveSpread', '保存双页图片', 'download', 'primary')}</div>`,
          'wide',
        )
        actions.saveSpread = () =>
          download(data, '素旅记-' + (p.province || '随笔') + '-第' + (idx + 1) + '页.jpg')
      })
    },
    turn(id) {
      flip(Number(id))
    },
    toc: () =>
      view(() => {
        const groups = chapters()
        show(
          '绘本目录',
          row('jump', '扉页', 'book-open', '从头翻阅', '0') +
            groups
              .map(
                ([name, items], i) =>
                  `<div class="line">${row('chapter', name, 'map-pin', items.length + ' 张 · ' + cleanDate(items[0]), name)}${i ? tool('sort', '上移章节', 'bring-to-front', name) : ''}</div>`,
              )
              .join('') +
            list
              .map((p, i) =>
                p.n != null && !p.province
                  ? row(
                      'jump',
                      p.blank ? '新的一页' : '旅途随笔',
                      'pencil',
                      '第 ' + (i + 1) + ' 页',
                      i,
                    )
                  : '',
              )
              .join('') +
            row('makeStory', 'AI 生成绘本', 'sparkles', '选照片，自动写故事、绘制插画') +
            (db.storybooks.length
              ? row('storyShelf', '我的绘本书架', 'book-open', db.storybooks.length + ' 本')
              : '') +
            row('bookDraft', '生成一版绘本', 'book-open', '预览待整理照片，按页采用或修改') +
            (db.settings.lastLayout?.length
              ? row('undoLayout', '撤销上一次排版', 'undo-2', '照片保留在相册')
              : '') +
            row('import', '批量导入照片', 'image', '按地点自动分章') +
            row('footprints', '打开足迹地图', 'map') +
            row('export', '导出与打印', 'printer'),
        )
      }),
    sort(name) {
      const a = chapters().map(([k]) => k),
        i = a.indexOf(name)
      a.splice(i, 1)
      a.splice(i - 1, 0, name)
      db.settings.chapterOrder = a
      save()
      sync()
      run('tocReplace')
    },
    tocReplace() {
      close()
      run('toc')
    },
    jump(i) {
      num = Number(i)
      selected = null
      drawing = false
      close()
      sync()
    },
    chapter(name) {
      if (bar.hidden) run('book')
      const to = list.findIndex(
        (p) => p.cover && (p.province === name || p.province.startsWith(name)),
      )
      if (to >= 0) run('jump', to)
    },
    tray: () =>
      view(() => {
        const items = memories().filter((s) => !s.placed)
        show(
          '贴纸盒',
          `<div class="buttons">${btn('import', '从相册导入', 'image') + btn('write', '文字贴纸', 'type')}</div>` +
            (items.length
              ? `<div class="gallery">${items.map((s) => btn('stick', source(s) ? `<img src="${esc(source(s))}" alt="${esc(s.title)}">` : esc(s.text), '', 'photo', s.id)).join('')}</div>`
              : '<p>还没有待整理的贴纸。</p>') +
            `<h3>心情</h3><div class="chips">${['😊', '🌸', '🌈', '☀️', '🌙', '🍁', '🍵', '🥾', '📷', '🧳'].map((v) => btn('emoji', v, '', '', v)).join('')}</div><h3>图案贴纸</h3><div class="chips">${symbols.map((s) => btn('pattern', `<img width="42" src="assets/stk_${s}.png" alt="${s}">`, '', '', s)).join('')}</div>`,
        )
      }),
    emoji(text) {
      const s = { id: uid(), text, builtin: 'emoji', takenAt: Date.now(), date: today() }
      db.stickers.push(s)
      run('stick', s.id)
    },
    pattern(k) {
      const s = {
        id: uid(),
        frame: 'assets/stk_' + k + '.png',
        builtin: k,
        takenAt: Date.now(),
        date: today(),
      }
      db.stickers.push(s)
      run('stick', s.id)
    },
    write: () => run('noteFrom', ''),
    noteAt: (name) => run('noteFrom', '', region(name)),
    noteFrom: (text, at) =>
      view(() =>
        show(
          '写一段回忆',
          form(
            'saveNote',
            field(
              'text',
              '这一刻想记住什么？',
              String(text || '').slice(0, 80),
              'area',
              'required maxlength="80"',
            ) +
              placeFields(at?.city || at?.province ? at : defaults()) +
              `<label><input name="privateOnly" type="checkbox" ${db.settings.privateNew ? 'checked' : ''}>仅自己可见，不上传或分享</label>`,
            '贴进绘本',
          ),
          'compact',
        ),
      ),
    saveNote(i, el, { text, province, city, place, date, privateOnly }) {
      if (!text.trim()) return toast('写点内容再贴入。')
      const s = {
        id: uid(),
        text: text.trim(),
        date,
        province,
        city: city.trim(),
        place: place.trim(),
        takenAt: date === today() ? Date.now() : +new Date(date + 'T12:00:00'),
        privateOnly: !!privateOnly,
      }
      db.stickers.push(s)
      run('stick', s.id)
    },
    stick(id) {
      const s = db.stickers.find((s) => s.id === id)
      if (bar.hidden) run('book')
      close()
      if (!s.placed) Object.assign(s, location(s))
      selected = s
      drawing = false
      save()
      sync(id)
      toast(
        (s.province ? '「' + s.province + '」' : '旅途随笔') + ' · 拖动调整位置，双指缩放和旋转',
      )
    },
    adjust(op) {
      if (!selected) return
      if (op === 'rotate') selected.rot = ((selected.rot || 0) + 15) % 360
      else
        selected.scale = clamp((selected.scale || 1) + (op === 'scaleUp' ? 0.1 : -0.1), 0.3, 1.85)
      save({ layoutOnly: true })
      paint()
    },
    finish() {
      interrupt()
      selected = null
      controls()
      paint()
    },
    detach() {
      interrupt()
      if (!selected) return
      if (selected.builtin) db.stickers.splice(db.stickers.indexOf(selected), 1)
      else selected.placed = false
      selected = null
      save()
      sync()
    },
    draw() {
      if (!drawing && list[num].n == null) num = list.length - 1
      drawing = !drawing
      selected = null
      redo = []
      controls()
      paint()
    },
    inkUndo() {
      const path = db.strokes[list[num].key]?.pop()
      if (path) {
        redo.push(path)
        save()
        sync()
      }
    },
    inkRedo() {
      if (redo.length) {
        ;(db.strokes[list[num].key] ??= []).push(redo.pop())
        save()
        sync()
      }
    },
    clearInk() {
      confirmAction('清空笔迹', '只清除当前页的手写笔迹。', '清空', () => {
        db.strokes[list[num].key] = []
        redo = []
        save()
        close()
        sync()
      })
    },
  })
  document.addEventListener('sheet-close', () => {
    if (!bar.hidden) {
      selected = null
      sync()
    }
  })
  return {
    enter(id) {
      storyId = db.storybooks.find((b) => b.id === id)?.id
      interrupt()
      selected = null
      drawing = false
      gesture = null
      turning = false
      studio?.book.turn(0)
      bar.hidden = false
      num = 0
      canvas.hidden = false
      sync(id)
    },
    leave() {
      interrupt()
      storyId = undefined
      bar.hidden = true
      revision++
      cache.clear()
      pointers.clear()
      current = null
      selected = null
      gesture = null
      drawing = false
      turning = false
      studio?.book.turn(0)
      if (!studio) canvas.hidden = true
    },
  }
}
