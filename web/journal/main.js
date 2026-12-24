import {
  db,
  load,
  save,
  writable,
  source,
  journeys,
  anniversaries,
  cleanDate,
  today,
} from './state.js'
import { $, actions, run, tool, btn, icon, esc, close, panel, confirmAction } from './ui.js'
import { installBook } from './reader.js'
import './library.js'
import './storybook.js'
import './capture.js'
import './trips.js'
import { hasGuideDraft } from './guide-chat.js'
import './personal.js'
import './map.js'
import './routes.js'
import './community.js'
import './weekend.js'

let studio,
  station = 'desk',
  reading,
  night = false,
  sound = false,
  ac,
  timer,
  beat = 0
const rooms = {
  desk: ['书桌', 'book-open'],
  cabinet: ['相机柜', 'camera'],
  mirror: ['镜前', 'mirror'],
}
const steps = [
  [
    '把周末装进一本书',
    '算好回程和预算，用沿途的照片做一本旅行绘本。',
    'camera',
    '拍下回忆',
    'camera',
    '导入照片',
    'import',
  ],
  [
    '整理旅途照片',
    '选一张细调画风，或多选照片排成一组书页。',
    'cabinet',
    '选照片',
    'import',
    '打开相机',
    'camera',
  ],
  [
    '贴进旅行绘本',
    '翻开书页，放上贴纸，写下当时的心情。',
    'desk',
    '打开绘本',
    'book',
    '我的相册',
    'album',
  ],
  [
    '你现在在哪儿？',
    '地点会跟着照片记进绘本，也可以以后再填。',
    'desk',
    '定位',
    'locate',
    '手动填写',
    'location',
  ],
]
let onboarding = 0
function progress() {
  const [headline, copy, , a, target, b, targetB] = steps[onboarding]
  if (!onboarding) {
    $('#introduction').innerHTML =
      `<div class="first-journey"><span class="eyebrow">WEEKEND　/　周末手记</span><h1>${headline}</h1><p>${copy}</p><div class="hero-actions">${btn('weekend', '试走一趟', 'compass', 'cream') + btn('makeStory', '用我的照片', 'image', 'glass')}</div><div class="try">${btn('nextIntro', '逛逛书屋') + btn('skipIntro', '跳过')}</div></div>`
    return
  }
  $('#introduction').innerHTML =
    `<div><span class="eyebrow">WELCOME　 /　0${onboarding + 1}　—　04</span><h1>${headline}</h1><p>${copy}</p><div class="hero-actions">${btn('nextIntro', onboarding === 3 ? '进入书屋' : '下一步', 'arrow', 'cream') + btn('skipIntro', '跳过', '', 'glass')}</div><div class="try">${btn(target, a) + btn(targetB, b)}</div></div>`
}
function refresh() {
  $('#mast').innerHTML =
    `<button class="brand" data-do="desk"><img src="journal/mark.svg" alt="">素旅记</button>
  <nav class="tracks" aria-label="书屋位置">${Object.entries(rooms)
    .map(([id, [label, sym]]) =>
      btn(id, label, sym, '', '', station === id ? 'aria-current="location"' : ''),
    )
    .join('')}</nav>
  <div class="ambience">${(studio ? btn('wide', '<span>' + (station === 'wide' ? '回到书桌' : '环顾书屋') + '</span>', 'compass', 'tool tour', '', station === 'wide' ? 'aria-label="回到书桌"' : 'aria-label="环顾书屋"') : '') + tool('light', night ? '打开日光' : '夜读灯光', night ? 'moon' : 'sun') + tool('audio', sound ? '关闭音乐' : '播放音乐', sound ? 'sound' : 'mute') + tool('settings', '设置', 'settings')}</div>`
  const recentTrip = journeys()[0],
    past = anniversaries()
  const s = past.find((s) => !s.privateOnly) || recentTrip?.items.find((s) => !s.privateOnly),
    pic = s && source(s)
  const current = db.itineraries.find(
    (t) => t.startDate && t.startDate <= today() && today() <= (t.endDate || t.startDate),
  )
  const recent = s
    ? btn(
        'memory',
        `${pic ? `<img src="${esc(pic)}" alt="">` : ''}<span>${past.length ? '往年今日' : '最近回忆'} · ${esc(String(s.title || s.text || cleanDate(s)).slice(0, 12))}</span>${icon('chevron-right', 16)}`,
        '',
        'glass',
        s.id,
        'id="recent"',
      )
    : station === 'desk' && db.settings.onboarded
      ? btn('inspire', '为你推荐下一站', 'compass', 'glass suggest-link')
      : ''
  $('#foot').innerHTML =
    `<nav class="quick" aria-label="旅行工具">${btn('album', '相册', 'image') + btn('map', '地图', 'map') + btn('trips', '行程', 'ticket') + btn('guide', 'AI 导游', 'chat') + btn('community', '社区', 'users')}</nav>${station === 'wide' ? btn('desk', '拖动环顾 · 返回书桌', 'home', 'glass return') : recent}`
  let data
  const items = recentTrip?.items || [],
    n = items.filter((s) => !s.placed).length
  if (station === 'desk') {
    const city = recentTrip?.items.find((t) => !t.privateOnly && (t.city || t.province))
    const cityName = city?.city || city?.province
    const head = cityName ? cityName.slice(0, 5) + '手记' : '我的旅行绘本'
    const sub = recentTrip
      ? `${recentTrip.ongoing ? '旅行中' : '最近旅程'}　·　${items.length} 段回忆　·　${n} 段待整理`
      : '拍下旅途，把回忆一页页贴进书里。'
    data = [
      'TRAVEL JOURNAL',
      head,
      sub,
      '打开绘本',
      'book',
      'book-open',
      '拍下回忆',
      'camera',
      'camera',
    ]
  } else if (station === 'cabinet')
    data = [
      'THE CAMERA',
      '相机柜',
      '点相机拍照，点相机包翻看相册。',
      '拍照',
      'camera',
      'camera',
      '打开相册',
      'album',
      'image',
    ]
  else
    data = [
      'MY COLLECTION',
      db.settings.name || '镜前',
      db.settings.bio || '回望足迹，收藏路上遇见的人和风景。',
      '个人空间',
      'profile',
      'user',
      '展示柜',
      'showcase',
      'heart',
    ]
  const [k, h, t, a, b, c, d, e, f] = data
  $('#introduction').innerHTML =
    `<div><span class="eyebrow">${k}</span><h1>${esc(h.slice(0, 12))}</h1><p>${esc(t.slice(0, 62))}</p><div class="hero-actions">${btn(b, a, c, 'cream') + btn(e, d, f, 'glass')}</div></div>`
  if (station === 'desk' && db.settings.onboarded) {
    $('#introduction .hero-actions')?.insertAdjacentHTML(
      'beforeend',
      db.storybooks.length
        ? btn('storyShelf', '绘本书架', 'book-open', 'glass')
        : btn('makeStory', 'AI 绘本', 'sparkles', 'glass'),
    )
  }
  $('#markers').innerHTML = [
    ['desk', 'book', '打开绘本'],
    ['cabinet', 'camera', '拍照'],
    ['cabinet', 'album', '打开相册'],
    ['mirror', 'profile', '个人空间'],
  ]
    .map(([id, act, label]) =>
      btn(
        act,
        `<span>${label}</span>`,
        '',
        'marker',
        '',
        `id="pin-${act}" aria-label="${label}" ${station !== id || !studio ? 'hidden' : ''}`,
      ),
    )
    .join('')
  if (station === 'desk') {
    if (!db.settings.onboarded) progress()
    else if (current || recentTrip) {
      const todayIndex = current
        ? Math.floor((Date.parse(today()) - Date.parse(current.startDate)) / 86400000)
        : 0
      const stops = current?.days?.[todayIndex]?.stops || []
      const link = current
        ? btn(
            'trip',
            '今日行程　' + stops.filter((o) => o.done).length + ' / ' + stops.length + ' 站',
            'ticket',
            '',
            current.id,
          )
        : btn(
            'journey',
            esc(recentTrip.date || '这次旅行') + icon('chevron-right', 16),
            'clock',
            '',
            '0',
          )
      $('#introduction>div').insertAdjacentHTML(
        'beforeend',
        '<div class="journey-links">' +
          link +
          (n
            ? btn('album', '整理回忆', 'image')
            : past.length
              ? btn('timeline', '往年今日', 'heart')
              : '') +
          '</div>',
      )
    }
  }
  studio?.invalidate()
}
function done() {
  if (!db.settings.onboarded) {
    db.settings.onboarded = true
    if (writable) save()
  }
}
function move(id) {
  done()
  if (id === 'wide' && station === 'wide') id = 'desk'
  if (station === 'book') reading?.leave()
  station = id
  document.body.dataset.station = id
  close()
  studio?.go(id)
  refresh()
}
function pulse() {
  if (!ac || !sound || document.hidden) return
  const sequence = [
    50, 57, 62, 66, 69, 66, 62, 57, 47, 54, 59, 62, 66, 62, 59, 54, 43, 50, 55, 59, 62, 59, 55, 50,
    45, 52, 57, 61, 64, 61, 57, 52,
  ]
  const osc = ac.createOscillator(),
    g = ac.createGain(),
    t = ac.currentTime
  osc.frequency.value = 440 * 2 ** ((sequence[beat++ % sequence.length] - 69) / 12)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(0.067, t + 0.035)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3)
  osc.connect(g).connect(ac.destination)
  osc.start()
  osc.stop(t + 3.1)
  osc.onended = () => {
    osc.disconnect()
    g.disconnect()
  }
}
Object.assign(actions, {
  desk: () => move('desk'),
  cabinet: () => move('cabinet'),
  mirror: () => move('mirror'),
  wide: () => move('wide'),
  light() {
    night = !night
    studio?.light(night)
    refresh()
  },
  async audio() {
    ac ??= new AudioContext()
    sound = !sound
    clearInterval(timer)
    if (sound) {
      await ac.resume()
      pulse()
      timer = setInterval(pulse, 640)
    } else await ac.suspend()
    refresh()
  },
  nextIntro() {
    if (onboarding < 3) {
      onboarding++
      progress()
    } else move('desk')
  },
  skipIntro() {
    move('desk')
  },
  tutorial() {
    db.settings.onboarded = false
    onboarding = 0
    close()
    station = 'desk'
    document.body.dataset.station = 'desk'
    studio?.go('desk')
    refresh()
  },
  book(id) {
    done()
    close()
    station = 'book'
    document.body.dataset.station = 'book'
    studio?.go('book')
    reading.enter(id)
  },
})
function fallback() {
  studio = null
  $('#problem').hidden = false
  $('#stage').replaceChildren()
  refresh()
}
document.addEventListener('sheet-open', () => studio?.pause(true))
document.addEventListener('sheet-close', () => {
  studio?.pause(false)
  refresh()
})
document.addEventListener('journal-change', () => {
  if (station !== 'book') refresh()
})
document.addEventListener('keydown', (e) => {
  if (panel.open || e.ctrlKey || e.metaKey || e.altKey) return
  if (station === 'book') {
    if (e.key === 'Escape') move('desk')
    if (e.key === 'ArrowRight') run('turn', '1')
    if (e.key === 'ArrowLeft') run('turn', '-1')
  } else if (e.key === 'Escape' || e.key === 'Home') move('desk')
})
try {
  await load()
} catch (e) {
  const note = document.createElement('div')
  note.id = 'read-only'
  note.role = 'alert'
  note.textContent = '本机存储不可用，暂时无法保存。请检查存储权限并刷新。'
  document.body.append(note)
}
try {
  const { createStudio } = await import('./scene/studio.js')
  studio = createStudio($('#stage'), (id, record) => {
    if (id === 'lost') {
      $('#problem').hidden = false
      return
    }
    if (id === 'restored') {
      $('#problem').hidden = true
      return
    }
    run(id, record)
  })
} catch (e) {
  console.warn('书屋降级', e)
  fallback()
}
reading = installBook(studio)
refresh()
if (studio) await Promise.race([studio.ready, new Promise((r) => setTimeout(r, 1700))])
requestAnimationFrame(() => requestAnimationFrame(() => $('#loading').classList.add('off')))
function openSection() {
  const name = location.hash.slice(1)
  if (/^note\/([a-f0-9]{24}|note-[a-z]+)$/.test(name)) {
    close()
    run('readStory', name.slice(5))
    history.replaceState(history.state, '', location.pathname + location.search)
    return
  }
  if (
    ['map', 'footprints', 'community', 'album', 'trips', 'guide', 'story', 'weekend'].includes(name)
  ) {
    close()
    run(name === 'story' ? 'makeStory' : name)
    history.replaceState(history.state, '', location.pathname + location.search)
  }
}
// Refresh the day-based desk when a tab spans midnight without resetting an open editor.
let lastDay = today()
function checkCalendar() {
  if (document.hidden || today() === lastDay) return
  lastDay = today()
  if (station === 'desk') refresh()
}
addEventListener('focus', checkCalendar)
document.addEventListener('visibilitychange', checkCalendar)
setInterval(checkCalendar, 60000)
addEventListener('hashchange', openSection)
if (location.hash) openSection()
run('sharedLink')
async function watchUpdates() {
  const workers = navigator.serviceWorker
  const registration = await workers.register('sw.js', { updateViaCache: 'none' })
  await workers.ready
  // An open tab keeps executing the old modules after the worker has been replaced.
  // Let the user finish any in-progress work before reloading.
  let controller = workers.controller
  workers.addEventListener('controllerchange', () => {
    const previous = controller
    controller = workers.controller
    if (!previous || !controller || previous === controller || $('#study-update')) return
    const update = document.createElement('button')
    update.id = 'study-update'
    update.innerHTML = icon('refresh-cw', 17) + '新版已就绪，点击刷新'
    update.onclick = () => {
      if (hasGuideDraft()) {
        confirmAction('刷新书屋？', '刷新后未保存的导游对话和路线草稿会丢失。', '仍然刷新', () =>
          location.reload(),
        )
      } else location.reload()
    }
    $('#room').append(update)
  })
  let lastCheck = Date.now()
  function check() {
    if (document.hidden || !navigator.onLine || Date.now() - lastCheck < 60000) return
    lastCheck = Date.now()
    registration.update().catch(() => {})
  }
  document.addEventListener('visibilitychange', check)
  addEventListener('focus', check)
  setInterval(check, 5 * 60000)
}
if ('serviceWorker' in navigator) watchUpdates().catch(() => {})
