import { db, uid, put, save, today, source } from './state.js'
import {
  $,
  btn,
  show,
  view,
  back,
  redraw,
  cleanup,
  current,
  actions,
  run,
  close,
  panel,
  toast,
  esc,
  field,
  form,
  row,
  select,
  empty,
  image,
  crop,
} from './ui.js'
import { compose } from './arrange.js'
import { defaults, region } from './places.js'
import { fields, details } from './library.js'

let sessionPlace
let stream,
  live = false,
  facing = 'environment',
  torch = false,
  session = 0,
  mode = 'album'
const styles = {
  album: ['原片', 'none'],
  cartoon: ['卡通', 'saturate(1.8) contrast(1.25) brightness(1.06)'],
  oil: ['油画', 'saturate(1.7) contrast(1.3) brightness(.96)'],
  abstract: ['抽象', 'hue-rotate(24deg) saturate(1.4) contrast(1.2)'],
  sticker: ['贴纸', 'saturate(2.05) contrast(1.35) brightness(1.06)'],
  film: ['怀旧', 'sepia(.34) contrast(1.09) saturate(.8)'],
  clear: ['晴朗', 'saturate(1.34) brightness(1.05)'],
  mono: ['黑白', 'grayscale(1) contrast(1.2)'],
}
const find = (id) => db.stickers.find((s) => s.id === id)
const fileData = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('文件读取失败'))
    reader.readAsDataURL(file)
  })
function capture(media, check = false) {
  const canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d')
  const width = media.videoWidth || media.naturalWidth,
    height = media.videoHeight || media.naturalHeight
  if (!width || !height) throw Error('暂时没有画面')
  const k = Math.min(1, 1600 / Math.max(width, height))
  canvas.width = width * k
  canvas.height = height * k
  ctx.drawImage(media, 0, 0, canvas.width, canvas.height)
  if (check) {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let min = 255,
      max = 0
    for (let i = 0; i < data.length; i += 152) {
      const value = (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
    if (max < 6 || max - min < 2) throw Error('画面过暗或空白，请重新拍摄')
  }
  return canvas.toDataURL('image/jpeg', 0.92)
}
async function still(src) {
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('视频解码超时')), 15000)
    v.onloadeddata = () => {
      clearTimeout(timer)
      resolve()
    }
    v.onerror = () => {
      clearTimeout(timer)
      reject(Error('无法读取视频，请换一种格式'))
    }
    v.src = src
  })
  return v
}
function stop() {
  session++
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  torch = false
}
addEventListener('pagehide', stop)
document.addEventListener('visibilitychange', () => {
  if (document.hidden && stream) {
    stop()
    if ($('#capture')) fallback()
  }
})
function fallback() {
  show(
    '记录旅途',
    empty(
      'camera',
      '暂时无法打开相机',
      '检查浏览器相机权限，或从本机导入照片和视频。',
      btn('cameraImport', '从相册导入', 'image', 'primary'),
    ) +
      `<div class="buttons">${btn('retryCamera', '重新打开相机', 'refresh-cw') + btn('cameraNote', '写一段', 'type')}</div>`,
  )
}
async function openCamera() {
  const here = sessionPlace || defaults()
  show(
    '记录旅途',
    `<div class="viewfinder"><video id="capture" playsinline muted autoplay></video><span class="focus"></span></div>
    <div class="buttons">${btn('mode', '照片', '', live ? '' : 'on', 'photo') + btn('mode', 'Live · 3 秒', '', live ? 'on' : '', 'live') + btn('torch', '闪光灯', 'zap')}</div>
    <div class="snap">${btn('import', '导入', 'image') + btn('snap', '', 'camera', 'shutter', '', 'aria-label="快门" disabled') + btn('reverse', '翻转', 'refresh-cw')}</div>
    <p id="cam-state">正在准备相机…</p>${row('cameraPlace', '记录地点', 'map-pin', [here.province, here.city, here.place].filter(Boolean).join(' · ') || '自动定位或手动选择')}`,
  )
  const id = ++session
  cleanup(stop)
  try {
    const device = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, width: { ideal: 1600 } },
      audio: false,
    })
    if (id !== session) {
      device.getTracks().forEach((t) => t.stop())
      return
    }
    stream = device
    const v = $('#capture')
    v.srcObject = stream
    await v.play()
    if (id !== session) return
    if (v.readyState < 2)
      await new Promise((resolve) => v.addEventListener('loadeddata', resolve, { once: true }))
    if (v.requestVideoFrameCallback)
      await Promise.race([
        new Promise((resolve) => v.requestVideoFrameCallback(resolve)),
        new Promise((resolve) => setTimeout(resolve, 450)),
      ])
    if (id !== session) return
    $('.shutter').disabled = false
    $('#cam-state').textContent = live ? '按下快门录制三秒，允许麦克风后可录入环境声。' : '按下快门拍照'
    $('[data-do=torch]').hidden = !stream.getVideoTracks()[0].getCapabilities?.().torch
  } catch (e) {
    if (id === session) fallback()
  }
}
async function record(id) {
  if (!window.MediaRecorder) throw Error('此设备不支持 Live，请切换照片')
  let audio, recorder
  try {
    try {
      audio = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {}
    if (id !== session) return
    recorder = new MediaRecorder(
      new MediaStream([...stream.getVideoTracks(), ...(audio?.getAudioTracks() || [])]),
    )
    $('#cam-state').textContent = audio ? '正在记录 3 秒 Live…' : '正在录制无声 Live…'
    const blob = await new Promise((resolve, reject) => {
      const chunks = []
      recorder.ondataavailable = (e) => chunks.push(e.data)
      recorder.onerror = () => reject(Error('录制失败'))
      recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType.split(';')[0] }))
      recorder.start()
      setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop()
      }, 3000)
    })
    if (blob.size === 0) throw Error('没有录到画面')
    return await fileData(blob)
  } finally {
    audio?.getTracks().forEach((t) => t.stop())
  }
}
function draft(photo, video, at = defaults()) {
  const st = db.settings
  const s = {
    id: uid(),
    photo,
    video,
    frame: photo,
    title: '',
    date: today(),
    takenAt: Date.now(),
    ...at,
    placed: false,
    privateOnly: !!st.privateNew,
    favorite: false,
    style: 'album',
    x: 0.5,
    y: 0.5,
    page: 0,
    scale: 1,
    rot: 0,
  }
  return s
}
async function editStyle(s, fresh = false, replace = false, fromCamera = false) {
  let mask,
    cutout = !!s.cutout,
    style = styles[s.style] ? s.style : 'album',
    sourceCanvas
  let border = s.cutoutBorder ?? 6,
    feather = s.cutoutFeather ?? 2,
    brush = '补回',
    frame = s.frame,
    metadata = { ...s },
    embed = true
  async function editor() {
    show(
      fresh ? '选择画面' : '调整贴纸',
      `${fresh ? '<div class="steps"><b>01　画面</b><span>02　地点与寄语</span><span>03　绘本</span></div>' : ''}<img id="result" class="preview" alt="贴纸预览" src="${esc(source(s))}">
      <div class="chips ribbon">${Object.entries(styles)
        .map(([id, [label]]) => btn('effect', label, '', style === id ? 'on' : '', id))
        .join('')}</div>
      <div class="buttons">${btn('cut', '相框', 'image', cutout ? '' : 'on', 'frame') + btn('cut', '抠图', 'shapes', cutout ? 'on' : '', 'cut')}</div>
      <div id="fine" ${cutout ? '' : 'hidden'}><div class="fields">
      ${field('border', '白边', border, 'range', 'min="0" max="16"') + field('feather', '羽化', feather, 'range', 'min="0" max="8"')}</div>
      <div class="buttons">${btn('fix', '手动修边', 'pen-tool')}</div></div>
      <div class="buttons">${btn('useFrame', fresh ? '下一步 · 记地点' : '保存贴纸', 'check', 'primary')}</div>`,
    )
    let seq = 0
    async function update() {
      const token = ++seq,
        preview = $('#result'),
        accept = $('[data-do=useFrame]')
      accept.disabled = true
      try {
        const c = await CutoutSticker.toCanvas(s.photo || s.frame, styles[style][1])
        if (!c) throw Error('无法读取照片')
        sourceCanvas = c
        if (cutout && !mask) mask = await CutoutSticker.analyze(c, 0)
        if (token !== seq || !preview.isConnected) return
        frame = cutout
          ? CutoutSticker.dieCut(c, mask, { border, feather })
          : style === 'album' && s.photo
            ? s.photo
            : c.toDataURL('image/jpeg', 0.91)
        if (!frame) {
          cutout = false
          frame = c.toDataURL()
          toast('未识别到主体，已保留完整照片')
        }
        preview.src = frame
      } catch (e) {
        frame = s.photo
        cutout = false
        toast('处理失败，保留原图')
      } finally {
        if (token === seq) accept.disabled = false
      }
    }
    actions.effect = (id) => {
      style = id
      return editor()
    }
    actions.cut = (id) => {
      cutout = id === 'cut'
      return editor()
    }
    actions.fix = () => {
      if (!mask || !sourceCanvas) return
      view(() => {
        show(
          '修整轮廓',
          `<canvas width="480" height="480" id="mask"></canvas><div class="buttons">${btn('brush', '补回', '', 'on', '补回') + btn('brush', '擦除', '', '', '擦除') + btn('back', '完成', 'check', 'primary')}</div>`,
        )
        const cv = $('#mask'),
          ctx = cv.getContext('2d'),
          mc = mask.getContext('2d')
        brush = '补回'
        function draw() {
          ctx.globalAlpha = 1
          ctx.drawImage(sourceCanvas, 0, 0)
          ctx.globalCompositeOperation = 'destination-in'
          ctx.drawImage(mask, 0, 0)
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = 0.26
          ctx.drawImage(sourceCanvas, 0, 0)
        }
        draw()
        actions.brush = (b) => {
          brush = b
          document
            .querySelectorAll('[data-do=brush]')
            .forEach((o) => o.classList.toggle('on', o.dataset.id === b))
        }
        function dab(e) {
          const r = cv.getBoundingClientRect()
          mc.globalCompositeOperation = brush === '补回' ? 'source-over' : 'destination-out'
          mc.fillStyle = 'white'
          mc.beginPath()
          mc.arc(
            ((e.clientX - r.x) * 480) / r.width,
            ((e.clientY - r.y) * 480) / r.height,
            17,
            0,
            Math.PI * 2,
          )
          mc.fill()
          draw()
        }
        cv.onpointerdown = (e) => {
          cv.setPointerCapture(e.pointerId)
          dab(e)
        }
        cv.onpointermove = (e) => {
          if (cv.hasPointerCapture(e.pointerId)) dab(e)
        }
      })
    }
    $('#fine').oninput = () => {
      border = +$('#fine [name=border]').value
      feather = +$('#fine [name=feather]').value
      update()
    }
    actions.useFrame = async () => {
      const item = { ...metadata, frame, style, cutout, cutoutBorder: border, cutoutFeather: feather }
      if (!fresh) {
        await put(item)
        if (current() === editor) back()
        return
      }
      view(() => {
        show(
          '留住这一刻',
          form(
            'savePhoto',
            `<div class="steps"><span>01　画面</span><b>02　地点与寄语</b><span>03　绘本</span></div><img class="preview proof" src="${esc(frame)}" alt="待保存贴纸">${fields(item)}<label><input name="placeNow" type="checkbox" ${embed ? 'checked' : ''}>保存后贴进绘本</label>`,
            '保存回忆',
          ) + (fromCamera ? btn('keepShooting', '存入相册，继续拍', 'camera', 'keep-shooting') : ''),
          'record-editor',
        )
        const f = $('form[data-do=savePhoto]')
        f.oninput = () => {
          const { placeNow, ...v } = Object.fromEntries(new FormData(f))
          embed = !!placeNow
          metadata = {
            ...metadata,
            ...v,
            persons: v.persons.split(/[、，,]/),
            privateOnly: !!v.privateOnly,
          }
        }
        actions.keepShooting = (i, b) => {
          if (f.reportValidity()) return persist(f, Object.fromEntries(new FormData(f)), true)
        }
        actions.savePhoto = (i, el, v) => persist(el, v, false)
        async function persist(el, v, more) {
          if (el.dataset.saving) return
          el.dataset.saving = 'yes'
          try {
            const { placeNow, ...rest } = v
            const rec = { ...item, ...details(rest, item) }
            if (rec.date === s.date) rec.takenAt = s.takenAt
            rec.title = rec.title.trim() || rec.place || rec.city || '旅途一刻'
            await put(rec)
            if (!el.isConnected) return
            close()
            if (more) {
              sessionPlace = {
                province: rec.province,
                city: rec.city,
                place: rec.place,
                mapPoint: rec.mapPoint,
              }
              view(openCamera)
              toast('已存入相册，拍完后可一起排版')
              return
            }
            if (placeNow) run('stick', rec.id)
            else {
              run('album')
              toast('已保存到相册')
            }
          } finally {
            delete el.dataset.saving
          }
        }
      })
    }
    await update()
  }
  return view(editor, replace)
}
Object.assign(actions, {
  cameraImport: () => chooseFiles(sessionPlace || defaults()),
  cameraNote: () => run('noteFrom', '', sessionPlace || defaults()),
  cameraPlace() {
    run('location', sessionPlace || defaults())
  },
  camera: () => {
    sessionPlace = null
    return view(openCamera)
  },
  cameraAt: (name) => {
    sessionPlace = typeof name === 'string' ? region(name) : name
    return view(openCamera)
  },
  retryCamera: openCamera,
  reverse() {
    facing = facing === 'user' ? 'environment' : 'user'
    return openCamera()
  },
  mode(id) {
    live = id === 'live'
    document
      .querySelectorAll('[data-do=mode]')
      .forEach((o) => o.classList.toggle('on', o.dataset.id === id))
    $('#cam-state').textContent = live ? '按下快门录制三秒，允许麦克风后可录入环境声。' : '按下快门拍照'
  },
  async torch(i, el) {
    await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !torch }] })
    torch = !torch
    el.classList.toggle('on', torch)
  },
  async snap() {
    const id = session,
      v = $('#capture')
    let photo
    for (let i = 0; i < 4; i++) {
      if (id !== session) return
      try {
        photo = capture(v, true)
        break
      } catch (err) {
        if (i === 3) throw err
        await new Promise((r) => setTimeout(r, 140))
      }
    }
    const video = live ? await record(id) : null
    if (id === session)
      await editStyle(draft(photo, video, sessionPlace || defaults()), true, false, true)
  },
  import: () => chooseFiles(($('#capture') && sessionPlace) || defaults()),
  importAt: (id) => chooseFiles(typeof id === 'string' ? region(id) : id),
  style: (id) => editStyle(find(id)),
  frame(id) {
    const s = find(id)
    view(() => {
      show(
        '选取封面',
        `<video id="frame" class="preview" controls playsinline muted src="${esc(s.video)}"></video><p>拖动进度条，暂停在喜欢的画面。</p><div class="buttons">${btn('choose', '使用当前帧', 'check', 'primary', '', 'disabled')}</div>`,
      )
      const video = $('#frame'),
        choose = $('[data-do=choose]')
      const enable = () => {
        choose.disabled = video.seeking || video.readyState < 2
      }
      video.onloadeddata = video.oncanplay = video.onseeking = video.onseeked = enable
      video.onerror = () => {
        if (video.isConnected) toast('浏览器无法解码此视频，请保留原封面。')
      }
      enable()
      actions.choose = async () => {
        video.pause()
        const photo = capture(video, true)
        await put({ ...s, frame: photo, photo, cutout: false, style: 'album' })
        if (video.isConnected) back()
      }
    })
  },
})

// Read the original capture time only. Do not retain camera identifiers or GPS metadata.
export async function shotDate(file) {
  if (file.type !== 'image/jpeg') return
  try {
    const b = new DataView(await file.slice(0, 262144).arrayBuffer())
    if (b.getUint16(0) !== 0xffd8) return
    for (let p = 2; p + 12 < b.byteLength && b.getUint8(p) === 255; ) {
      const kind = b.getUint8(p + 1),
        len = b.getUint16(p + 2)
      if (kind === 218 || kind === 217 || len < 2) return
      if (kind === 225 && b.getUint32(p + 4) === 0x45786966) {
        const base = p + 10,
          le = b.getUint16(base) === 0x4949
        const u16 = (i) => b.getUint16(i, le),
          u32 = (i) => b.getUint32(i, le)
        function lookup(dir, tag) {
          const n = u16(dir)
          for (let j = 0; j < n; j++) {
            const off = dir + 2 + j * 12
            if (u16(off) === tag) return base + u32(off + 8)
          }
        }
        const sub = lookup(base + u32(base + 4), 0x8769)
        const off = sub && lookup(sub, 0x9003)
        if (!off) return
        const parts = new TextDecoder()
          .decode(new Uint8Array(b.buffer, off, 19))
          .match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/)
        if (!parts) return
        const [, y, m, d, h, min, sec] = parts,
          takenAt = +new Date(+y, m - 1, +d, +h, +min, +sec)
        if (Number.isFinite(takenAt) && +y >= 1900) return { takenAt, date: today(new Date(takenAt)) }
        return
      }
      p += len + 2
    }
  } catch {}
}
function chooseFiles(at) {
  const files = $('#files')
  files.value = ''
  files.onchange = async () => {
    const list = [...files.files]
    if (!list.length) return
    if (list.length > 24) return toast('一次最多选择 24 张照片')
    if (list.some((f) => f.size > 32 * 1024 * 1024)) return toast('单个文件请控制在 32 MB 以内')
    if (list.length > 1 && list.some((f) => f.type.startsWith('video/')))
      return toast('可多选照片，视频请单独导入')
    const wait = () =>
      show('从相册导入', '<p id="importStatus">正在准备照片…</p>' + btn('back', '取消'), 'compact')
    view(wait)
    const records = []
    try {
      for (const [i, file] of list.entries()) {
        if (current() !== wait) return
        $('#importStatus').textContent = '正在读取第 ' + (i + 1) + ' / ' + list.length + ' 张…'
        const video = file.type.startsWith('video/'),
          url = URL.createObjectURL(file)
        try {
          const media = video ? await still(url) : await image(url)
          const rec = draft(capture(media), video ? await fileData(file) : null, at)
          Object.assign(rec, await shotDate(file))
          records.push(rec)
        } finally {
          URL.revokeObjectURL(url)
        }
      }
      if (current() !== wait) return
      if (records.length === 1) editStyle(records[0], true, true)
      else compose(records, true, true)
    } catch (e) {
      if (current() === wait) {
        back()
        toast(e.message)
      }
    }
  }
  files.click()
}
