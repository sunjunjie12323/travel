import { db, memories, cleanDate, provinces, today } from './state.js'
import { W, H, paintMap, zoneAt, shapes, prefectures, cityName, provinceName } from './cartography.js'
import {
  $,
  actions,
  btn,
  view,
  show,
  run,
  current,
  cleanup,
  esc,
  icon,
  tool,
  row,
  empty,
  toast,
  download,
} from './ui.js'
import { grid } from './library.js'

const art = {
  贵州: 'xijiang',
  贵阳: 'jiaxiulou',
  遵义: 'zunyi',
  安顺: 'huangguoshu',
  黔东南: 'zhaoxing',
  黔南: 'xiaoqikong',
  黔西南: 'wanfenglin',
  毕节: 'baili',
  铜仁: 'fanjingshan',
  六盘水: 'tuole',
}
const styles = { album: '原图', cartoon: '卡通', oil: '油画', abstract: '抽象', sticker: '贴纸' }
const cityOf = (s) => cityName(s.city)
function byRegion(gz, share = false) {
  const groups = new Map()
  for (const s of memories()) {
    if (!s.placed || (share && s.privateOnly)) continue
    const p = provinceName(s.province)
    const key = gz ? p === '贵州' && !s.text && prefectures.includes(cityOf(s)) && cityOf(s) : p
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(s)
  }
  return groups
}
const totals = (groups) => new Map([...groups].map(([k, a]) => [k, a.length]))
function look(name) {
  if (art[name]) return `<img class="landmark" src="map/stickers/${art[name]}.webp" alt="">`
  return '<span class="ink-scene" aria-hidden="true"></span>'
}
function poster(gz, zones) {
  const groups = byRegion(gz, true)
  if (!groups.size) return toast('暂无能导出的足迹，私密回忆不会出现在海报里')
  const items = [...groups.values()].flat(),
    cities = [...new Set(items.map(cityOf).filter(Boolean))]
  const years = [...new Set(items.map((s) => cleanDate(s).slice(0, 4)).filter(Boolean))].sort()
  const sheet = document.createElement('canvas'),
    cv = document.createElement('canvas')
  sheet.width = cv.width = W
  sheet.height = 1460
  cv.height = H
  paintMap(cv, zones, totals(groups), gz, '')
  const c = sheet.getContext('2d')
  c.fillStyle = '#fcf5e1'
  c.fillRect(0, 0, W, 1460)
  c.drawImage(cv, 0, 206)
  c.fillStyle = '#184d43'
  c.font = 'bold 64px LX'
  c.fillText(gz ? '我的贵州 · 九市州' : '我的旅行足迹', 60, 104)
  c.font = '32px LX'
  c.fillStyle = '#875337'
  c.fillText(
    (years.length ? [...new Set([years[0], years.at(-1)])].join(' — ') + '      ' : '') +
      groups.size +
      (gz ? ' / 9 市州' : ' 个省级行政区') +
      '   ·   ' +
      items.length +
      ' 段回忆   ·   ' +
      items.filter((s) => s.video).length +
      ' Live',
    60,
    163,
    965,
  )
  c.fillStyle = '#16463d'
  c.font = 'bold 38px LX'
  c.fillText(gz ? '画风图鉴' : '走过 ' + cities.length + ' 座城市', 60, 1201)
  c.font = '31px LX'
  c.fillText(
    gz
      ? Object.entries(styles)
          .map(([key, name]) => name + ' ' + items.filter((s) => (s.style || 'album') === key).length)
          .join('　 ')
      : cities.slice(0, 10).join(' · ') || [...groups.keys()].join(' · '),
    60,
    1278,
    960,
  )
  c.fillStyle = '#af6034'
  c.fillRect(60, 1330, 960, 2)
  c.font = 'bold 38px LX'
  c.fillText('素旅记', 60, 1411)
  c.textAlign = 'right'
  c.font = '26px Georgia'
  c.fillText(today().replaceAll('-', '  /  '), 1020, 1410)
  download(sheet.toDataURL('image/jpeg', 0.95), '素旅记-' + (gz ? '贵州' : '全国') + '足迹.jpg')
}
function atlas(gz = false, start = '') {
  const returnToRoute = !!$('#fieldMap') || !!$('.atlas [data-resume-route]')
  let selected = start
  async function open() {
    show('足迹地图', '<p>正在展开地图…</p>', 'wide atlas')
    let zones
    try {
      zones = await shapes(gz)
    } catch {
      if (current() === open)
        show(
          '足迹地图',
          empty('map', '暂时无法读取地图', '检查连接后重试。', btn('map', '重试', '', 'primary')),
        )
      return
    }
    if (current() !== open) return
    const groups = byRegion(gz),
      counts = totals(groups),
      items = [...groups.values()].flat()
    const names = gz ? prefectures : provinces
    const canGz = gz || db.settings.lastProvince === '贵州' || groups.has('贵州')
    if (!names.includes(selected))
      selected =
        counts.keys().next().value || (gz ? '贵阳' : provinceName(db.settings.lastProvince) || '贵州')
    const cities = new Set(items.map(cityOf).filter(Boolean))
    const marks = gz ? '市州' : '省级行政区'
    show(
      '足迹地图',
      `<div class="atlas-toolbar inline">
    <div class="switches">${btn('map', '路线', '', '', '', returnToRoute ? 'data-resume-route' : '') + btn('national', '足迹', '', !gz ? 'on' : '') + (canGz ? btn('gz', '贵州', '', gz ? 'on' : '') : '')}</div>
    ${btn('poster', '保存海报', 'download', 'link', '', items.some((s) => !s.privateOnly) ? '' : 'disabled')}
   </div>
   <div class="atlas-body">
     <section class="map-frame">
       <canvas id="map" width="1620" height="1371" role="img" aria-label="已点亮 ${groups.size} 个${marks}，可在地区列表中选择"></canvas>
       <span class="pin-glow" aria-hidden="true"></span>
       <div class="map-sign">${gz ? '黔山秀水' : '山河足迹'}<small>${gz ? 'GUIZHOU' : 'CHINA'}　/　${today().slice(0, 4)}</small></div>
       <div class="legend"><i></i>1–3<i></i>4–9<i></i>10+ 段</div>
     </section>
     <aside>
       <div class="map-counts">${[
         [groups.size + ' / ' + names.length, marks],
         [items.length, gz ? '照片' : '回忆'],
         [gz ? items.filter((s) => s.video).length : cities.size, gz ? 'Live' : '城市'],
       ]
         .map(([val, key]) => `<div><b>${val}</b><small>${key}</small></div>`)
         .join('')}</div>
       <div id="mapInfo" aria-live="polite"></div>
       <div class="inline"><h3>${gz ? '九市州' : '我的足迹'}</h3>
       <select aria-label="选择地区" id="pickArea">${names.map((n) => `<option>${n}</option>`).join('')}</select></div>
       <div class="regions">${(gz ? names : [...counts.keys()]).map((n) => btn('area', n + '<small>' + (counts.get(n) || '未到') + '</small>', '', '', n)).join('') || '<p>轻触地图选一个地方，记下第一次出发。</p>'}</div>
     </aside>
   </div>
   <p class="map-note">${gz ? '只统计贴进贵州章节、城市匹配的照片。' : '贴进绘本并填写省份即可点亮。'}海报不含私密回忆。</p>
   ${
     gz
       ? `<h3>画风图鉴</h3><div class="styles">${Object.entries(styles)
           .map(
             ([k, v], i) =>
               `<div><img alt="" src="assets/mem_0${i + 1}.jpg"><span>${v} · ${items.filter((s) => (s.style || 'album') === k).length}</span></div>`,
           )
           .join('')}</div><p class="map-note">蜡染、苗绣 · 待授权。素材须取得传承人书面授权后接入。</p>`
       : ''
   }`,
      'wide atlas',
    )
    const cv = $('#map')
    const draw = (hover = '') => paintMap(cv, zones, counts, gz, selected, hover, cv.clientWidth < 480)
    let hot = ''
    function update(n) {
      selected = n
      draw()
      const a = groups.get(n) || [],
        has = a.length > 0
      const visible = a.filter((s) => !s.privateOnly && !s.text)
      const byCity = new Map()
      for (const s of visible) {
        const city = cityOf(s) || n
        if (!byCity.has(city)) byCity.set(city, [])
        byCity.get(city).push(s)
      }
      const zone = zones.find((z) => z.name === n)
      const marker = $('.pin-glow')
      if (zone) {
        const [x, y] = zone.anchor
        marker.style.left = (x / W) * 100 + '%'
        marker.style.top = (y / H) * 100 + '%'
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
          marker.animate(
            [
              { opacity: 0.9, transform: 'scale(.15)' },
              { opacity: 0, transform: 'scale(1.6)' },
            ],
            { duration: 1050, easing: 'ease-out' },
          )
      }
      $('#pickArea').value = n
      document
        .querySelectorAll('.regions button')
        .forEach((b) => b.classList.toggle('on', b.dataset.id === n))
      $('#mapInfo').innerHTML =
        `<div class="area-card">${look(n)}<small>${has ? '已点亮 · ' + a.length + ' 段' : '尚未点亮'}</small>
       <h3>${n}</h3>
       ${has ? btn(gz ? 'cityAlbum' : 'chapter', gz ? '回看照片' : '翻开章节', 'book-open', 'primary', n) : btn('importAt', '补记照片', 'image', 'primary', n)}
       </div>
       ${btn('routeAt', '查景点 · 排路线', 'compass', 'route-here', n)}
       <div class="buttons area-buttons">${btn('cameraAt', '拍照', 'camera', '', n) + btn('noteAt', '写随笔', 'pencil', '', n) + (has ? btn('importAt', '添照片', 'image', '', n) : btn('planPlace', '加入行程', 'ticket', '', n))}</div>
       ${row('inspire', '下一站去哪儿', 'compass', '从这片足迹出发', n)}
       ${n === '贵州' && !gz ? row('gz', '走进贵州九市州', 'map-pin') : ''}
       ${gz || !has ? '' : `<div class="city-cards">${[...byCity].map(([city, group]) => btn('cityAlbum', `${look(city)}<span>${esc(city)}<small>${esc(cleanDate(group[0]))} · ${group.length} 张${group.some((s) => s.video) ? ' · Live' : ''}</small></span>${icon('chevron-right', 16)}`, '', 'city-card', JSON.stringify([n, city]))).join('')}</div>`}`
    }
    actions.area = update
    actions.poster = () => poster(gz, zones)
    $('#pickArea').onchange = (e) => update(e.target.value)
    cv.onclick = (e) => {
      const n = zoneAt(cv, zones, e.clientX, e.clientY)
      if (n) update(n)
    }
    cv.onpointermove = (e) => {
      if (e.pointerType !== 'mouse') return
      const n = zoneAt(cv, zones, e.clientX, e.clientY) || ''
      if (n === hot) return
      hot = n
      cv.title = n
      draw(n)
    }
    cv.onpointerleave = () => {
      hot = ''
      draw()
    }
    update(selected)
    const resize = new ResizeObserver(() => draw())
    resize.observe(cv)
    cleanup(() => resize.disconnect())
    document.fonts.ready.then(() => {
      if (cv.isConnected) draw()
    })
  }
  return view(open, !!$('.atlas #map'))
}
Object.assign(actions, {
  footprints: () => atlas(db.settings.lastProvince === '贵州'),
  mapAt: (p) => atlas(false, p),
  national: () => atlas(false),
  gz: () => atlas(true),
  cityAlbum(id) {
    const [province, city] = id.startsWith('[') ? JSON.parse(id) : ['贵州', id]
    view(() => {
      const items = (byRegion(false).get(province) || []).filter(
        (s) => !s.text && (cityOf(s) || province) === city,
      )
      show(
        city,
        `<div class="buttons">${btn('book', '翻到这一页', 'book-open', 'primary', items[0]?.id) + btn('chapter', '打开' + esc(province) + '章节', 'map', '', province)}</div>` +
          grid(items),
        'wide',
      )
    })
  },
})
