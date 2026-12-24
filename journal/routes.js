import { dateAt, dateLabel, stampDays } from './calendar.js'
import { db, save, request, memories, photos, source, today, uid, cleanDate } from './state.js'
import {
  $,
  actions,
  btn,
  tool,
  icon,
  row,
  view,
  show,
  run,
  esc,
  toast,
  form,
  field,
  current,
  cleanup,
  close,
  back,
  confirmAction,
} from './ui.js'
import { cityName } from './cartography.js'
import { grid } from './library.js'
import { pinLayout } from './pin-layout.js'
import { cityLayer, transport } from './city-layer.js'
import { compose } from './arrange.js'

const areas = { 黔南: '都匀', 黔东南: '凯里', 黔西南: '兴义' }
const isPoint = (p) =>
  Number.isFinite(p?.lat) && Number.isFinite(p?.lng) && Math.abs(p.lat) < 85 && Math.abs(p.lng) <= 180
const distance = (a, b) => L.latLng(a).distanceTo(b)
const km = (m) =>
  m < 1000 ? Math.round(m) + ' 米' : (m / 1000).toFixed(m < 100000 ? 1 : 0) + ' 公里'
const pretty = (p, base) =>
  !isPoint(p) || !base
    ? ''
    : km(distance(base, p)) +
      ' · ' +
      ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][
        Math.round(
          (Math.atan2((p.lng - base.lng) * Math.cos((base.lat * Math.PI) / 180), p.lat - base.lat) * 4) /
            Math.PI +
            8,
        ) % 8
      ]
const key = (p) => [p.city, p.name, p.lat, p.lng].join('|')
const iconArt = (p) =>
  p.art && /^[a-z]+$/.test(p.art)
    ? `<img alt="" src="map/stickers/${p.art}.webp">`
    : icon(p.isCity ? 'globe' : 'map-pin', 22)
const rawPoint = (p, city, province) => ({
  name: p.name,
  lat: Number(p.lat),
  lng: Number(p.lng),
  city: p.city || city,
  province: p.province || province,
  text: p.text || p.description || p.address || '',
  art: p.art,
  approx: p.approx || false,
})
let atlasData
async function catalog() {
  if (atlasData) return atlasData
  const [coords, regions, sights, hangzhou, geo, osm] = await Promise.all(
    [
      'journal/cities.json',
      'journal/regions.json',
      'journal/sights.json',
      'demo/explore.json',
      'map/guizhou_cities.json',
      'journal/guiyang-osm.json',
    ].map((s) => request(s)),
  )
  const cities = Object.entries(coords).map(([name, [lat, lng]]) => ({
    name,
    city: name,
    province: regions[name],
    lat,
    lng,
    isCity: true,
    approx: true,
  }))
  const data = [
    ...sights.map((s) => {
      const [lat, lng] = osm.places[s.name] || [s.lat, s.lng]
      return { ...s, lat, lng, approx: true }
    }),
    ...hangzhou.pois.map((s) => ({ ...rawPoint(s, '杭州', '浙江'), approx: true })).filter(isPoint),
  ]
  atlasData = { cities, data, geo, osm, stations: transport(osm) }
  return atlasData
}
function noteAt(p) {
  return {
    province: p.province || '',
    city: p.city || '',
    place: p.isCity ? '' : p.name,
    mapPoint: isPoint(p) && !p.isCity ? { lat: p.lat, lng: p.lng, approx: !!p.approx } : undefined,
  }
}
const tripById = (id) => db.itineraries.find((t) => t.id === id)
const normalize = (s) =>
  String(s || '')
    .trim()
    .replace(/市$/, '')
const activeTrip = () =>
  db.itineraries.find(
    (t) => t.startDate && t.startDate <= today() && today() <= (t.endDate || t.startDate),
  )
const dayNow = (t) =>
  Math.min(
    (t?.days?.length || 1) - 1,
    Math.max(0, Math.floor((Date.parse(today()) - Date.parse(t?.startDate)) / 86400000) || 0),
  )
function stopAt(t, s, available) {
  const ref = t?.pois?.find((p) => (s.poiId && p.id === s.poiId) || p.name === s.name)
  const direct = isPoint(s)
    ? s
    : (isPoint(ref) ? ref : null) ||
      available.find((p) => s.name === p.name && (!t.city || p.city === normalize(t.city)))
  return { ...(direct || {}), ...s, city: s.city || direct?.city || t?.city || '', name: s.name }
}
function routeMap(target = '', tripId = '', focusDay, photoId = '') {
  if ($('#fieldMap') && !target && !tripId && !photoId) return
  const currentTrip = tripById(tripId) || (!target && !photoId && activeTrip())
  let trip = currentTrip?.id || '',
    day = focusDay ?? dayNow(currentTrip)
  const last = memories().find((s) => s.city && !s.privateOnly)
  let selected,
    origin,
    zone = target || currentTrip?.city || db.settings.lastCity || last?.city || '贵阳'
  let mode = photoId ? 'photos' : trip ? 'route' : 'places',
    radius = 3000,
    search = '',
    camera,
    centerStation,
    transitReturn,
    labelScale,
    labelOffsets = new Map(),
    live = [],
    online = false,
    watching = false
  async function open() {
    const intent = current()
    show('旅行地图', '<p>正在铺开路线…</p>', 'wide routes')
    let book
    try {
      book = await catalog()
    } catch {
      if (intent === current())
        show(
          '旅行地图',
          '<p>地图资源暂时不可用。</p>' +
            row('map', '重试', 'refresh-cw') +
            row('footprints', '查看足迹', 'map'),
        )
      return
    }
    if (intent !== current()) return
    const { cities, data, geo, osm, stations } = book
    const allCities = (n) =>
      (n && cities.find((p) => p.name === (areas[n] || normalize(n)))) ||
      cities.find((p) => p.province === n) ||
      cities.find((p) => String(n).includes(p.name))
    let base = allCities(zone) || cities.find((p) => p.name === '贵阳')
    if (!base) return
    const stored = () => db.settings.waypoints || []
    const local = () =>
      db.itineraries.flatMap((t) =>
        [...(t.pois || []), ...(t.days || []).flatMap((d) => d.stops || []).filter(isPoint)]
          .map((p) => rawPoint(p, t.city, allCities(t.city)?.province))
          .filter(isPoint),
      )
    const listings = () => [
      ...new Map(
        [...data, ...live, ...local(), ...stored(), ...cities, ...stations].map((p) => [key(p), p]),
      ).values(),
    ]
    function defaultPick(n) {
      const city = allCities(n) || base
      const opts = listings().filter((p) => !p.isCity)
      return (
        opts.find((p) => p.name === n) ||
        opts.find((p) => p.city === n) ||
        opts.find((p) => p.city === city.name) ||
        city
      )
    }
    const album = photos().filter((s) => !s.privateOnly)
    const groups = new Map(),
      unmarked = []
    const known = listings().filter((p) => !p.isCity && isPoint(p))
    for (const s of album) {
      const city = cityName(s.city)
      const match = known.find(
        (p) =>
          p.name === s.place &&
          (!city || cityName(p.city) === city) &&
          (!s.province || s.province === p.province),
      )
      const point = isPoint(s.mapPoint)
        ? {
            name: s.place || city || '拍照地点',
            city,
            province: s.province,
            lat: s.mapPoint.lat,
            lng: s.mapPoint.lng,
            approx: !!s.mapPoint.approx,
            art: match?.art,
          }
        : match || cities.find((p) => city && p.city === (areas[city] || city))
      if (!point) {
        unmarked.push(s)
        continue
      }
      if (!groups.has(key(point))) groups.set(key(point), { point, items: [] })
      groups.get(key(point)).items.push(s)
    }
    const photoSpots = [...groups.values()].map((g) => g.point)
    const focusedPhoto = album.find((s) => s.id === photoId)
    const photoGroup = focusedPhoto && [...groups.values()].find((g) => g.items.includes(focusedPhoto))
    selected ??= photoGroup?.point || defaultPick(zone)
    if (selected.name === zone && selected.city && !selected.isCity) {
      zone = selected.city
      base = allCities(zone) || base
    }
    const atSpot = () => groups.get(key(selected))?.items || []
    const pending = () =>
      atSpot()
        .filter((s) => !s.placed)
        .reverse()
    function active() {
      return tripById(trip)
    }
    if (trip && !active()) trip = ''
    const route = () => active()?.days?.[day]?.stops || []
    const spots = () => {
      if (!trip) return db.settings.routeDraft || []
      const choices = listings()
      return route().map((s) => stopAt(active(), s, choices))
    }
    show(
      '旅行地图',
      `<div class="inline route-nav"><div class="switches">${btn('map', '路线', '', 'on') + btn('national', '足迹') + btn('gz', '贵州')}</div>${btn('geo', '我的位置', 'map-pin', 'link')}</div>
   <form class="place-search" data-do="findPlace"><input type="search" id="whereTo" name="query" value="${esc(search)}" autocomplete="off" maxlength="48" aria-label="目的地" placeholder="搜城市、景点、收藏或行程地点"><button class="primary" type="submit">${icon('search', 19)}查找</button><div id="matches" hidden></div></form>
   <div class="route-grid"><div class="map-col">
     <div class="field-holder"><div id="fieldMap" aria-label="可拖动、缩放的旅行地图"></div><div class="map-corner">${btn('basemap', '街道图', 'map') + tool('centerRoute', '显示完整路线', 'scaling')}</div><span id="mapCaption"></span><button type="button" class="pin-hint" data-do="markCenter">${icon('map-pin', 15)}标记地图中心</button></div>
     <div id="picked" aria-live="polite"></div>
   </div>
   <aside class="itinerary"><div id="mapTabs"></div><div id="placesList"></div></aside></div>`,
      'wide routes',
    )
    const stage = $('#fieldMap')
    const m = L.map(stage, {
      zoomControl: false,
      // Leaflet treats two quick taps on different labels as a double-tap zoom.
      doubleClickZoom: false,
      attributionControl: true,
      preferCanvas: true,
      zoomSnap: 0.25,
      zoomDelta: 0.75,
      worldCopyJump: false,
      minZoom: 3,
      maxZoom: 18,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    })
    // Focus the map without scrolling the surrounding dialog. Otherwise the
    // synthetic mouse-down after a tap can move the label before click fires.
    stage.addEventListener(
      'mousedown',
      (e) => {
        if (e.target.closest('.leaflet-control')) return
        stage.focus({ preventScroll: true })
        if (e.target.closest('.place-pin')) e.preventDefault()
      },
      true,
    )
    m.attributionControl.setPrefix(false)
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    L.control.scale({ imperial: false, position: 'bottomleft', maxWidth: 90 }).addTo(m)
    const sketch = L.layerGroup().addTo(m),
      lines = L.layerGroup().addTo(m),
      pins = L.layerGroup().addTo(m)
    m.createPane('land').style.zIndex = '280'
    const roadLabels = cityLayer(m, sketch, osm, stations)
    for (const [file, bounds, z] of [
      [
        'relief',
        [
          [11.178402, 67.5],
          [55.776573, 146.25],
        ],
        1,
      ],
      [
        'karst',
        [
          [24.527135, 102.65625],
          [29.53523, 111.09375],
        ],
        2,
      ],
      [
        'hangzhou',
        [
          [28.921631, 118.476562],
          [30.751278, 120.9375],
        ],
        3,
      ],
      [
        'guiyang',
        [
          [26.115986, 106.171875],
          [27.059126, 107.050781],
        ],
        3,
      ],
    ]) {
      L.imageOverlay('journal/' + file + '.webp', bounds, {
        opacity: 0.88,
        pane: 'land',
        className: z > 1 ? 'soft-relief' : '',
        interactive: false,
        zIndex: z,
        attribution:
          '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" rel="noopener" target="_blank">Mapzen · SRTM / ETOPO1</a>',
      }).addTo(sketch)
    }
    L.geoJSON(geo, {
      interactive: false,
      style: { fill: false, weight: 1.7, color: '#fff8db', dashArray: '5 4' },
    }).addTo(sketch)
    let locationRequest = 0
    let tiles,
      watch,
      previousLocation,
      lastSpoken,
      selectedRows = [],
      timer
    const resize = new ResizeObserver(() => {
      if (stage.isConnected) m.invalidateSize({ animate: false })
    })
    resize.observe(stage)
    function stopWalk() {
      if (watch != null) navigator.geolocation.clearWatch(watch)
      watch = null
      watching = false
      window.speechSynthesis?.cancel()
    }
    cleanup(() => {
      clearTimeout(timer)
      resize.disconnect()
      stopWalk()
      m.off('moveend')
      m.remove()
    })
    function setTiles(enabled) {
      online = enabled
      clearTimeout(timer)
      $('[data-do=basemap]').innerHTML = icon('map', 17) + (online ? '手绘图' : '街道图')
      if (online) {
        sketch.addTo(m)
        tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
          keepBuffer: 1,
        })
        const requested = tiles
        let failed = 0,
          loaded = 0
        tiles.on('tileload', () => {
          if (tiles !== requested || !stage.isConnected) return
          if (!loaded++ && online) {
            sketch.remove()
            clearTimeout(timer)
          }
        })
        timer = setTimeout(() => {
          if (stage.isConnected && !loaded && online) {
            setTiles(false)
            toast('街道图连接较慢，已显示离线地形')
          }
        }, 9000)
        tiles.on('tileerror', () => {
          if (!stage.isConnected || !online || tiles !== requested) return
          if (++failed > 2 && !loaded) {
            setTiles(false)
            toast('街道图暂时无法加载，已恢复离线示意图')
          }
        })
        tiles.addTo(m)
      } else {
        tiles?.remove()
        tiles = null
        sketch.addTo(m)
      }
      stage.classList.toggle('streets', online)
      $('#mapCaption').textContent = online ? '路线为站点直线连线' : '离线地形 · 直线示意'
    }
    const bounds = () => spots().filter(isPoint)
    function fit(list = bounds()) {
      if (list.length > 1)
        m.fitBounds(L.latLngBounds(list), {
          paddingTopLeft: [59, Math.min(130, stage.clientHeight * 0.4)],
          paddingBottomRight: [65, stage.clientHeight > 330 ? 66 : 62],
          maxZoom: 14,
          animate: false,
        })
      else m.setView(isPoint(list[0]) ? list[0] : base, list[0]?.isCity ? 9 : 12, { animate: false })
    }
    const markers = new Map()
    function highlightPins() {
      const id = key(selected)
      for (const [name, { marker, priority }] of markers) {
        const chosen = name === id
        const el = marker.getElement()
        if (!el) continue
        el.classList.toggle('chosen', chosen)
        el.querySelector('.pin-label')?.classList.toggle('highlight', chosen)
        el.setAttribute('aria-pressed', String(chosen))
        marker.setZIndexOffset(chosen ? 3000 : priority)
      }
    }
    function renderPins() {
      if (!stage.isConnected) return
      pins.clearLayers()
      markers.clear()
      const inView = m.getBounds()
      const photoMode = mode === 'photos'
      const path = photoMode ? [] : spots()
      const order = new Map(path.map((p, i) => [key(p), i + 1]))
      const favorites = new Set(stored().map(key))
      const viewKey = [
        m.getZoom(),
        stage.clientWidth,
        stage.clientHeight,
        photoMode,
        mode === 'transit',
      ].join('/')
      if (labelScale !== viewKey) labelOffsets = new Map()
      labelScale = viewKey

      // Selection, route order and stars must never determine layout order.
      const pool = photoMode
        ? [...photoSpots, ...data, ...cities]
        : [
            ...data,
            ...live,
            ...local(),
            ...stored(),
            ...path,
            ...(mode === 'transit' || m.getZoom() >= 13 ? stations : []),
            ...cities,
          ]
      const points = new Map()
      for (const p of [...pool, selected]) {
        if (!isPoint(p) || !inView.contains(p) || points.has(key(p))) continue
        points.set(key(p), p)
      }
      const entries = [...points]
        .map(([id, p]) => {
          const pictures = photoMode && groups.get(id)?.items
          const xy = m.latLngToContainerPoint(p)
          const rank = pictures ? 0 : p.art ? 1 : p.isCity ? 4 : p.transit ? 3 : 2
          return { id, p, pictures, xy, rank }
        })
        .sort(
          (a, b) => a.rank - b.rank || a.xy.y - b.xy.y || a.xy.x - b.xy.x || a.id.localeCompare(b.id),
        )
      const anchors = entries.filter((t) => t.rank < 2).map((t) => t.xy)
      const layout = pinLayout(stage.clientWidth, stage.clientHeight, anchors)
      const nextOffsets = new Map()
      for (const { id, p, pictures, xy } of entries) {
        const num = order.get(id)
        const star = favorites.has(id)
        const chosen = id === key(selected)
        const required = num || star || pictures || chosen
        if (markers.size >= 55 && !required) continue
        const text = p.name + (pictures ? ' · ' + pictures.length : '')
        const offset = layout.place(xy, text, !!p.art, !!pictures, labelOffsets.get(id))
        if (!offset && !required && !p.art) continue
        if (offset) nextOffsets.set(id, offset)
        const dx = offset?.dx || 0,
          dy = offset?.dy ?? -9
        if (offset && (dx || dy !== -9)) {
          L.polyline([p, m.containerPointToLatLng(xy.add([dx, dy - 12]))], {
            color: '#275544',
            weight: 1.5,
            dashArray: '3 3',
            interactive: false,
          }).addTo(pins)
        }
        const label = document.createElement('div')
        label.className =
          'pin-label' +
          (pictures ? ' photo-marker' : p.isCity ? ' plain' : '') +
          (offset ? '' : ' collapsed')
        label.style.left = dx + 9 + 'px'
        label.style.top = dy + 9 + 'px'
        label.innerHTML =
          (pictures ? '<img alt="">' : p.art && !offset?.compact ? iconArt(p) : '') +
          '<b>' +
          esc(text) +
          (num ? '<i>' + num + '</i>' : '') +
          (star ? '<em>★</em>' : '') +
          '</b>'
        if (pictures) label.querySelector('img').src = source(pictures[0])
        // The Leaflet marker, focus target and route endpoints always share
        // the original coordinate, including for displaced labels.
        const priority = num ? 2000 : p.art || pictures ? 500 : 0
        const marker = L.marker(p, {
          title: p.name,
          autoPanOnFocus: false,
          zIndexOffset: priority,
          icon: L.divIcon({
            className: 'place-pin',
            html: label,
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
        }).addTo(pins)
        marker.on('click', () => pick(p))
        markers.set(id, { marker, priority })
      }
      labelOffsets = nextOffsets
      highlightPins()
      if (!online) roadLabels(pins, layout.used)
    }
    function mapLayers() {
      lines.clearLayers()
      const path = mode === 'photos' ? [] : spots()
      for (let i = 1; i < path.length; i++)
        if (isPoint(path[i]) && isPoint(path[i - 1])) {
          const pair = [path[i - 1], path[i]]
          L.polyline(pair, { color: '#fffaf1', weight: 7, opacity: 0.95, interactive: false }).addTo(
            lines,
          )
          L.polyline(pair, { color: '#c55e37', weight: 3, dashArray: '7 7', interactive: false }).addTo(
            lines,
          )
        }
      if (origin) {
        L.circleMarker(origin, {
          color: '#fff',
          weight: 3,
          fillColor: '#3178b3',
          fillOpacity: 1,
          radius: 8,
        }).addTo(lines)
        if (mode === 'near')
          L.circle(origin, {
            radius,
            color: '#347669',
            weight: 1.5,
            fillOpacity: 0.1,
            dashArray: '4 5',
            interactive: false,
          }).addTo(lines)
      }
      renderPins()
    }
    function chooseCity(p) {
      const previousMode = mode
      base = allCities(p.city) || p
      zone = p.city
      if (mode !== 'photos') mode = 'places'
      search = ''
      $('#whereTo').value = ''
      if (p.isCity) {
        const batch = listings().filter((item) => !item.isCity && !item.transit && item.city === p.city)
        if (batch.length) {
          fit([p, ...batch])
          pick(p)
        } else {
          m.setView(p, 7)
          pick(p)
        }
      } else pick(p)
      if (previousMode !== mode) mapLayers()
    }
    function pick(p) {
      locationRequest++
      selected = p
      $('#matches').hidden = true
      // An on-screen selection is not a navigation request. Preserve both
      // center and zoom, including when choosing a point in the side list.
      if (isPoint(p) && !m.getBounds().contains(p)) {
        m.setView(p, m.getZoom(), { animate: false })
      }
      panel(markers.has(key(p)))
    }
    const nearestStations = (point) =>
      stations.slice().sort((a, b) => distance(a, point) - distance(b, point))
    function panel(selectionOnly = false) {
      if (watching && mode !== 'near') stopWalk()
      const p = selected,
        star = stored().some((s) => key(s) === key(p)),
        plan = spots().some((s) => key(s) === key(p))
      const label = !isPoint(p)
        ? '暂无坐标'
        : origin
          ? pretty(p, origin)
          : p.approx
            ? '参考位置'
            : isPoint(p)
              ? '已标记'
              : '暂无坐标'
      const related = p.city
        ? memories().filter((s) => !s.privateOnly && cityName(s.city) === p.city)
        : []
      const station = isPoint(p) && !p.transit && p.city === '贵阳' && nearestStations(p)[0]
      $('#picked').innerHTML =
        `<div class="place-title">${iconArt(p)}<div><small>${esc([p.province, p.city !== p.name ? p.city : '', label].filter(Boolean).join(' · '))}</small><h3>${esc(p.name)}</h3></div>${btn('starPlace', star ? '已收藏' : '收藏', 'bookmark', star ? 'link marked' : 'link')}</div>
     ${p.text ? `<p class="blurb">${esc(p.text.slice(0, 100))}</p>` : '<p class="blurb">轻点地图空白处标记地点，选中地点可拍照或加入路线。</p>'}
     <div class="buttons place-controls">${btn('routeAdd', plan ? '查看路线' : '加到路线', plan ? 'check' : 'plus', 'primary') + btn('goPlace', '导航', 'map-pin') + btn('shootPlace', '拍照', 'camera') + btn('placeMore', '更多', 'more-horizontal')}</div>
     ${station && mode !== 'photos' && mode !== 'transit' ? btn('transit', '附近交通 · ' + esc(station.name) + ' 直线 ' + km(distance(p, station)) + icon('chevron-right', 15), 'ticket', 'link rail-link') : ''}
     ${mode !== 'photos' && related.length ? row('localAlbum', p.city + '的回忆', 'book-open', related.length + ' 段 · ' + cleanDate(related[0])) : ''}`
      listPanel()
      if (selectionOnly) highlightPins()
      else mapLayers()
    }
    function listPanel() {
      const distanceTo = (p) => (isPoint(p) ? distance(origin || base, p) : Infinity)
      const tabs = [
        ['places', '选地点'],
        ['near', '附近'],
        ['stars', '想去'],
        ['route', '路线 ' + spots().length],
        ['photos', '照片'],
      ]
      $('#mapTabs').innerHTML =
        `<div class="switches">${tabs.map(([id, text]) => btn('mapMode', text, '', mode === id ? 'on' : '', id)).join('')}</div>`
      const listing = $('#placesList')
      if (listing.dataset.mode !== mode) listing.scrollTop = 0
      listing.dataset.mode = mode
      if (mode === 'transit') {
        const ref = centerStation || selected
        selectedRows = nearestStations(ref)
        listing.innerHTML =
          `<div class="inline"><h3>距${esc(ref.name)}</h3>${btn('mapMode', '回到景点', 'chevron-left', 'link', 'places')}</div><p class="photo-summary">按直线距离排列，点选车站可导航或加入路线。</p>` +
          selectedRows
            .map((s, i) =>
              btn(
                'viewPlace',
                `<span>${esc(s.name)}<small>${esc(pretty(s, ref))}</small></span>${icon('chevron-right', 16)}`,
                'ticket',
                'mini-place ' + (key(s) === key(selected) ? 'chosen' : ''),
                i,
              ),
            )
            .join('')
        return
      }
      if (mode === 'photos') {
        selectedRows = photoSpots
        const items = atSpot()
        const other = unmarked.filter((s) => s !== focusedPhoto)
        const missing = focusedPhoto && !photoGroup ? [focusedPhoto, ...other] : unmarked
        listing.innerHTML =
          `<div class="inline"><h3>${items.length ? esc(selected.name) + ' · ' + items.length + ' 张' : '照片地图'}</h3>${pending().length ? btn('photoPages', '整理成书', 'book-open', 'link') : ''}</div>` +
          (items.length ? `<div class="map-shots">${grid(items)}</div>` : '') +
          (focusedPhoto
            ? row(
                'attachPoint',
                '将这张照片标到这里',
                'map-pin',
                focusedPhoto.title || cleanDate(focusedPhoto),
                focusedPhoto.id,
              )
            : '') +
          (album.length
            ? `<p class="photo-summary">${photoSpots.length} 处 · 仅显示非私密照片，缺少具体坐标时按城市归组</p>`
            : '<p class="photo-summary">这里会按地点显示非私密照片。选中地图上的地点，拍照或导入一组照片。</p>') +
          photoSpots
            .map((p, i) => {
              const list = groups.get(key(p)).items
              return btn(
                'viewPlace',
                `<img alt="" loading="lazy" class="spot-cover" src="${esc(source(list[0]))}"><span>${esc(p.name)}<small>${esc(cleanDate(list[0]))} · ${list.length} 张${p.isCity ? ' · 城市归组' : ''}</small></span>${icon('chevron-right', 15)}`,
                '',
                'mini-place ' + (key(p) === key(selected) ? 'chosen' : ''),
                i,
              )
            })
            .join('') +
          (missing.length
            ? `<h3>待补地点 · ${missing.length}</h3><div class="map-shots">${grid(missing, 'attachPoint')}</div>`
            : '') +
          row('importFromMap', '导入这里的照片', 'image', selected.name)
        return
      }
      if (mode === 'route') {
        const t = active()
        const arr = spots()
        const segments = arr.slice(1).filter((s, i) => isPoint(s) && isPoint(arr[i])).length
        const total = arr.reduce(
          (sum, p, i) => sum + (i && isPoint(p) && isPoint(arr[i - 1]) ? distance(p, arr[i - 1]) : 0),
          0,
        )
        selectedRows = arr
        listing.innerHTML =
          row('chatRoute', t ? '让 AI 调整这条路线' : '让 AI 安排路线', 'sparkles', '', JSON.stringify([trip, zone || base.city, day])) +
          `<div class="route-select"><select id="tripList" aria-label="选择行程"><option value="">新路线草稿</option>${db.itineraries.map((t) => `<option value="${esc(t.id)}" ${trip === t.id ? 'selected' : ''}>${esc(t.title || t.city)}</option>`).join('')}</select>
       ${t ? `<select id="tripDay" aria-label="选择日期">${t.days.map((_, i) => `<option value="${i}" ${day === i ? 'selected' : ''}>第 ${i + 1} 天</option>`).join('')}</select>` : ''}</div>
       <div class="inline route-total"><small>${arr.length} 站${segments ? ' · 已标注路段直线约 ' + km(total) : ''}</small>${arr.length > 2 && arr.every(isPoint) ? btn('sortRoute', '顺路排序', '', 'link') : ''}</div>` +
          (arr
            .map(
              (p, i) =>
                `<div class="stop-line">${btn('visit', p.done ? icon('check', 16) : i + 1, '', p.done ? 'checked' : '', i, 'aria-label="切换到访状态"') + btn('viewPlace', `<span>${esc(p.name)}<small>${esc([p.time, p.done ? '已到访' : '', isPoint(p) ? pretty(p, origin) : '点此补充坐标'].filter(Boolean).join(' · '))}</small></span>`, '', 'stop-title', i) + (i ? tool('earlierStop', '向前移', 'bring-to-front', i) : '') + tool('forgetStop', '移出路线', 'x', i)}</div>`,
            )
            .join('') ||
            '<p class="route-empty">轻点地图上的地点，再选「加到路线」。在空白处轻点，可标记自定义地点。</p>') +
          `<div class="buttons">${btn('mapMode', '继续选点', 'plus', '', 'places') + (t ? btn('trip', '行程详情', 'ticket', 'primary', trip) : arr.length ? btn('makeTrip', '生成行程', 'ticket', 'primary') : '')}</div>`
        $('#tripList').onchange = (e) => {
          trip = e.target.value
          day = dayNow(active())
          showDay()
        }
        if ($('#tripDay'))
          $('#tripDay').onchange = (e) => {
            day = Number(e.target.value)
            showDay()
          }
        return
      }
      const home = zone || base.city
      const near = mode === 'near'
      const pool = listings()
        .filter((p) => !p.isCity && !p.transit && isPoint(p))
        .sort((a, b) => distanceTo(a) - distanceTo(b))
      const inCity = pool.filter((p) => p.city === home || p.city === base.city)
      selectedRows =
        mode === 'stars'
          ? stored()
          : near
            ? origin
              ? pool.filter((p) => distanceTo(p) <= radius)
              : []
            : inCity.length
              ? inCity
              : pool.filter((p) => distanceTo(p) < 80000).slice(0, 8)
      if (mode === 'places' && !selectedRows.length)
        selectedRows = cities
          .filter((p) => p.province === base.province && p.city !== base.city)
          .sort((a, b) => distanceTo(a) - distanceTo(b))
      const intro = near
        ? `<div class="chips ribbon">${[500, 1000, 3000, 10000].map((d) => btn('nearRadius', km(d), '', d === radius ? 'on' : '', d)).join('')}</div>${origin ? btn('walkGuide', watching ? '停止随行朗读' : '边走边听', 'sound', 'link') : btn('geo', '定位后按距离查看', 'map-pin', 'primary')}`
        : mode === 'stars'
          ? '<h3>想去的地方</h3>'
          : `<div class="inline"><h3>${esc(home)}${inCity.length ? ' · 景点' : ' · 周边'}</h3>${btn('fetchSpots', '在线找景点', 'search', 'link')}</div>`
      listing.innerHTML =
        intro +
        selectedRows
          .map((p, i) =>
            btn(
              'viewPlace',
              `${iconArt(p)}<span>${esc(p.name)}<small>${esc(pretty(p, origin) || (p.isCity ? '城市中心' : p.city))}</small></span>${icon('chevron-right', 15)}`,
              '',
              'mini-place ' + (key(p) === key(selected) ? 'chosen' : ''),
              i,
            ),
          )
          .join('') +
        (selectedRows.length
          ? ''
          : `<p class="route-empty">${mode === 'stars' ? '点地点旁的收藏，在这里安排下一站。' : near && origin ? '这个范围暂无已知景点，可以扩大范围或查询更多。' : near ? '坐标只在本机计算，开启街道图会向地图服务请求当前视野。' : '暂无本地景点。可在线查询，或在地图上点选地点。'}</p>`) +
        (near
          ? row('fetchSpots', '查询' + base.city + '更多景点', 'search')
          : mode === 'places'
            ? row('exploreAt', '规划' + home + '行程', 'sparkles', '告诉 AI 你想怎么玩', home)
            : '')
    }

    function showDay() {
      const places = bounds()
      const city = active()?.city
      if (city) {
        base = allCities(city) || base
        zone = city
      }
      if (places.length) {
        selected = places[0]
        fit(places)
      } else if (city) {
        selected = defaultPick(city)
        fit([selected])
      }
      panel()
    }
    function updateRoute(arr) {
      if (trip) active().days[day].stops = arr
      else db.settings.routeDraft = arr
      save()
      mode = 'route'
      panel()
    }
    function speak(p) {
      if (!window.speechSynthesis) return toast('当前设备不支持朗读')
      speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(p.name + '。' + (p.text || p.address || ''))
      u.lang = 'zh-CN'
      speechSynthesis.speak(u)
    }
    function locate(pos, walking = false) {
      if (!stage.isConnected) return
      const xy = { lat: pos.coords.latitude, lng: pos.coords.longitude }
      if (walking && (!watching || mode !== 'near')) return
      if (walking && previousLocation && distance(previousLocation, xy) < 120) return
      previousLocation = origin = xy
      base = cities.reduce((a, b) => (distance(a, xy) < distance(b, xy) ? a : b))
      zone = base.city
      const nearest = listings()
        .filter((p) => !p.isCity && !p.transit && isPoint(p))
        .sort((a, b) => distance(a, xy) - distance(b, xy))[0]
      if (!walking) {
        selected = nearest && distance(nearest, xy) <= radius ? nearest : base
        mode = 'near'
        m.fitBounds(L.latLng(origin).toBounds(radius * 2), { animate: false })
      }
      if (walking && nearest && distance(nearest, xy) < 500 && key(nearest) !== lastSpoken) {
        lastSpoken = key(nearest)
        speak(nearest)
      }
      panel()
    }
    function matches(q) {
      const needle = normalize(q).toLowerCase().replace('天和潭', '天河潭')
      const options = listings().filter((p) =>
        [p.name, p.city, p.province].some((n) =>
          String(n || '')
            .toLowerCase()
            .includes(needle),
        ),
      )
      options.sort(
        (a, b) =>
          Number(b.name === needle) - Number(a.name === needle) || Number(b.isCity) - Number(a.isCity),
      )
      return options.slice(0, 7)
    }
    const input = $('#whereTo'),
      suggest = $('#matches')
    input.oninput = () => {
      search = input.value.trim()
      suggest.hidden = !search
      if (!search) return
      suggest.innerHTML =
        matches(search)
          .map((p, i) =>
            row('matchPoint', p.name, p.isCity ? 'globe' : 'map-pin', p.isCity ? p.province : p.city, i),
          )
          .join('') +
        row('navigate', '在高德搜索「' + search + '」', 'search', '', search) +
        row('exploreAt', '用这个目的地做攻略', 'sparkles', '', search)
    }
    input.onkeydown = (e) => {
      if (e.key === 'Escape' && !suggest.hidden) {
        e.preventDefault()
        e.stopPropagation()
        suggest.hidden = true
      }
    }
    function custom(latlng) {
      const city = cities.reduce((a, b) => (distance(a, latlng) < distance(b, latlng) ? a : b))
      const nearby = distance(city, latlng) < 65000
      view(() => {
        show(
          '标记地点',
          form(
            'setPin',
            field(
              'name',
              '地点名称',
              search,
              'text',
              'maxlength="40" required placeholder="给这个地点起个名字"',
            ) +
              field('city', '所在城市', nearby ? city.name : '', 'text', 'maxlength="30"') +
              field('text', '备注', '', 'area', 'maxlength="160"') +
              `<p>${latlng.lat.toFixed(5)}，${latlng.lng.toFixed(5)} · 收藏在本机。加入行程后会随行程同步。</p>`,
            '保存地点',
          ),
          'compact',
        )
        actions.setPin = (i, f, v) => {
          const pin = {
            ...v,
            city: normalize(v.city),
            province: allCities(v.city)?.province || '',
            lat: latlng.lat,
            lng: latlng.lng,
          }
          if (!pin.name.trim()) return toast('请填写地点名称')
          db.settings.waypoints = [pin, ...stored()]
          save()
          selected = pin
          if (mode !== 'photos') mode = 'stars'
          zone = pin.city || base.city
          return back()
        }
      })
    }
    Object.assign(actions, {
      mapMode(id) {
        if (id === mode) return
        locationRequest++
        if (mode === 'transit' && id === 'places' && transitReturn) {
          selected = centerStation
          mode = id
          m.setView(transitReturn.center, transitReturn.zoom, { animate: false })
          panel()
          stage.closest('.scroll').scrollTop = transitReturn.scroll
          return
        }
        mode = id
        if (id === 'photos' && photoSpots.length) {
          if (!atSpot().length) selected = photoSpots[0]
          if (photoSpots.some((p) => !m.getBounds().contains(p))) fit(photoSpots)
        }
        if (id === 'route' && bounds().some((p) => !m.getBounds().contains(p))) fit()
        if (id === 'near' && origin)
          m.fitBounds(L.latLng(origin).toBounds(radius * 2), { animate: false })
        panel()
        if (id === 'places') {
          // On narrow screens the tab can sit a whole screen below the map.
          // Reveal it on the explicit return to places, never on a pin tap.
          const scroll = stage.closest('.scroll')
          const hidden = scroll.getBoundingClientRect().top - stage.getBoundingClientRect().top
          if (hidden > 0) scroll.scrollTop -= Math.ceil(hidden) + 8
        }
      },
      transit() {
        centerStation = selected
        transitReturn = { ...camera, scroll: stage.closest('.scroll').scrollTop }
        mode = 'transit'
        fit([selected, ...nearestStations(selected).slice(0, 4)])
        panel()
      },
      markCenter: () => custom(m.getCenter()),
      photoPages: () => compose(pending()),
      importFromMap: () => run('importAt', noteAt(selected)),
      attachPoint(id) {
        const item = album.find((s) => s.id === id)
        const p = selected
        if (!item || !isPoint(p)) return toast('请先在地图上选好地点')
        const loc = noteAt(p)
        const label = [p.province, p.city, p.isCity ? '' : p.name].filter(Boolean).join(' · ')
        confirmAction(
          '为照片标记地点？',
          '将「' +
            (item.title || cleanDate(item)) +
            '」的地点改为 ' +
            label +
            '。地点文字会随照片同步，地图标记仅在本机和备份中保留。' +
            (item.placed && loc.province !== item.province ? '这张照片也会移到新省份的绘本章节。' : ''),
          '确认标记',
          async () => {
            const old = { ...item }
            Object.assign(item, loc)
            try {
              save()
            } catch (e) {
              Object.assign(item, old)
              throw e
            }
            mode = 'photos'
            await back()
            toast('拍摄地已更新')
          },
        )
      },
      centerRoute() {
        fit(
          mode === 'photos' && photoSpots.length ? photoSpots : bounds().length ? bounds() : [selected],
        )
        mapLayers()
      },
      nearRadius(d) {
        if (radius === Number(d)) return
        radius = Number(d)
        if (origin) m.fitBounds(L.latLng(origin).toBounds(radius * 2), { animate: false })
        panel()
      },
      geo: async () => {
        const requestId = ++locationRequest
        try {
          const pos = await new Promise((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              timeout: 9000,
              maximumAge: 30000,
            }),
          )
          if (requestId === locationRequest) locate(pos)
        } catch {
          if (stage.isConnected && requestId === locationRequest)
            toast('定位不可用，可以搜索城市或手动点选地图')
        }
      },
      walkGuide() {
        if (watch != null) {
          stopWalk()
          listPanel()
          return
        }
        if (!navigator.geolocation || !window.speechSynthesis) return toast('当前设备暂不支持随行讲解')
        watching = true
        previousLocation = null
        watch = navigator.geolocation.watchPosition(
          (p) => locate(p, true),
          () => {
            if (stage.isConnected) {
              toast('没有取得位置，随行朗读已暂停')
              if (watch != null) run('walkGuide')
            }
          },
          { enableHighAccuracy: true, maximumAge: 15000 },
        )
        listPanel()
        toast('移动 120 米后更新，朗读 500 米内的景点。离开附近页即停止。')
      },
      matchPoint: (i) => chooseCity(matches(search)[i]),
      findPlace(i, el, v) {
        search = v.query.trim()
        const result = matches(search)
        if (!search) return input.focus()
        if (!result.length) {
          input.oninput()
          return
        }
        chooseCity(result[0])
      },
      viewPlace: (i) => {
        const p = selectedRows[i]
        if (mode === 'route' && !isPoint(p)) return run('pinStop', i)
        if (p.isCity && mode === 'places') chooseCity(p)
        else pick(p)
        if (innerWidth <= 840 && innerHeight > innerWidth) {
          const scroll = stage.closest('.scroll')
          scroll.scrollTop = 0
        }
      },
      pinStop(i) {
        const original = (trip ? route() : spots())[i]
        const center = m.getCenter()
        const options = stored().filter(isPoint)
        view(() => {
          show(
            '标注「' + original.name + '」',
            form(
              'locateStop',
              '<p>可先拖动地图对准地点，再用地图中心。也可选择已收藏的地点，或直接填写经纬度。坐标会保存到行程。</p>' +
                `<label>从哪里取坐标<select id="pointOptions"><option value="">当前地图中心</option>${options.map((p, j) => `<option value="${j}">${esc([p.city, p.name].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>` +
                '<div class="fields">' +
                field(
                  'lat',
                  '纬度',
                  center.lat.toFixed(6),
                  'number',
                  'step="any" min="-84.99" max="84.99" required',
                ) +
                field(
                  'lng',
                  '经度',
                  center.lng.toFixed(6),
                  'number',
                  'step="any" min="-180" max="180" required',
                ) +
                '</div>',
              '保存坐标',
            ),
            'compact',
          )
          const choice = $('#pointOptions')
          choice.onchange = () => {
            const from = options[choice.value] || center
            $('[name=lat]').value = from.lat.toFixed(6)
            $('[name=lng]').value = from.lng.toFixed(6)
          }
          actions.locateStop = async (id, el, v) => {
            const from = options[choice.value]
            const point = { lat: +v.lat, lng: +v.lng }
            if (!isPoint(point)) return toast('请核对经纬度')
            const a = trip ? route() : spots()
            if (a[i] !== original) return toast('路线有变化，请重新选择')
            a[i] = { ...original, ...point, approx: !!from?.approx }
            try {
              save()
            } catch (err) {
              a[i] = original
              throw err
            }
            selected = spots()[i]
            camera = { center: point, zoom: 13 }
            return back()
          }
        })
      },
      starPlace() {
        if (!isPoint(selected)) return toast('请先为地点补充坐标')
        const a = stored(),
          has = a.some((p) => key(p) === key(selected))
        db.settings.waypoints = has ? a.filter((p) => key(p) !== key(selected)) : [selected, ...a]
        save()
        panel()
        toast(has ? '已移出想去清单' : '已收藏到想去清单')
      },
      routeAdd() {
        const list = spots()
        if (list.some((p) => key(p) === key(selected))) return run('mapMode', 'route')
        if (!isPoint(selected)) return toast('请先为地点补充坐标')
        if (list.length >= 50) return toast('每条地图路线最多 50 站')
        updateRoute([...(trip ? route() : list), { ...selected, done: false }])
        toast(
          trip
            ? '已加入「' + (active().title || active().city) + '」第 ' + (day + 1) + ' 天'
            : '已存入本机路线草稿',
        )
      },
      visit(i) {
        const arr = (trip ? route() : spots()).slice()
        arr[i] = { ...arr[i], done: !arr[i].done }
        updateRoute(arr)
      },
      earlierStop(i) {
        const a = (trip ? route() : spots()).slice()
        a.splice(i - 1, 0, ...a.splice(i, 1))
        updateRoute(a)
      },
      forgetStop(i) {
        const a = (trip ? route() : spots()).slice()
        const remove = () => {
          a.splice(i, 1)
          updateRoute(a)
        }
        if (!trip) return remove()
        confirmAction(
          '移出当日路线？',
          '「' + a[i].name + '」会从本机行程中移除。照片和回忆会保留。',
          '移除',
          () => {
            a.splice(i, 1)
            active().days[day].stops = a
            save()
            return back()
          },
        )
      },
      sortRoute() {
        const arr = spots(),
          seq = [0],
          remaining = arr.map((_, i) => i).slice(1)
        while (remaining.length) {
          const p = arr[seq.at(-1)]
          remaining.sort((a, b) => distance(p, arr[a]) - distance(p, arr[b]))
          seq.push(remaining.shift())
        }
        if (seq.every((k, i) => i === k)) return toast('从首站出发，当前已经按最近一站排列')
        const apply = seq.map((i) => (trip ? route() : arr)[i])
        confirmAction(
          '按直线距离重新排列？',
          '保留首站，依次选择最近的一站。未考虑交通、开放时间和预约。将改为 ' +
            apply.map((s) => s.name).join(' → '),
          '应用顺序',
          () => {
            if (trip) active().days[day].stops = apply
            else db.settings.routeDraft = apply
            save()
            return back()
          },
        )
      },
      makeTrip() {
        const a = spots()
        const city = a[0]?.city || base.city
        view(() => {
          show(
            '生成行程',
            form(
              'storeTrip',
              field('title', '行程名称', city + '漫游', 'text', 'required maxlength="54"') +
                field('city', '目的地', city, 'text', 'required maxlength="40"') +
                field('date', '出行日期', today(), 'date', 'required') +
                `<label>游玩天数<select name="span">${Array.from({ length: Math.min(14, a.length) }, (_, i) => `<option value="${i + 1}">${i + 1} 天</option>`).join('')}</select></label><div id="planDays"></div>`,
              '生成行程',
            ),
            'compact',
          )
          const divide = (count) =>
            Array.from({ length: count }, (_, i) => ({
              stops: a.slice(Math.ceil((i * a.length) / count), Math.ceil(((i + 1) * a.length) / count)),
            }))
          const span = $('[name=span]'),
            departure = $('[name=date]')
          span.onchange = () =>
            ($('#planDays').innerHTML = divide(+span.value)
              .map(
                ({ stops }, i) =>
                  `<p>第 ${i + 1} 天 · ${dateLabel(dateAt(departure.value, i))}　${esc(stops.map((s) => s.name).join(' → '))}</p>`,
              )
              .join(''))
          departure.onchange = span.onchange
          span.onchange()
          actions.storeTrip = (id, el, v) => {
            const t = stampDays({
              id: uid(),
              title: v.title,
              city: v.city,
              startDate: v.date,
              createdAt: Date.now(),
              days: divide(+v.span),
              pois: a.filter(isPoint),
            })
            db.itineraries.unshift(t)
            db.settings.routeDraft = []
            save()
            close()
            run('trip', t.id)
          }
        })
      },
      basemap: () => {
        setTiles(!online)
        renderPins()
        if (online) toast('街道图由 OpenStreetMap 提供，按当前视野联网加载')
      },
      goPlace() {
        const p = selected
        if (isPoint(p) && !p.approx && !p.isCity) {
          const point = [p.lng, p.lat].join(',')
          window.open(
            'https://uri.amap.com/navigation?to=' +
              point +
              ',' +
              encodeURIComponent(p.name) +
              '&mode=walk&coordinate=wgs84&callnative=1',
            '_blank',
            'noopener',
          )
        } else run('navigate', [p.isCity ? '' : p.city, p.name].filter(Boolean).join(' '))
      },
      shootPlace: () => run('cameraAt', noteAt(selected)),
      localAlbum: () =>
        view(() =>
          show(
            selected.city + ' · 城市档案',
            grid(memories().filter((s) => !s.privateOnly && cityName(s.city) === selected.city)),
            'wide',
          ),
        ),
      placeMore() {
        const p = selected
        view(() => {
          show(
            p.name,
            (p.text ? `<p>${esc(p.text)}</p>` + row('readPlace', '朗读地点介绍', 'sound') : '') +
              row(
                'chatPlace',
                'AI 讲解这里',
                'sparkles',
                '带上地点问导游',
                JSON.stringify([p.city, p.name]),
              ) +
              row('importPoint', '导入这里的照片', 'image') +
              row('writePoint', '写一段回忆', 'pencil') +
              row('planPlace', '加到其他行程', 'ticket', '', p.name) +
              row('inspirePlan', '让 AI 安排行程', 'sparkles', '', JSON.stringify([p.city, p.name])) +
              row('weatherAt', '查看当地天气', 'sun', '', p.city) +
              row('navigate', '用高德查附近美食', 'map-pin', '', p.city + ' ' + p.name + ' 附近美食'),
            'compact',
          )
          actions.readPlace = () => speak(p)
          actions.importPoint = () => run('importAt', noteAt(p))
          actions.writePoint = () => run('noteFrom', '', noteAt(p))
          cleanup(() => window.speechSynthesis?.cancel())
        })
      },
      async fetchSpots(i, button) {
        const city = base.city
        let result
        try {
          result = await request('/api/ai/explore', { city, interests: ['自然风光', '历史古迹'] })
        } catch (e) {
          if (button.isConnected) toast(e.message + ' 可继续选取本地地点。')
          return
        }
        if (!button.isConnected || base.city !== city) return
        const places = (result.pois || [])
          .map((item) => ({ ...rawPoint(item, city, base.province), approx: true }))
          .filter(isPoint)
        if (!places.length) return toast('没有取得带坐标的景点，请试试探索城市或手动标记')
        live = [...places, ...live.filter((t) => t.city !== city)]
        panel()
        toast('已加载 ' + places.length + ' 个景点，位置仅供参考')
      },
    })
    m.on('movestart', () => {
      locationRequest++
      suggest.hidden = true
    })
    m.on('moveend', () => {
      if (!stage.isConnected) return
      camera = { center: m.getCenter(), zoom: m.getZoom() }
      renderPins()
    })
    m.on('click', (e) => {
      if (!suggest.hidden) {
        suggest.hidden = true
        return
      }
      custom(e.latlng)
    })
    if (camera) m.setView(camera.center, camera.zoom)
    else if (mode === 'photos' && photoGroup) fit([photoGroup.point])
    else if (mode === 'route' && bounds().length) {
      selected = bounds()[0]
      fit()
    } else {
      const nearby = data.filter((p) => p.city === selected.city)
      if (target === selected.name && !selected.isCity) fit([selected])
      else if (nearby.length > 1) fit(nearby)
      else m.setView(selected, selected.isCity ? 7 : 10)
    }
    setTiles(online)
    panel()
  }
  return view(open, !!$('#fieldMap') || (!!$('.atlas #map') && !target))
}
Object.assign(actions, {
  map: () => ($('.atlas [data-resume-route]') ? back() : routeMap()),
  photoRoute: (id) => routeMap('', '', undefined, id),
  routeAt: (name) => routeMap(name),
  tripMap: (id) => routeMap('', id),
  dayMap: (ref) => {
    const [id, i] = JSON.parse(ref)
    return routeMap('', id, i)
  },
})

// Suggestions are scored on-device. Only explicit plan submission contacts the planner.
actions.inspire = (target = '') =>
  view(async function ideas() {
    const intent = current()
    show('为你推荐下一站', '<p>正在整理本机收藏…</p>')
    const { data } = await catalog()
    if (current() !== intent) return
    const theme = db.settings.preferences?.topic
    const list = memories().filter((s) => !s.privateOnly)
    const visited = new Set(list.map((s) => s.place).filter(Boolean))
    const favorite = new Set(
      list
        .filter((s) => s.favorite)
        .map((s) => cityName(s.city))
        .filter(Boolean),
    )
    const stars = (db.settings.waypoints || []).filter((p) => !p.transit)
    const home = cityName(
      target || activeTrip()?.city || db.settings.lastCity || list.find((s) => s.city)?.city,
    )
    const hidden = new Set(db.settings.hiddenSpots || [])
    const tags = {
      自然风光: /瀑布|山|洞|湖|潭|丹霞|林|茶园|花海|公园|银杏/,
      地标建筑: /楼|桥|会址|堂|天眼/,
      历史古迹: /古镇|楼|会址|堂|拐/,
      博物馆: /会址|天眼/,
      美食: /茅台|古镇|茶园/,
      亲子: /公园|花海|天眼|花溪|茶园/,
      非遗: /侗寨|苗寨|古镇/,
      夜游: /甲秀楼|古镇|苗寨|秋月/,
    }
    const points = [...new Map([...data, ...stars].map((p) => [[p.city, p.name].join('/'), p])).values()]
    const rejected = points.filter((p) => hidden.has(key(p)))
    const ranked = points
      .filter((p) => p.city && !visited.has(p.name) && !hidden.has(key(p)))
      .map((p) => {
        const why = []
        let score = 0
        if (stars.some((s) => key(p) === key(s))) {
          score += 7
          why.push('在你的想去清单中')
        }
        if (home && (home === p.city || home === p.province)) {
          score += 5
          why.push('位于' + home)
        }
        if (tags[theme]?.test(p.name)) {
          score += 4
          why.push('符合你选的「' + theme + '」主题')
        }
        if (favorite.has(p.city)) {
          score += 2
          why.push('你收藏过' + p.city + '的照片')
        }
        if (
          list.some((s) => s.province === p.province) &&
          !list.some((s) => cityName(s.city) === p.city)
        ) {
          score++
          why.push('去过' + p.province + '，还没记过' + p.city)
        }
        if (!why.length) why.push(p.city + ' · 编辑选点')
        const category = Object.values(tags).find((re) => re.test(p.name))
        if (category && rejected.some((s) => category.test(s.name))) score -= 3
        return { p, score, reason: why.slice(0, 2).join('，') }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
    show(
      '为你推荐下一站',
      '<p>根据本机的旅行偏好、非私密回忆和想去清单挑选。每次最多展示四个地方。</p>' +
        ranked
          .map(
            ({
              p,
              reason,
            }) => `<article class="idea"><div>${iconArt(p)}<div><h3>${esc(p.name)}</h3><small>${esc(reason)}</small></div></div>
    <div class="buttons">${btn('routeAt', '看地图', 'map', '', p.name) + btn('inspirePlan', '做攻略', 'compass', 'primary', JSON.stringify([p.city, p.name])) + btn('hideIdea', '不感兴趣', '', 'link', key(p))}</div></article>`,
          )
          .join('') +
        (!ranked.length ? '<p>暂时没有匹配的地点。可以调整偏好或在地图上添加想去的地点。</p>' : '') +
        row('preferences', '调整旅行偏好', 'sliders-horizontal', theme || '选择你感兴趣的主题') +
        (hidden.size ? row('resetIdeas', '恢复隐藏的地点', 'refresh-cw', hidden.size + ' 个地点') : ''),
    )
    actions.hideIdea = (id) => {
      hidden.add(id)
      db.settings.hiddenSpots = [...hidden]
      save()
      return ideas()
    }
    actions.resetIdeas = () => {
      delete db.settings.hiddenSpots
      save()
      return ideas()
    }
  })
