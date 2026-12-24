// Only public files belonging to the journal may be cached. Never store API or invitation URLs.
const version = 'sulvji-study-v31'
const root = new URL(self.registration.scope)
const page = new URL('index.html', root).href
const files = [
  'index.html',
  'manifest.webmanifest',
  'idb.js',
  'cutout.js',
  'journal/main.js',
  'journal/calendar.js',
  'journal/review.js',
  'journal/weekend.css',
  'journal/outings.js',
  'journal/weekend.js',
  ...[
    'qingyan',
    'siwawa',
    'changwangmian',
    'drink',
    'miaozhai_day',
    'miaozhai_night',
    'suantangyu',
    'fengyuqiao',
  ].map((n) => 'journal/notes/' + n + '.webp'),
  'journal/online.js',
  'journal/storybook.js',
  'journal/story-model.json',
  'journal/story-art.js',
  'journal/story-paper.js',
  'journal/story-design.js',
  'journal/storybook.css',
  'journal/community.js',
  'journal/community.css',
  'journal/editions.json',
  'journal/map.js',
  'journal/places.js',
  'journal/arrange.js',
  'journal/relief.webp',
  'journal/karst.webp',
  'journal/guiyang.webp',
  'journal/guiyang-osm.json',
  'journal/city-layer.js',
  'journal/pin-layout.js',
  'journal/hangzhou.webp',
  'journal/companion.js',
  'journal/routes.js',
  'journal/sights.json',
  'journal/regions.json',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/leaflet.js',
  'demo/explore.json',
  'demo/guide.json',
  'journal/cartography.js',
  'journal/journey.css',
  'journal/cities.json',
  'map/guizhou_cities.json',
  'map/china_provinces.json',
  ...[
    'xijiang',
    'jiaxiulou',
    'zunyi',
    'huangguoshu',
    'zhaoxing',
    'xiaoqikong',
    'wanfenglin',
    'baili',
    'fanjingshan',
    'tuole',
    'zhijindong',
    'qingyan',
    'chishui',
    'daqikong',
    'ershisi',
    'fast',
    'huaxi',
    'longgong',
    'maotai',
    'qianlingshan',
    'shiqian',
    'shuangrufeng',
    'tianhetan',
    'yuntaishan',
    'zhenyuan',
  ].map((n) => 'map/stickers/' + n + '.webp'),
  ...[
    'mem_01.jpg',
    'mem_02.jpg',
    'mem_03.jpg',
    'mem_04.jpg',
    'mem_05.jpg',
    'mem_06.jpg',
    'formal/qingyan-live.webp',
    'room/art-a.jpg',
  ].map((n) => 'assets/' + n),
  'journal/ui.js',
  'journal/capture.js',
  'journal/trips.js',
  'journal/guide-chat.js',
  'journal/guide-memory.js',
  'journal/booking.js',
  'journal/advisor.js',
  'journal/guide-chat.css',
  'journal/library.js',
  'journal/personal.js',
  'journal/state.js',
  'journal/reader.js',
  'journal/studio.css',
  'journal/pages.css',
  'journal/icons.svg',
  'journal/mark.svg',
  'fonts/lxgw_wenkai.woff2',
  'journal/still.webp',
]
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      await cache.addAll(files.map((file) => new URL(file, root).href))
      await self.skipWaiting()
    })(),
  ),
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key === 'guikesong-shell-v2' || (key.startsWith('sulvji-study-') && key !== version))
          await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (e) => {
  const req = e.request,
    url = new URL(req.url)
  if (
    req.method !== 'GET' ||
    url.origin !== root.origin ||
    !url.pathname.startsWith(root.pathname) ||
    req.headers.has('range')
  )
    return
  const path = url.pathname.slice(root.pathname.length)
  const home = (path === '' || path === 'index.html') && req.mode === 'navigate'
  if (
    !home &&
    (url.search ||
      !(/^(journal|assets|fonts|map|demo|vendor)\//.test(path) || files.includes(path)))
  )
    return
  const key = home ? page : req.url
  e.respondWith(
    (async () => {
      try {
        const res = await fetch(req)
        if (res.status === 200 && !res.redirected && !url.search) {
          const clone = res.clone()
          caches
            .open(version)
            .then((c) => c.put(key, clone))
            .catch(() => {})
        }
        return res
      } catch {
        return (await (await caches.open(version)).match(key)) || Response.error()
      }
    })(),
  )
})
