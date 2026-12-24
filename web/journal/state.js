import { send } from './online.js'

// Retain the photo database and v2 metadata keys used by existing libraries.
const key = 'guikesong_web_v2'
const mediaKeys = ['photo', 'video', 'frame', 'frames']
export const today = (now = new Date()) =>
  new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const uid = () => 's' + Date.now() + '_' + crypto.getRandomValues(new Uint32Array(1))[0]
export const provinces =
  '北京 天津 河北 山西 内蒙古 辽宁 吉林 黑龙江 上海 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 广西 海南 重庆 四川 贵州 云南 西藏 陕西 甘肃 青海 宁夏 新疆 台湾 香港 澳门'.split(
    ' ',
  )
export const source = (s) => s.frame || s.photo || ''
export const cleanDate = (s) =>
  String(
    s.date ||
      (s.takenAt && Number.isFinite(+new Date(s.takenAt)) && today(new Date(s.takenAt))) ||
      '',
  ).replaceAll('.', '-')
export const timestamp = (s) => Number(s.takenAt) || Date.parse(cleanDate(s)) || 0
export const place = (s) =>
  [s.province, s.city, s.place]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' · ')
export const db = {
  stickers: [],
  storybooks: [],
  trash: [],
  guides: [],
  itineraries: [],
  settings: {},
  strokes: {},
  decors: {},
  personTags: [],
}
export let writable = false
export const photos = () =>
  db.stickers
    .filter((s) => !s.builtin && !s.text && source(s))
    .sort((a, b) => timestamp(b) - timestamp(a))
export const memories = () =>
  db.stickers.filter((s) => !s.builtin).sort((a, b) => timestamp(b) - timestamp(a))
// As in the original journal, a gap of more than 72 hours starts a new trip.
export function journeys() {
  const groups = [],
    gap = 72 * 3600000
  for (const s of memories()) {
    const last = groups.at(-1)
    if (!last || timestamp(last.at(-1)) - timestamp(s) > gap) groups.push([s])
    else last.push(s)
  }
  return groups.map((items, i) => {
    const cities = [...new Set(items.map((s) => s.city || s.province).filter(Boolean))]
    const date = [...new Set([cleanDate(items.at(-1)), cleanDate(items[0])].filter(Boolean))].join(
      ' — ',
    )
    const ago = Date.now() - timestamp(items[0])
    return { items, date, cities, ongoing: i === 0 && ago >= 0 && ago < gap }
  })
}
export const anniversaries = () =>
  memories().filter((s) => cleanDate(s).slice(5) === today().slice(5) && cleanDate(s) < today())
export const chapters = () => {
  const groups = new Map(),
    order = db.settings.chapterOrder || []
  for (const s of memories()) {
    if (!s.placed || !s.province) continue
    if (!groups.has(s.province)) groups.set(s.province, [])
    groups.get(s.province).push(s)
  }
  const rank = (p) => (order.includes(p) ? order.indexOf(p) : Infinity)
  return [...groups].sort(([a], [b]) => rank(a) - rank(b))
}
function light(s) {
  if (s.builtin && s.frame?.startsWith('assets/stk_')) return { ...s }
  return Object.fromEntries(Object.entries(s).filter(([k]) => !mediaKeys.includes(k)))
}
export async function load() {
  const stored = JSON.parse(localStorage.getItem(key) || 'null')
  if (stored) {
    const lists = ['stickers', 'storybooks', 'trash', 'guides', 'itineraries', 'personTags']
    if (
      !Array.isArray(stored.stickers) ||
      lists.some((k) => k in stored && !Array.isArray(stored[k])) ||
      !stored.settings ||
      typeof stored.settings !== 'object' ||
      !stored.stickers.every((s) => s && s.id)
    )
      throw Error('原有资料无法读取，已暂停写入。')
    Object.assign(db, stored)
    db.decors ??= {}
    db.strokes ??= {}
  }
  await MediaDB.open()
  const media = await MediaDB.getAll()
  for (const s of [...db.stickers, ...db.trash]) {
    if (media[s.id]) Object.assign(s, media[s.id])
    if (s.builtin && !s.text && !s.frame && /^[a-z]+$/.test(s.builtin))
      s.frame = 'assets/stk_' + s.builtin + '.png'
  }
  for (const book of db.storybooks) book.frames = media[book.id]?.frames || []
  // Keep media from early versions which still wrote image data inline.
  const inline = [...db.stickers, ...db.trash].filter((s) => !media[s.id] && (source(s) || s.video))
  if (inline.length) await MediaDB.putMany(inline)
  writable = true
}
function metadata() {
  return {
    ...db,
    stickers: db.stickers.map(light),
    trash: db.trash.map(light),
    storybooks: db.storybooks.map(light),
  }
}
export function save({ layoutOnly = false } = {}) {
  if (!writable) throw Error('请先允许本机存储，刷新后重试。')
  try {
    localStorage.setItem(key, JSON.stringify(metadata()))
  } catch {
    throw Error('保存失败，请导出备份，检查浏览器存储空间。')
  }
  document.dispatchEvent(new CustomEvent('journal-change', { detail: { layoutOnly } }))
}
export async function put(s) {
  if (!writable) throw Error('本机暂时无法保存。')
  const idx = db.stickers.findIndex((t) => t.id === s.id)
  const old = db.stickers[idx]
  if (source(s) || s.video) await MediaDB.put(s)
  if (idx < 0) db.stickers.push(s)
  else db.stickers[idx] = s
  try {
    save()
  } catch (err) {
    if (idx < 0) {
      db.stickers.pop()
      await MediaDB.del(s.id)
    } else {
      db.stickers[idx] = old
      await MediaDB.put(old)
    }
    throw err
  }
}
export function backup() {
  const media = Object.fromEntries(
    [...db.stickers, ...db.trash, ...db.storybooks].map((s) => [
      s.id,
      Object.fromEntries(['id', ...mediaKeys].filter((k) => s[k]).map((k) => [k, s[k]])),
    ]),
  )
  return {
    ...metadata(),
    app: 'guikesong-web',
    version: 2,
    exportedAt: new Date().toISOString(),
    media,
  }
}
export async function merge(data, cloud = false, replaceAI = false) {
  if (
    (!cloud && (data.app !== 'guikesong-web' || data.version !== 2)) ||
    !Array.isArray(data.stickers)
  )
    throw Error('请选择素旅记 v2 备份。')
  if (!writable) throw Error('本机暂时无法保存。')
  const keys = new Set([...db.stickers, ...db.trash, ...db.storybooks].map((s) => s.id))
  const seen = new Set(),
    incoming = []
  const extra = data.ai || data
  const next = { ...db }
  for (const name of ['stickers', 'trash', 'itineraries', 'guides']) {
    const photos = name === 'stickers' || name === 'trash'
    const replace = replaceAI && !photos && Array.isArray(extra[name])
    const list = (photos ? data : extra)[name] || []
    if (!Array.isArray(list)) throw Error('记录格式有误')
    const records = []
    for (const s of list) {
      if (!s?.id || typeof s.id !== 'string' || !/^[-\w.]+$/.test(s.id) || seen.has(s.id))
        throw Error('记录标识重复或无效')
      seen.add(s.id)
      if (photos ? keys.has(s.id) : !replace && db[name].some((t) => t.id === s.id)) continue
      if (!photos) {
        records.push(s)
        continue
      }
      if (s.persons && !Array.isArray(s.persons)) throw Error('同行人记录格式有误')
      const m = data.media?.[s.id] || {}
      if (m.id && m.id !== s.id) throw Error('照片与记录不匹配')
      const item = { ...s }
      if (s.builtin && /^assets\/stk_[a-z]+\.png$/.test(m.frame || s.frame)) {
        item.frame = m.frame || s.frame
        incoming.push(item)
        records.push(item)
        continue
      }
      for (const k of mediaKeys) {
        if (m[k]) item[k] = m[k]
        if (
          item[k] &&
          ![].concat(item[k]).every((v) => typeof v === 'string' && /^data:(image|video)\//.test(v))
        )
          throw Error('媒体格式有误')
      }
      incoming.push(item)
      records.push(item)
    }
    next[name] = replace ? records : db[name].concat(records)
  }
  // Old v2 exports sometimes contain orphan media. Never import those blobs.
  if (!cloud) {
    if (data.storybooks != null && !Array.isArray(data.storybooks)) throw Error('绘本格式有误')
    next.storybooks = db.storybooks.slice()
    for (const book of data.storybooks || []) {
      if (typeof book?.id !== 'string' || !/^story_[\w.-]+$/.test(book.id) || seen.has(book.id))
        throw Error('绘本标识无效')
      seen.add(book.id)
      if (keys.has(book.id)) continue
      const frames = data.media?.[book.id]?.frames
      if (
        !Array.isArray(book.pages) ||
        !book.pages.length ||
        book.pages.length > 24 ||
        !Array.isArray(frames) ||
        frames.length !== book.pages.length ||
        !frames.every(
          (src) => typeof src === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(src),
        ) ||
        typeof book.title !== 'string' ||
        typeof book.preface !== 'string' ||
        !book.pages.every((p) => typeof p?.heading === 'string' && typeof p.story === 'string')
      )
        throw Error('绘本书页与插画不匹配')
      const restored = { ...book, frames }
      incoming.push({ id: book.id, frames })
      next.storybooks.push(restored)
    }
    for (const k of ['decors', 'strokes', 'settings']) {
      if (data[k] && (typeof data[k] !== 'object' || Array.isArray(data[k])))
        throw Error('备份格式有误')
      if (k !== 'settings' && Object.values(data[k] || {}).some((a) => !Array.isArray(a)))
        throw Error('书页内容格式有误')
      next[k] = { ...data[k], ...db[k] }
    }
    if (data.personTags && !Array.isArray(data.personTags)) throw Error('人物标签格式有误')
    next.personTags = [...new Set([...db.personTags, ...(data.personTags || [])])]
  }
  await MediaDB.putMany(incoming)
  const prev = { ...db }
  Object.assign(db, next)
  try {
    save()
  } catch (e) {
    Object.assign(db, prev)
    throw e
  }
  return incoming.length
}
export async function request(url, data, signal) {
  const ctrl = new AbortController()
  const cancel = () => ctrl.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  if (signal?.aborted) cancel()
  const timer = setTimeout(
    cancel,
    url.endsWith('/storybook')
      ? 305000
      : url === '/api/images'
        ? 215000
        : url.endsWith('/travel-chat')
          ? 95000
          : url.includes('/ai/')
            ? 65000
            : 18000,
  )
  try {
    const res = await send(url, {
      method: data ? 'POST' : 'GET',
      headers: data ? { 'Content-Type': 'application/json', 'X-Guikesong-Sync': '1' } : undefined,
      body: data ? JSON.stringify(data) : undefined,
      signal: ctrl.signal,
    })
    const r = await res.json().catch(() => null)
    if (!res.ok || !r || r.ok === false) {
      const msg = r?.error?.message || r?.error
      const e = Error(
        res.status === 502 || res.status === 503
          ? '服务暂时不可用，请稍后重试。'
          : typeof msg === 'string'
            ? msg
            : '请求失败，请重试。',
      )
      e.status = res.status
      throw e
    }
    return r
  } catch (e) {
    if (e.name === 'AbortError') throw Error('连接超时，请稍后重试。')
    throw e
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
export const sync = (url, data) => request('/api/sync/' + url, data)

// Storybooks own their illustrations independently of source photos and the
// hand-assembled journal. Only the metadata goes into localStorage.
export async function storeStory(book) {
  if (!writable) throw Error('请先允许本机存储。')
  const prev = db.storybooks
  const old = prev.find((b) => b.id === book.id)
  if (old && old.frames !== book.frames) throw Error('请重新打开这本绘本')
  if (!old) await MediaDB.put({ id: book.id, frames: book.frames })
  db.storybooks = old ? prev.map((b) => (b === old ? book : b)) : [book, ...prev]
  try {
    save()
  } catch (e) {
    db.storybooks = prev
    if (!old) await MediaDB.del(book.id)
    throw e
  }
}
export async function removeStory(book) {
  const prev = db.storybooks
  db.storybooks = prev.filter((b) => b.id !== book.id)
  try {
    save()
    await MediaDB.del(book.id)
  } catch (e) {
    db.storybooks = prev
    save()
    throw e
  }
}

export async function addPhotos(records) {
  if (!writable) throw Error('请先允许本机存储。')
  if (records.some((s) => db.stickers.some((item) => s.id === item.id)))
    throw Error('照片已经保存过了')
  try {
    await MediaDB.putMany(records)
  } catch {
    throw Error('照片保存失败，请检查本机存储空间。')
  }
  db.stickers.push(...records)
  try {
    save()
  } catch (err) {
    db.stickers.splice(-records.length)
    await Promise.all(records.map((s) => MediaDB.del(s.id)))
    throw err
  }
}
