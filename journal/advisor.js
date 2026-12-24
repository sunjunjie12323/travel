import { request } from './state.js'
import { esc, btn, icon } from './ui.js'
import { fromPlan, offersHTML, reserve, rail } from './booking.js'

let knownCities = {}
request('journal/cities.json')
  .then((cities) => {
    knownCities = cities
  })
  .catch(() => {})

const preference =
  /便宜|省钱|低价|最低|最省|穷游|实惠|适中|性价比|最划算|舒适|舒服|轻松|少折腾|别太早|不想早起|别赶早|高分|评分|好评|口碑|住好|住得|均衡|价格合理|挑一|选一|搭配|最合适|推荐.{0,10}(?:票|酒店|住宿|列车|交通|高铁|路线)/
const travel =
  /高铁|机票|车票|火车|动车|列车|航班|酒店|住宿|民宿|出发|交通|每晚|大床|双床|飞机|查价|预算|晚数|席|不限|早班|返程|班次/
const timing =
  /明天|明早|今天|后天|周末|周[一二三四五六日]|下星期|\d{1,2}[号月日-]|几天|[两一二三四五六七八九十0-9]+[天晚]/
export function shouldAdvise(text, state, shopping) {
  if (
    /讲讲|故事|注意事项|退票|改签|报销|怎么走|怎么去|怎么坐|不查票|不用查|不要查|只排景点|只看报价|只查价|只查票|查看全部|返程|回程|往返|来回/.test(
      text,
    )
  )
    return false
  if (
    /第.{1,3}天|换个景点|加一站|删掉|顺序|打卡|不去.{2,}了|几点开|天气|介绍一下|为什么|谢谢|算了|结束|取消/.test(
      text,
    )
  )
    return false
  const pending = state.advice?.question
  if (
    state.advice &&
    /重新推荐|重排|住好点|更好一点|省一点|换一家|换一趟|改去|推荐别的|早起|早出发|点后|早一点|晚一点/.test(
      text,
    )
  )
    return true
  if (/(?:明天|后天|今天|周末|从).{0,8}去[一-鿿]{2,6}/.test(text)) return true
  if (pending && text.length <= 90) return true
  const plan =
    /规划|安排行程|想去|打算去|我去|帮我选|帮我挑|推荐一套|带爸妈|去哪玩|玩[几一二三四五六七八九十两0-9]天|日游|自由行|出游|旅游|旅行|行程|^去[一-鿿]{2,6}$/.test(
      text,
    )
  if (Object.hasOwn(knownCities, text.replace(/市?[。！]?$/, ''))) return true
  if (preference.test(text)) return true
  if (plan && (travel.test(text) || timing.test(text) || /想去|打算去|去|安排|规划/.test(text)))
    return true
  return !!(
    state.advice &&
    (shopping ||
      travel.test(text) ||
      timing.test(text) ||
      /改到|换成|晚点|早一点|不赶|再选|换一家|换一趟/.test(text))
  )
}

const styleLabels = {
  cheap: '省钱',
  balanced: '均衡',
  comfortable: '舒适',
  rated: '口碑与价格',
  fast: '用时短',
}
const money = (n) => (n ? '¥' + n : '待核价')
const time = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(-2))
const clock = (m) =>
  String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
const eta = (ride) => time(ride.arrive) + (ride.kind === 'flight' ? 120 : 90)
const label = (q) =>
  [q.origin && !q.stayOnly ? q.origin + ' → ' + q.city : q.city, q.daysCount + ' 天']
    .filter(Boolean)
    .join(' · ')
const sameCity = (a, b) => a?.replace(/市$/, '') === b?.replace(/市$/, '')
export function advisorQuery(state, prefs) {
  const p = state.draft
  return (
    state.advice?.query ||
    state.shopping?.query || {
      ...fromPlan(p, prefs.from),
      maxPrice: p?.maxPrice || prefs.price || 0,
      daysCount: p?.days?.length,
      travelStyle:
        p?.suggestion?.travelStyle ||
        prefs.travelStyle ||
        (prefs.pace === '轻松慢游' ? 'comfortable' : 'balanced'),
      stayStyle: p?.suggestion?.stayStyle || prefs.stayStyle || 'balanced',
      kinds: p?.suggestion?.kinds || prefs.kinds,
      fast: prefs.fast,
      after: prefs.after,
    }
  )
}
export async function recommend(state, message, prefs, signal, explicit) {
  const query = explicit || advisorQuery(state, prefs)
  const data = await request(
    '/api/ai/offers',
    {
      advise: true,
      message,
      query,
      previousRide: state.advice?.advice?.ride?.name,
      previousStay: state.advice?.advice?.stay?.name,
    },
    signal,
  )
  const q = data.query
  if (data.question) return { ...data, answer: data.question }
  if (!data.advice) throw Error('服务正在更新，请稍后重试。')
  const { ride, stay, nights } = data.advice
  const tab = ride?.kind || (stay ? 'hotel' : q.kinds[0])
  const result = { ...data, tab, sort: 'price', count: 3 }
  const failed = Object.values(data.groups).filter((g) => g.unavailable)
  result.restricted = failed.some((g) => g.restricted)
  if (failed.length && !ride && !stay) {
    result.unavailable = true
    result.answer =
      '实时价格暂不可用。' +
      (q.stayOnly ? '先按你的要求定选房条件。' : '先看游览安排，班次确认后再对齐时间。')
    return result
  }
  const old = state.advice?.advice
  const answer = []
  if (ride) {
    const delta =
      old?.ride &&
      state.advice.query.city === q.city &&
      state.advice.query.origin === q.origin &&
      state.advice.query.date === q.date
        ? ride.price - old.ride.price
        : 0
    if (delta)
      answer.push(
        `这次选 ${ride.name}，比上次${delta > 0 ? '多花' : '省下'} ${money(Number(Math.abs(delta).toFixed(2)))}。`,
      )
    if (ride.days)
      answer.push(
        `${ride.name} 要在路上过夜，${nights ? '住宿从抵达日算起' : '到达当天已是最后一天'}。`,
      )
    else if (eta(ride) >= 17 * 60)
      answer.push('到得偏晚，第一晚先安顿下来，把需要细逛的地方放到白天。')
    else
      answer.push(
        `坐 ${ride.name}，给出站和进城留${ride.kind === 'flight' ? '两小时' : '一个半小时'}，预计 ${clock(eta(ride))} 后开始玩。`,
      )
  } else if (!q.stayOnly)
    answer.push(
      data.groups.train?.unavailable || data.groups.flight?.unavailable
        ? '部分交通报价暂时不可用。'
        : '暂时没找到符合条件的直达票。可以换个出发时段，或放宽票价上限。',
    )
  if (stay && !ride)
    answer.push(`住宿先选 ${stay.name}，${stay.area || stay.star || '可在房型页核对位置'}。`)
  if (!stay && nights && q.kinds.includes('hotel'))
    answer.push(data.groups.hotel?.error || '暂时没找到合适的住宿，可以调整预算或地标。')
  result.answer = answer.join('')
  return result
}

export function itineraryPrompt(result, original) {
  const q = result.query
  return [
    `请规划${q.city}游玩${q.daysCount}天。`,
    `用户原话「${original.slice(0, 1040)}」。`,
    '按已确认条件规划，优先满足本次要求。没拿到交通报价时，考虑两地距离，为首日赶路预留时间。',
  ].join('')
}

// Keep booking links, photos, account information and the unselected offers out of model context.
export function adviceContext(result, base, explain) {
  const { query: q, advice: a } = result
  const selected = a ? snapshot(result) : {}
  return {
    ...selected,
    city: q.city,
    origin: q.origin,
    date: q.date,
    daysCount: q.daysCount,
    kinds: q.kinds,
    travelStyle: q.travelStyle,
    stayStyle: q.stayStyle,
    after: q.after,
    period: q.period,
    fast: q.fast,
    area: q.area,
    ticketMax: q.ticketMax,
    maxPrice: q.maxPrice,
    minRating: q.minRating,
    stayOnly: q.stayOnly,
    explain,
    question: result.question,
    availability: { transport: !!a?.ride, stay: !!a?.stay },
    stops: sameCity(base?.city, q.city)
      ? base?.days
          .slice(0, 7)
          .map((d) => d.stops.slice(0, 4).map((s) => s.name.slice(0, 18)))
          .flat()
          .slice(0, 18)
      : undefined,
  }
}

const operational = /[GCDKZTV]\d{2,5}|[A-Z0-9]{2}\d{3,4}航班|[¥￥]\s*\d|\d+\s*元/
const guided = /机场$|火车站$|[东西南北]站$|酒店$|宾馆$|车站$|^.{1,4}站$/
export function cleanDraft(plan, q) {
  const days = Array.from({ length: q.daysCount }, (_, i) => {
    const d = plan?.days?.find((x) => x.day === i + 1)
    return {
      theme: operational.test(d?.theme || '') ? '' : d?.theme || '',
      stops: (d?.stops || [])
        .filter((s) => !guided.test(s.name) && !operational.test(s.name))
        .map((s) => ({ ...s, note: operational.test(s.note) ? '' : s.note })),
    }
  })
  return {
    title: q.city + ' · ' + q.daysCount + ' 日游',
    city: q.city,
    origin: q.origin,
    startDate: q.date,
    maxPrice: q.maxPrice || '',
    budget: plan?.budget || '',
    days,
  }
}
export function needsPlan(state, r, text) {
  if (!r.query.city || (r.query.stayOnly && !r.query.localTour) || !r.query.daysCount) return false
  const p = state.draft
  if (p?.days.some((d) => d.stops.some((s) => s.done))) return false
  return (
    !p ||
    !sameCity(p.city, r.query.city) ||
    !p.days.some((d) => d.stops.length) ||
    (!state.id && p.days.length !== r.query.daysCount) ||
    (!state.id &&
      !state.protected &&
      state.advice?.question &&
      !r.question &&
      !state.advice.query.origin &&
      !!r.query.origin) ||
    (!state.id && /重新规划|重排|必去|想看|想逛|想吃|加上|慢一点|不赶路|轻松点/.test(text))
  )
}

function snapshot(r) {
  const { ride, stay, nights, checkin } = r.advice
  const q = r.query
  return {
    origin: q.origin,
    city: q.city,
    date: q.date,
    travelStyle: q.travelStyle,
    stayStyle: q.stayStyle,
    kinds: q.kinds,
    nights,
    checkin,
    checkedAt: r.checkedAt,
    ride: ride && {
      name: ride.name,
      start: ride.start,
      end: ride.end,
      depart: ride.depart,
      arrive: ride.arrive,
      days: ride.days,
      price: ride.price,
      seat: ride.seat,
    },
    stay: stay && { name: stay.name, price: stay.price, area: stay.area, rating: stay.rating },
  }
}
export function fitArrival(base, result, protect) {
  const p = structuredClone(base)
  const q = result.query
  if (q.city !== p.city && !sameCity(q.city, p.city)) return p
  if (q.origin) p.origin = q.origin
  if (q.date) p.startDate = q.date
  p.maxPrice = q.maxPrice || ''
  if (!result.advice) return p
  const { ride, stay } = result.advice
  const transport = !ride && !q.stayOnly && result.choice?.transport
  const lodging = !stay && q.kinds.includes('hotel') && result.advice.nights && result.choice?.stay
  if (ride || stay || transport || lodging)
    p.suggestion = { ...snapshot(result), transport: transport || '', lodging: lodging || '' }
  else p.suggestion = undefined
  if (!ride) return p
  const start = eta(ride)
  const conflicts = []
  if (protect || p.days.some((d) => d.stops.some((s) => s.done))) {
    for (const [i, d] of p.days.entries()) {
      for (const s of d.stops) {
        if (!s.done && (i < ride.days || (i === ride.days && s.time && time(s.time) < start)))
          conflicts.push(s.name)
      }
    }
    if (conflicts.length)
      result.conflict =
        '抵达时间与「' +
        conflicts.slice(0, 2).join('、') +
        '」冲突。原安排已保留，可以换早一班或自定义时间。'
    return p
  }
  const displaced = []
  for (const [i, d] of p.days.entries()) {
    if (i > ride.days) break
    const stops = d.stops
    d.stops = []
    let cursor = i < ride.days ? 1440 : Math.max(540, Math.ceil(start / 15) * 15)
    for (const s of stops) {
      const at = Math.max(cursor, s.time ? time(s.time) : 0)
      if (at >= 17 * 60 || (at >= 16 * 60 && /馆|故宫|寺|园$/.test(s.name))) {
        displaced.push(s)
      } else {
        d.stops.push({ ...s, time: clock(at) })
        cursor = at + 150
      }
    }
    if (!d.stops.length)
      d.theme = i < ride.days ? '在路上' : stay ? '抵达后入住，附近吃晚饭' : '抵达后自由休息'
  }
  // Make space for displaced visits on later days.
  for (const d of p.days.slice(ride.days + 1)) {
    if (!displaced.length) break
    const count = Math.min(
      displaced.length,
      Math.max(0, (q.travelStyle === 'comfortable' ? 2 : 3) - d.stops.length),
    )
    if (!count) continue
    d.stops.unshift(...displaced.splice(0, count))
    d.stops.forEach((s, i) => (s.time = clock(570 + i * 180)))
  }
  if (displaced.length) result.extra = displaced.map((s) => s.name)
  return p
}

export function savedAdvice(p) {
  const s = p.suggestion
  if (!s || !sameCity(s.city, p.city) || p.startDate !== s.date || p.origin !== s.origin) return ''
  const { ride, stay } = s
  const lines = [
    ride &&
      [
        ride.name,
        ride.start,
        ride.depart + ' → ' + ride.arrive + (ride.days ? ' +' + ride.days + '天' : ''),
        ride.end,
        ride.seat,
        money(ride.price),
      ]
        .filter(Boolean)
        .join(' · '),
    !ride && s.transport && '交通建议 · ' + s.transport,
    !stay && s.lodging && '住宿建议 · ' + s.lodging,
    stay &&
      [s.checkin + ' 入住', s.nights + ' 晚', stay.name, money(stay.price) + ' 起'].join(' · '),
  ].filter(Boolean)
  return `<aside class="saved-advice"><b>出行建议 · 未预订</b>${lines.map((s) => `<p>${esc(s)}</p>`).join('')}<small>${ride || stay ? esc(s.checkedAt?.slice(0, 10)) + ' 查价，出行前请重查' : '尚未核价，请在平台确认班次和房价'}</small></aside>`
}
const stamp = (iso) =>
  new Date(iso).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
function overview(p, ride, stay) {
  if (!p) return ''
  return `<div class="advice-days">${p.days
    .map((d, i) => {
      const labels = d.stops.map((s) => s.name)
      if (ride && i === 0) labels.unshift(ride.depart + ' ' + ride.name + ' 出发')
      if (ride && i === ride.days) labels.splice(ride.days ? 0 : 1, 0, ride.arrive + ' 抵达')
      if (stay && i === (ride?.days || 0)) labels.push('入住休息')
      return btn(
        'chatDay',
        `<time>第 ${i + 1} 天</time><span>${esc(labels.join(' → ') || d.theme || '自由活动')}</span>${icon('chevron-right', 15)}`,
        '',
        'advice-day',
        i,
      )
    })
    .join('')}</div>`
}
function fallbackAdvice(r, p) {
  const q = r.query
  const options = []
  const where =
    q.area ||
    (sameCity(p?.city, q.city) && (p?.days[1]?.stops[0]?.name || p?.days[0]?.stops[0]?.name))
  if (!r.advice.ride && !q.stayOnly) {
    const mode = q.kinds.includes('train')
      ? q.kinds.includes('flight')
        ? '列车和航班'
        : '列车'
      : '航班'
    const tip =
      q.travelStyle === 'cheap'
        ? '先按票价从低到高选，再核对跨夜和接驳开销。'
        : q.travelStyle === 'fast'
          ? '先比较直达用时，再计入进出站和接驳。'
          : q.travelStyle === 'comfortable'
            ? '避开红眼航班和长途硬座，优先白天直达。'
            : '优先白天出发、傍晚前抵达，少占用第一晚。'
    options.push(
      `<p><b>${mode} · ${styleLabels[q.travelStyle]}</b>${q.after ? esc(q.after) + ' 点以后出发。' : ''}${q.ticketMax ? '票价上限 ' + money(q.ticketMax) + '。' : ''}${esc(r.choice?.transport || tip)}</p>`,
    )
  }
  if (q.kinds.includes('hotel') && !r.advice.stay && r.advice.nights) {
    const tip =
      q.stayStyle === 'cheap'
        ? '比较整晚房价，避开钟点房和单个床位。'
        : q.stayStyle === 'comfortable'
          ? '优先安静的独立客房，核对隔音和床型。'
          : '先看近期住客对卫生和隔音的评价，再比较同房型价格。'
    options.push(
      `<p><b>${r.choice?.stay ? '住宿 · ' + styleLabels[q.stayStyle] : '住在' + esc(where ? where + '附近' : q.city + '交通方便的街区')}</b>${q.maxPrice ? '每晚不超过 ' + money(q.maxPrice) + '。' : ''}${q.minRating ? '只看可核实达到 ' + q.minRating + ' 分的酒店。' : ''}${esc(r.choice?.stay || tip)}</p>`,
    )
  }
  const links = [
    !r.advice.ride && q.kinds.includes('train') ? reserve(rail, '12306 核票') : '',
    (!r.advice.stay && q.kinds.includes('hotel') && r.advice.nights) ||
    (!r.advice.ride && q.kinds.includes('flight'))
      ? reserve('https://www.fliggy.com/', '飞猪核价')
      : '',
    btn('copyCriteria', '复制条件', '', 'link'),
  ].join('')
  return options.length
    ? `<div class="no-quotes"><small>挑选建议 · 尚未核价</small>${options.join('')}<div class="pick-links">${links}</div>${btn('compareQuotes', '把查到的价格交给导游比较', 'sliders-horizontal', 'compare-quotes')}</div>`
    : ''
}
export function adviceHTML(r, p) {
  const q = r.query
  const heading = `<div class="advice-heading"><b>${esc(label(q))}</b>${q.date ? `<span>${esc(q.date)} ${q.stayOnly ? '入住' : '出发'}</span>` : ''}</div>`
  if (r.question)
    return `<section class="advice pending-advice">${heading}<div class="advisor-chips">${!q.date ? ['明天', '后天', '下周六'].map((t) => btn('askAdvisor', t, '', '', t)).join('') : ''}${btn('offerEdit', '补充条件', 'pencil', 'link')}</div></section>`
  const { ride, stay, nights, checkin } = r.advice
  const rides = ride
    ? `<div class="pick">
  <div class="pick-label">${icon('ticket', 17)} 去程 · ${styleLabels[q.travelStyle]} <strong>${money(ride.price)}</strong></div>
  <b>${esc([ride.name, ride.seat].filter(Boolean).join(' · '))}</b>
  <div class="pick-times"><div>${esc(ride.depart)}<small>${esc(ride.start)}</small></div><span>→</span><div>${esc(ride.arrive)}${ride.days ? `<sup>+${ride.days}</sup>` : ''}<small>${esc(ride.end)}</small></div></div>
  <p>${esc(ride.why)}${r.choice?.transport ? ' ' + esc(r.choice.transport) : ''}</p>
  <div class="pick-links">${ride.kind === 'train' ? reserve(rail, '12306 核票') : reserve(ride.url, '飞猪看机票')}</div></div>`
    : ''
  const room = stay
    ? `<div class="pick">
  <div class="pick-label">${icon('moon', 16)} 住宿 · ${styleLabels[q.stayStyle]} <strong>${money(stay.price)} 起</strong></div>
  <div class="pick-room">${/^https:\/\/img\.alicdn\.com\//.test(stay.picture) ? `<img alt="" referrerpolicy="no-referrer" src="${esc(stay.picture)}">` : ''}<div><b>${esc(stay.name)}</b><small>${esc([checkin.slice(5) + ' 入住', nights + ' 晚', stay.area || stay.address].filter(Boolean).join(' · '))}</small></div></div>
  <p>${esc(stay.why)}${r.choice?.stay ? ' ' + esc(r.choice.stay) : ''}</p><div class="pick-links">${reserve(stay.url, '飞猪看房型')}</div></div>`
    : ''
  const nudges = [
    ['再省一点', '尽量省钱'],
    [
      stay && q.stayStyle === 'comfortable' ? '换一家' : '住得更好',
      stay && q.stayStyle === 'comfortable' ? '换一家酒店' : '酒店更舒适一些',
    ],
    ['不赶早班', '不想早起，九点后出发'],
    [
      stay && q.stayStyle === 'rated' ? '换一家' : '看重口碑',
      stay && q.stayStyle === 'rated' ? '换一家酒店' : '酒店评分好又不贵',
    ],
  ]
  return `<section class="advice">${heading}${(!q.stayOnly || q.localTour) && sameCity(p?.city, q.city) ? overview(p, ride, stay) : ''}${rides}${room}${fallbackAdvice(r, p)}
 ${r.conflict ? `<p class="pick-alert">${esc(r.conflict)}</p>` : ''}
 ${r.extra?.length ? `<p class="pick-alert">到达当天时间不够，${esc(r.extra.join('、'))}留作备选。</p>` : ''}
 <div class="advisor-chips">${nudges
   .filter((_, i) => (q.stayOnly ? i !== 2 : q.kinds.includes('hotel') || i === 0 || i === 2))
   .map(([t, m]) => btn('askAdvisor', t, '', '', m))
   .join('')}</div>
 ${r.restricted ? '<details class="quote-status"><summary>部分实时价格暂不可用</summary>飞猪风控限制了本次查价。服务已暂停新请求 20 分钟，期间可以继续规划，票价和房价请到平台核实。</details>' : ''}
 <small class="pick-origin">${r.unavailable ? '本次没有可用报价。' : '飞猪 · ' + esc(stamp(r.checkedAt)) + ' 查询。'} ${stay ? '房价单位与房态以平台为准，符合条件的酒店预订可能带来佣金。' : ''}${ride ? '余票和含税价请在预订前核对。' : ''}</small>
 <div class="advice-more">${ride || stay ? btn('showChoices', '查看备选', 'sliders-horizontal', 'link') : btn('offerEdit', '修改条件', 'pencil', 'link')}${btn('askAdvisor', '重新推荐', 'refresh-cw', 'link', '按相同条件重新推荐')}</div></section>`
}
export function criteriaText(r) {
  const q = r.query
  return [
    q.date,
    q.stayOnly ? q.city : q.origin + ' → ' + q.city,
    !q.stayOnly &&
      [
        q.kinds.includes('train') ? (q.fast ? '高铁动车' : '列车') : '',
        q.kinds.includes('flight') ? '航班' : '',
      ]
        .filter(Boolean)
        .join('或'),
    !q.stayOnly && styleLabels[q.travelStyle],
    q.after && q.after + '点后出发',
    q.period,
    q.seat,
    q.cabin,
    q.ticketMax && '票价不超过' + q.ticketMax + '元',
    q.kinds.includes('hotel') &&
      r.advice.nights &&
      [
        q.city + '酒店',
        q.area,
        q.bed,
        r.advice.checkin + '入住',
        r.advice.nights + '晚',
        styleLabels[q.stayStyle],
        q.maxPrice && '每晚不超过' + q.maxPrice + '元',
        q.minRating && '评分至少' + q.minRating,
      ]
        .filter(Boolean)
        .join(' '),
  ]
    .filter(Boolean)
    .join(' · ')
}
export function choicesHTML(r) {
  const q = { ...r.query, nights: r.advice.nights }
  const note = r.advice.checkin !== q.date ? '抵达后从 ' + r.advice.checkin + ' 入住。' : ''
  return (
    `<p>${esc(note)}仅展示这次符合条件的备选。可返回对话告诉我想改什么。</p>` +
    offersHTML({ ...r, query: q })
  )
}
