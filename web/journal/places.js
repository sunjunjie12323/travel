import { db, provinces, today, memories } from './state.js'
import { actions, btn, field, select, toast, $, esc } from './ui.js'
import { cityName, prefectures } from './cartography.js'

export function region(name) {
  return prefectures.includes(name)
    ? { province: '贵州', city: name, place: '' }
    : { province: name, city: '', place: '' }
}
export function defaults() {
  const s = db.settings
  return { province: s.lastProvince || '', city: s.lastCity || '', place: s.lastPlace || '' }
}
// A location deliberately chosen on the map stays local. Editing the place drops stale coordinates.
export function keptPoint(s, v) {
  return s?.mapPoint &&
    ['province', 'city', 'place'].every((k) => (s[k] || '').trim() === (v[k] || '').trim())
    ? s.mapPoint
    : undefined
}
let table
async function gazetteer() {
  if (table) return table
  const [map, places, regions] = await Promise.all(
    ['map/china_provinces.json', 'journal/cities.json', 'journal/regions.json'].map(async (src) =>
      (await fetch(src)).json(),
    ),
  )
  function provinceAt(lat, lng) {
    const contains = (ring) =>
      ring.reduce((inside, [x, y], i) => {
        const [u, v] = ring[i ? i - 1 : ring.length - 1]
        return y > lat !== v > lat && lng < ((u - x) * (lat - y)) / (v - y) + x ? !inside : inside
      }, false)
    const feature = map.features.find(
      ({ geometry: g }) =>
        g &&
        (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(
          (poly) => contains(poly[0]) && !poly.slice(1).some(contains),
        ),
    )
    return provinces.find((p) => feature?.properties.name?.startsWith(p)) || ''
  }
  table = { provinceAt, places, regions }
  return table
}
export async function here() {
  const { coords } = await new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 8000, maximumAge: 60000 }),
  )
  const { provinceAt, places } = await gazetteer()
  const { latitude: y, longitude: x } = coords
  const province = provinceAt(y, x)
  const nearest = Object.entries(places)
    .map(([name, [lat, lon]]) => [name, Math.hypot((x - lon) * 0.8, y - lat)])
    .sort((a, b) => a[1] - b[1])[0]
  return {
    province,
    city: nearest[1] < 0.65 && provinceAt(...places[nearest[0]]) === province ? nearest[0] : '',
    place: '',
  }
}
export function placeFields(s, date = today()) {
  const recent = [
    ...new Map(
      memories()
        .filter((t) => t.province && t.city && !t.privateOnly)
        .map((t) => [t.city, t.province]),
    ).entries(),
  ].slice(0, 3)
  return `<section class="where">
 <div class="inline"><b>时间与地点</b>${btn('useLocation', '定位', 'map-pin', 'link')}</div>
 <div class="fields">${field('date', '日期', date, 'date', 'required') + select('province', '省份', ['', ...provinces], s.province)}</div>
 <div class="fields">${field('city', '城市', s.city, 'text', 'list="cityList" maxlength="30" placeholder="如 贵阳"') + field('place', '具体地点', s.place, 'text', 'maxlength="60" placeholder="景点、街道等"')}</div>
 <datalist id="cityList"></datalist>
 <div class="recents">${recent.map(([city, p]) => btn('cityRecent', esc(city), '', '', city, `data-province="${esc(p)}"`)).join('')}<small id="chapterHint" aria-live="polite"></small></div></section>`
}
function hint(f) {
  const p = f.elements.province.value
  $('#chapterHint').textContent = p ? '将归入「' + p + '」章节' : '未选省份，归入旅途随笔'
  const list = $('#cityList')
  if (!list) return
  gazetteer()
    .then(({ places, regions }) => {
      if (!list.isConnected) return
      const arr = p === '贵州' ? prefectures : Object.keys(places).filter((n) => !p || regions[n] === p)
      list.innerHTML = arr.map((n) => `<option value="${esc(n)}"></option>`).join('')
    })
    .catch(() => {})
}
export function bindPlace() {
  const f = $('.where')?.closest('form')
  if (!f) return
  const { city, province } = f.elements
  hint(f)
  let auto = !province.value
  province.onchange = () => {
    auto = !province.value
    city.value = ''
    hint(f)
  }
  city.onchange = async () => {
    const n = cityName(city.value)
    if (!n) return
    try {
      const { provinceAt, places, regions } = await gazetteer()
      const p = prefectures.includes(n) ? '贵州' : regions[n] || (places[n] && provinceAt(...places[n]))
      if (p && city.isConnected && cityName(city.value) === n) {
        if (auto || !province.value) province.value = p
        hint(f)
        if (p !== province.value) $('#chapterHint').textContent = '城市可能属于' + p + '，请核对省份'
      }
    } catch {}
  }
  if (city.value && !province.value) city.onchange()
}
function fill(f, loc) {
  for (const key of ['province', 'city']) f.elements[key].value = loc[key] || ''
  f.dispatchEvent(new Event('input', { bubbles: true }))
  hint(f)
}
Object.assign(actions, {
  cityRecent(id, el) {
    fill(el.form, { province: el.dataset.province, city: id })
  },
  async useLocation(id, el) {
    try {
      const point = await here()
      if (!el.isConnected) return
      if (!point.province) throw Error()
      fill(el.form, point)
      toast('已估算当前位置，请核对城市并补充地点')
    } catch {
      if (el.isConnected) toast('无法获取位置，请手动填写')
    }
  },
})
document.addEventListener('page-render', bindPlace)
