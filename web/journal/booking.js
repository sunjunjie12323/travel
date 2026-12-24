import { today } from './calendar.js'
import { request } from './state.js'
import { $, actions, btn, esc, field, icon, view, show, back, toast, form } from './ui.js'

const names = { train: '列车', flight: '机票', hotel: '酒店' }
const criteria =
  /高铁|火车|列车|动车|铁路|车票|车次|机票|飞机(?!场)|航班|酒店|民宿|住宿|宾馆|客栈|订房|入住|大床|双床|12306|余票|票价|硬卧|软卧|直飞|经济舱|商务舱|头等舱/
const date = /今[天早晚]|明[天早晚]|后天|(?:星期|周)[一二三四五六日天末]|[0-9]+[年月日号./-]/
const edit =
  /安排行程|规划|做.{0,3}路线|改.{0,3}行程|第.{1,3}天|打卡|讲讲|介绍一下|怎么玩|景点推荐|退票规则|怎么退|报销|行李规定|注意事项/
export function wantsOffers(message, state) {
  if (
    /不用查|不要查|别查|不需要查|退改|退票|怎么退|改签|报销|值机|行李规定|怎么坐|怎么走|怎么去|怎么到|导航到|不查票/.test(
      message,
    )
  )
    return false
  if (
    edit.test(message) &&
    !/(查|搜|比价|多少钱|预订|余票|推荐.{0,5}(酒店|民宿|住宿|航班|车次))/.test(message)
  )
    return false
  if (
    criteria.test(message) ||
    /(?:查|搜|订|买).{0,10}(?:交通|票务|房价|余房)|[一-鿿]飞(?!猪|机场)往?[一-鿿]/.test(message)
  )
    return true
  if (!state.shopping) return false
  if (
    edit.test(message) ||
    /讲解|故事|结束|算了|取消|谢谢|天气|美食|有什么好吃|推荐.{0,3}景/.test(message)
  )
    return false
  return (
    (state.shopping.question && message.length <= 40) ||
    date.test(message) ||
    /便宜|价格|几晚|每晚|[0-9一二三四五六七八九两]+晚|以内|以下|早上|下午|上午|晚上|出发|换到|改成|返程|回程|重查|只看|不限|附近|最早|最快|二等座|一等座|商务座/.test(
      message,
    )
  )
}
export function fromPlan(p, from) {
  return {
    origin: p?.origin || from || '',
    city: p?.city || '',
    date: p?.startDate >= today() ? p.startDate : '',
    maxPrice: p?.maxPrice || 0,
    nights: Math.max(1, (p?.days?.length || 2) - 1),
  }
}
const money = (n) => (n ? '¥' + n : '待核价')
const caption = (q) =>
  (q.origin && q.kinds.some((k) => k !== 'hotel') ? q.origin + ' → ' : '') +
  (q.city || '目的地待定')
const details = (q) =>
  [
    q.date || '日期待定',
    q.period && q.kinds.some((k) => k !== 'hotel') ? q.period + '出发' : '',
    q.kinds.includes('train') && q.fast ? '高铁 / 动车' : '',
    q.kinds.includes('train') ? q.seat : '',
    q.kinds.includes('flight') ? q.cabin : '',
    q.kinds.includes('hotel')
      ? [q.property, q.bed, '住 ' + q.nights + ' 晚'].filter(Boolean).join(' · ')
      : '',
    q.kinds.includes('hotel') && q.maxPrice ? '住宿 ≤ ¥' + q.maxPrice : '',
    q.kinds.includes('hotel') && q.area ? q.area + '附近' : '',
    q.kinds.some((k) => k !== 'hotel') && q.ticketMax ? '票价 ≤ ¥' + q.ticketMax : '',
  ]
    .filter(Boolean)
    .join(' · ')
export async function lookup(message, query, signal) {
  const {
    question,
    query: q,
    groups,
    checkedAt,
    source,
  } = await request('/api/ai/offers', { message, query }, signal)
  if (question) return { question, query: q, answer: question }
  const kinds = q.kinds
  const tab = kinds.find((k) => groups[k].items.length) || kinds[0]
  const min = (k) => groups[k]?.items[0]?.price
  const a = min('train'),
    b = min('flight')
  const answer = []
  if (a && b) {
    const diff = Number(Math.abs(a - b).toFixed(2))
    answer.push(
      '这次查到的直达报价里，' +
        (diff ? (a < b ? '列车' : '机票') + '便宜 ¥' + diff : '两种票价相同') +
        '。机票税费和机场接驳要另外核对。',
    )
  } else if (groups[tab].items.length) {
    const n = groups[tab].items.length
    answer.push(
      '查到 ' +
        n +
        (tab === 'hotel' ? ' 家酒店' : tab === 'flight' ? ' 个直达航班' : ' 趟直达列车') +
        '，可以继续调整条件。',
    )
  } else if (kinds.some((k) => groups[k].restricted))
    answer.push('实时价格暂不可用，已暂停向飞猪查询。你可以到平台核实，或让我先规划游览路线。')
  else if (kinds.every((k) => groups[k].error))
    answer.push('暂时没能连上报价服务，稍后可以点重查。')
  else answer.push('这次没有拿到匹配的报价。可以换一天、放宽条件或重新查询。')
  if (min('hotel') && tab !== 'hotel') answer.push('酒店报价从 ' + money(min('hotel')) + ' 起。')
  return {
    answer: answer.join(''),
    query: q,
    groups,
    checkedAt,
    source,
    tab,
    sort: /最快|用时短/.test(message) ? 'fast' : /最早|早出发/.test(message) ? 'time' : 'price',
    count: 3,
  }
}
const duration = (n) =>
  n ? (Math.floor(n / 60) ? Math.floor(n / 60) + '时' : '') + (n % 60 ? (n % 60) + '分' : '') : ''
export const rail = 'https://kyfw.12306.cn/otn/leftTicket/init'
export function reserve(link, text) {
  if (!link) return '<small>暂无直达链接</small>'
  let u
  try {
    u = new URL(link)
  } catch {
    return ''
  }
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.port ||
    !/(^|\.)(?:feizhu|fliggy|alitrip)\.com$|^kyfw\.12306\.cn$/.test(u.hostname)
  )
    return ''
  return `<a href="${esc(link)}" rel="noopener noreferrer" target="_blank">${text} ${icon('arrow', 15)}</a>`
}
function sorted(shop) {
  const items = shop.groups[shop.tab].items.slice()
  if (shop.tab !== 'hotel' && shop.sort === 'time')
    items.sort((a, b) => a.depart.localeCompare(b.depart))
  if (shop.tab !== 'hotel' && shop.sort === 'fast')
    items.sort((a, b) => (a.minutes || 1e6) - (b.minutes || 1e6))
  return items
}
function card(r, idx, kind) {
  const train = kind === 'train',
    hotel = kind === 'hotel'
  const price = `<strong class="fare">${money(r.price)}${r.price && hotel ? '<small> 起</small>' : ''}</strong>`
  const picture =
    hotel && /^https:\/\/img\.alicdn\.com\//.test(r.picture)
      ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(r.picture)}" alt="" width="76" height="84">`
      : ''
  const available =
    train && /^(?:\d{1,3}|有|无|候补)$/.test(r.quantity)
      ? /^\d+$/.test(r.quantity)
        ? '余 ' + r.quantity + ' 张'
        : r.quantity === '候补'
          ? '候补'
          : r.quantity + '票'
      : ''
  const summary = hotel
    ? `<div class="stay-overview">${picture}<div><div class="stay-title"><b>${esc(r.name)}</b>${price}</div><div class="stay-area">${icon('map-pin', 15)}${esc([r.star, r.area || r.address].filter(Boolean).join(' · ') || '具体位置请在飞猪确认')}</div></div></div>`
    : `<div class="fare-top"><b>${esc(r.name)}</b><span>${esc([r.brand, r.seat, available].filter(Boolean).join(' · '))}</span>${price}</div>
    <div class="fare-times"><div><b>${esc(r.depart)}</b><span>${esc(r.start)}</span></div><div>${duration(r.minutes)}<i></i></div><div><b>${esc(r.arrive)}${r.days ? '<sup>+' + r.days + '</sup>' : ''}</b><span>${esc(r.end)}</span></div></div>`
  return `<article class="offer-line">${summary}
     <div class="offer-links">${train ? btn('copyRail', '复制车次', '', '', idx) : btn('copyOffer', '复制信息', '', '', idx)}
     ${train ? reserve(rail, '去 12306 核票') : reserve(r.url, hotel ? '去飞猪看房型' : '去飞猪看机票')}</div></article>`
}
export function offersHTML(shop) {
  const q = shop.query
  const title = `<div class="offers-title"><div><b>${esc(caption(q))}</b><small>${esc(details(q))}</small></div>${btn('offerEdit', '修改', 'pencil', 'link')}</div>`
  if (shop.question)
    return `<section class="offer-panel">${title}<div class="offer-quick">${!q.date ? ['今天', '明天', '后天'].map((n) => btn('offerAnswer', n, '', '', n)).join('') : ''}</div></section>`
  const kind = shop.tab,
    group = shop.groups[kind]
  const list = sorted(shop)
  const tip =
    kind === 'hotel'
      ? '平台参考价，房态、计价单位和退改以房型页为准。符合条件的酒店预订可能为素旅记带来佣金。'
      : kind === 'flight'
        ? '单程直达，税费、行李额和可售情况以飞猪为准。'
        : '单程直达，余票与最终票价请在铁路 12306 核实。'
  const tabs = q.kinds
    .map((k) => {
      const g = shop.groups[k]
      const low = g.items[0]?.price
      return btn(
        'offerTab',
        names[k] +
          `<b>${low ? money(low) + ' 起' : g.error ? '未查到' : g.items.length ? g.items.length + ' 条' : '暂无'}</b>`,
        '',
        kind === k ? 'active' : '',
        k,
        `aria-pressed="${kind === k}"`,
      )
    })
    .join('')
  const checkedAt = new Date(shop.checkedAt).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const fallback = `<div class="offer-empty">${esc(group.error || '没有符合条件的结果，不代表已售罄。')}${kind === 'train' ? reserve(rail, '打开铁路 12306') : reserve('https://www.fliggy.com/', '打开飞猪核价')}</div>`
  return `<section class="offer-panel">
    ${title}
    <div class="offer-tabs">${tabs}</div>
    <div class="offer-stamp"><small>${esc(shop.source)} · ${esc(checkedAt)} 查询</small>${btn('offerRefresh', '重查', 'refresh-cw', 'link')}</div>
    <p class="fare-note">${tip}</p>
    ${
      kind !== 'hotel' && list.length > 1
        ? `<div class="offer-sorts">${[
            ['price', '低价优先'],
            ['time', '早出发'],
            ['fast', '用时短'],
          ]
            .map(([k, t]) => btn('offerSort', t, '', shop.sort === k ? 'active' : '', k))
            .join('')}</div>`
        : ''
    }
    ${
      list
        .slice(0, shop.count)
        .map((r, i) => card(r, i, kind))
        .join('') || fallback
    }
    ${list.length > shop.count ? btn('offerMore', '再看 ' + (list.length - shop.count) + ' 条', '', 'offer-more') : ''}
    <div class="offer-quick">${Object.entries(names)
      .filter(([k]) => !q.kinds.includes(k))
      .map(([k, v]) => btn('offerAnswer', '查' + v, '', '', '再查' + v))
      .join(
        '',
      )}${q.origin && kind !== 'hotel' ? btn('offerAnswer', '查返程', '', '', '查返程' + names[kind]) : ''}</div></section>`
}
export function bindOffers(state) {
  const shop = state.shopping
  const hideBrokenPictures = () =>
    document.querySelectorAll('.stay-overview img').forEach((img) => {
      img.onerror = () => img.remove()
      if (img.complete && !img.naturalWidth) img.remove()
    })
  hideBrokenPictures()
  const patch = () => {
    const old = $('.offer-panel')
    if (old) old.outerHTML = offersHTML(shop)
    hideBrokenPictures()
  }
  actions.offerTab = (key) => {
    shop.tab = key
    shop.count = 3
    shop.sort = 'price'
    if ($('#chatForm textarea'))
      $('#chatForm textarea').placeholder =
        key === 'hotel' ? '比如住两晚，每晚 300 以内' : '比如只看明天上午的'
    patch()
  }
  actions.offerSort = (key) => {
    shop.sort = key
    patch()
  }
  actions.offerMore = () => {
    shop.count = 10
    patch()
  }
  actions.offerRefresh = () => state.send('重新查询', shop.query)
  actions.offerAnswer = (msg) => state.send(msg)
  actions.offerEdit = () => editOffers(state, shop.query)
  const copy = async (index) => {
    const item = sorted(shop)[+index]
    const text =
      shop.tab === 'train'
        ? item.name
        : [
            shop.query.date,
            item.name,
            item.start,
            item.depart,
            item.end,
            item.arrive,
            item.seat,
            item.address,
          ]
            .filter(Boolean)
            .join(' ')
    try {
      await navigator.clipboard.writeText(text)
      toast('已复制，可到预订平台核对')
    } catch {
      view(() => {
        show('复制出行信息', field('ticket', '长按复制', text, 'area', 'readonly'))
        $('.scroll textarea').select()
      })
    }
  }
  actions.copyRail = actions.copyOffer = copy
}
export function editOffers(state, q) {
  view(() => {
    const kinds = q.kinds || Object.keys(names)
    const choose = (key, label, values, placeholder = '不限') =>
      `<label>${label}<select name="${key}">${['', ...values].map((t) => `<option value="${t}" ${q[key] === t ? 'selected' : ''}>${t || placeholder}</option>`).join('')}</select></label>`
    show(
      '查票与住宿',
      form(
        'offerSubmit',
        `<div class="offer-checks">${Object.entries(names)
          .map(
            ([k, v]) =>
              `<label><input type="checkbox" name="${k}" ${kinds.includes(k) ? 'checked' : ''}>${v}</label>`,
          )
          .join('')}</div>` +
          `<div class="fields">${field('origin', '出发城市', q.origin, 'text', 'maxlength="30" placeholder="查酒店可不填"')}${field('city', '目的城市', q.city, 'text', 'required maxlength="30"')}</div>` +
          `<div class="fields">${field('date', '出发 / 入住日期', q.date >= today() ? q.date : '', 'date', 'required min="' + today() + '"')}${field('nights', '住宿晚数', q.nights || 1, 'number', 'min="1" max="30"')}</div>` +
          `<div class="fields">${field('ticketMax', '票价上限（元）', q.ticketMax || '', 'number', 'min="1" max="100000"')}${choose('period', '出发时段', ['凌晨', '早上', '上午', '中午', '下午', '晚上'], '全天')}</div>
      <div class="fields">${choose('seat', '列车席别', ['二等座', '一等座', '商务座', '硬卧', '软卧'])}${choose('cabin', '飞机舱位', ['经济舱', '商务舱', '头等舱'])}</div>
      <label><input type="checkbox" name="fast" ${q.fast ? 'checked' : ''}>列车仅看高铁和动车</label>
      <div class="fields">${field('maxPrice', '住宿上限（元）', q.maxPrice || '', 'number', 'min="1" max="100000"')}${field('area', '酒店附近地标', q.area || '', 'text', 'maxlength="30"')}</div>
      <div class="fields">${choose('property', '住宿类型', ['民宿', '客栈'])}${choose('bed', '床型', ['大床', '双床'])}</div>
      <p>通过飞猪查价，仅发送所需的城市、日期和筛选条件。查询不会下单。</p>`,
        '查询报价',
      ),
      'offer-form',
    )
    const editor = $('form[data-do=offerSubmit]')
    const fields = editor.elements
    const sync = () => {
      const train = fields.train.checked,
        flight = fields.flight.checked,
        hotel = fields.hotel.checked
      const toggle = (keys, visible) =>
        keys.forEach((key) => {
          fields[key].closest('label').hidden = fields[key].disabled = !visible
        })
      toggle(['origin', 'ticketMax', 'period'], train || flight)
      toggle(['nights', 'maxPrice', 'area', 'property', 'bed'], hotel)
      toggle(['seat', 'fast'], train)
      toggle(['cabin'], flight)
      editor
        .querySelectorAll('.fields')
        .forEach((row) => (row.hidden = !row.querySelector('label:not([hidden])')))
    }
    editor.onchange = sync
    sync()
    actions.offerSubmit = (id, el, v) => {
      const kinds = Object.keys(names).filter((k) => v[k])
      if (!kinds.length) return toast('至少选择一类')
      if (kinds.some((k) => k !== 'hotel') && !v.origin.trim()) return toast('查询交通需要出发城市')
      const query = { ...q, ...v, kinds, fast: v.train ? !!v.fast : q.fast }
      back()
      return state.send(
        '查询' + caption(query) + '的' + kinds.map((k) => names[k]).join('、'),
        query,
      )
    }
  })
}
