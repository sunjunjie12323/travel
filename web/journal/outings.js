// Curated local outings. The editable numbers are planning examples, never vendor offers.
export const places = [
  {
    city: '贵阳',
    title: '走到石板路发亮',
    area: '青岩古镇',
    cover: 'qingyan',
    brief: '早饭后去古镇，在巷子里慢慢走。',
    art: 'qingyan',
    entry: 10,
    ride: 12,
    preface: '从一小圈红油，走进一座石头城。伸手摸摸看，石头上还留着谁的脚步？',
    stops: [
      [
        '花溪 · 早餐',
        'changwangmian',
        45,
        14,
        '一碗红油',
        '筷子一挑，红油散开。脆哨咔嚓响了一声，早晨就从这一声里钻出来了。',
        '先听见，再尝到',
      ],
      [
        '青岩古镇',
        'qingyan',
        155,
        0,
        '石头上的河',
        '转过街角，沿着一条亮线走。它不流动，是一双双鞋把青石板磨成了河。',
        '屋檐把巷子剪窄了',
      ],
      [
        '古镇午餐',
        'siwawa',
        55,
        25,
        '卷一条小巷',
        '把脆生生的菜丝放进薄饼，左右一折。原来，弯弯的小巷也可以带走。',
        '把路折小一点',
      ],
      [
        '街角小憩',
        'drink',
        45,
        18,
        '最后一圈',
        '杯底在桌上留了一个小圆圈。我把第一碗面的红油也想起来了。',
        '圆圈慢慢淡了',
      ],
    ],
  },
  {
    city: '黔东南',
    title: '等一盏灯醒来',
    area: '西江千户苗寨',
    cover: 'miaozhai_night',
    brief: '从山坡到河边，找一扇先亮起的窗。',
    art: 'xijiang',
    entry: 90,
    ride: 30,
    preface: '山坡上有多少扇窗？从天还亮的时候开始数，数到第一盏灯亮起来。',
    stops: [
      [
        '西江千户苗寨',
        'miaozhai_day',
        75,
        0,
        '屋顶挨屋顶',
        '数到第七片屋顶，一团雾伸手一擦。得，再从第一片数起吧。',
        '藏起来的第八片',
      ],
      [
        '寨内河畔',
        'fengyuqiao',
        55,
        0,
        '桥底下',
        '桥在水面上走了一遍，又在水面下走了一遍。这回不用数，恰好是两座。',
        '一座交给水',
      ],
      [
        '寨内晚餐',
        'suantangyu',
        70,
        38,
        '一锅晚霞',
        '酸汤咕嘟咕嘟。那点橙红在锅里翻了个身，从哪儿借来的晚霞呢？',
        '热气往上跑',
      ],
      [
        '观景台',
        'miaozhai_night',
        65,
        0,
        '不数了',
        '一盏灯醒来，旁边一盏也醒来。好吧，不数了，让它们陪山慢慢睡。',
        '留一扇窗给明天',
      ],
    ],
  },
]
export const minutes = (v) => {
  const [h, m] = v.split(':').map(Number)
  return h * 60 + m
}
export function clock(n) {
  const v = ((n % 1440) + 1440) % 1440
  return [Math.floor(v / 60), v % 60].map((i) => String(i).padStart(2, '0')).join(':')
}
export function schedule(options) {
  const place = places[options.which]
  const { ride, entry, food, extra, budget, start, by, buffer, short } = options
  const base = minutes(start)
  const times = []
  let t = base
  for (const [i, s] of place.stops.entries()) {
    if (i === 3 && short) continue
    const transit = i === 1 && !options.which ? 55 : 15
    if (i) t += transit
    times.push({ name: s[0], time: clock(t), duration: s[2], transfer: i ? transit : 0 })
    t += s[2]
  }
  const cost = ride + entry + food + (short ? 0 : extra)
  return {
    times,
    cost,
    remaining: budget - cost,
    leave: t,
    arrival: t + buffer,
    slack: minutes(by) - buffer - t,
  }
}
export const sample = (which = 0) => {
  const p = places[which]
  return {
    which,
    ride: p.ride,
    entry: p.entry,
    food: p.stops[0][3] + p.stops[2][3],
    extra: p.stops[3][3],
    budget: which ? 180 : 90,
    buffer: 60,
    short: false,
    start: which ? '13:00' : '09:00',
    by: which ? '21:00' : '17:00',
  }
}
export const keyOf = (s) =>
  String(s || '')
    .trim()
    .replace(/[\s·]/g, '')
    .replace(/(省|市|县)$/, '')
export function pairPhotos(trip, photos, dayOf) {
  const city = keyOf(trip.city)
  const dated = new Map()
  trip.days.forEach((day, i) => {
    const date = dayOf(trip.startDate, i)
    if (date) dated.set(date, day)
  })
  const found = []
  for (const p of photos) {
    const d = dated.get(p.date)
    if (!d || p.privateOnly || p.builtin || p.text || !(p.photo || p.frame)) continue
    const area = keyOf(p.city || p.province)
    const label = keyOf(p.place)
    if (city && p.city && area && !city.includes(area) && !area.includes(city)) continue
    const match = d.stops?.find((s) => {
      const name = keyOf(s.name)
      return name.length > 1 && label.length > 1 && (label.includes(name) || name.includes(label))
    })
    if (!match && (!city || !area || (!area.includes(city) && !city.includes(area)))) continue
    found.push({ photo: p, spot: match?.name || '', confirmed: !!match })
  }
  return found
}
