// Offline schematic. OSM line work is independent of saved routes and of live street tiles.
import { esc } from './ui.js'

export function transport(data) {
  return Object.entries(data.stations).map(([name, [lat, lng]]) => ({
    name,
    lat,
    lng,
    city: '贵阳',
    province: '贵州',
    approx: true,
    transit: true,
    text:
      (name.endsWith('地铁站') ? '地铁站' : '铁路车站') +
      '参考点，出入口、运营时间和班次请以现场信息为准。',
  }))
}
export function cityLayer(m, sketch, data, stations) {
  const group = L.layerGroup()
  const coverage = L.latLngBounds([26.26, 106.395], [26.815, 106.965])
  m.createPane('cityRoads').style.zIndex = '340'
  const renderer = L.canvas({ pane: 'cityRoads', padding: 0.15 })
  const layers = []
  function line(type, min, color, width, opacity, dashArray) {
    const layer = L.polyline(data.lines[type], {
      renderer,
      pane: 'cityRoads',
      interactive: false,
      color,
      opacity,
      weight: width,
      dashArray,
      smoothFactor: 1,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    })
    layers.push({ layer, min, width })
  }
  line('river', 8, '#b6e2dc', 4, 0.94)
  line('river', 8, '#4b9fa7', 2.5, 0.96)
  line('street', 12, '#fffdf0', 1.6, 0.82)
  line('main', 10.5, '#997a55', 3.5, 0.48)
  line('main', 10.5, '#fff9e3', 2.4, 1)
  line('express', 8, '#a4713b', 3.1, 0.65)
  line('express', 8, '#f5c981', 2, 0.99)
  line('metro', 10, '#337263', 2.2, 0.82, '6 3')
  group.addTo(sketch)
  const dots = L.layerGroup(
    stations.map((p) =>
      L.circleMarker(p, {
        radius: 3.5,
        weight: 2,
        fillColor: '#fffcf1',
        fillOpacity: 1,
        color: '#265b4b',
        interactive: false,
        pane: 'cityRoads',
        renderer,
      }),
    ),
  )
  let lastZoom
  function refresh() {
    const z = m.getBounds().intersects(coverage) ? m.getZoom() : 0
    if (z === lastZoom) return
    lastZoom = z
    for (const { layer, min, width } of layers) {
      if (z >= min) {
        const weight = width * Math.min(3, Math.max(0.55, 1 + (z - 12) * 0.32))
        layer.setStyle({ weight })
        if (!group.hasLayer(layer)) group.addLayer(layer)
        layer.bringToFront()
      } else group.removeLayer(layer)
    }
    if (z >= 11.25) {
      group.addLayer(dots)
      dots.eachLayer((l) => l.bringToFront())
    } else group.removeLayer(dots)
  }
  m.on('moveend', refresh)
  return (pins, used) => {
    const z = m.getZoom()
    if (z < 10 || !m.hasLayer(group) || !m.getBounds().intersects(coverage)) return
    const size = m.getSize()
    for (const [name, [type, lat, lng]] of Object.entries(data.labels)) {
      if (z < 12 && type !== 'river' && type !== 'express') continue
      const pt = m.latLngToContainerPoint([lat, lng])
      if (pt.x < 54 || pt.y < 65 || pt.x > size.x - 55 || pt.y > size.y - 54) continue
      if (used.some((t) => Math.abs(t.x - pt.x) < 96 && Math.abs(t.y - pt.y - 22) < 48)) continue
      used.push(pt)
      L.marker([lat, lng], {
        interactive: false,
        keyboard: false,
        zIndexOffset: -700,
        icon: L.divIcon({ iconSize: [100, 20], className: 'street-name ' + type, html: esc(name) }),
      }).addTo(pins)
    }
  }
}
