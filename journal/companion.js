import { db, save, uid, today, request, memories, cleanDate } from './state.js'
import {
  $,
  actions,
  btn,
  tool,
  row,
  form,
  field,
  select,
  toast,
  view,
  show,
  run,
  close,
  current,
  redraw,
  confirmAction,
  back,
  esc,
  cleanup,
  download,
} from './ui.js'
import { grid } from './library.js'
const itinerary = (id) => db.itineraries.find((t) => t.id === id)
const preferences = () => db.settings.preferences || {}
const buttons = (...list) => '<div class="buttons">' + list.join('') + '</div>'
const currencies = ['CNY', 'USD', 'EUR', 'JPY', 'HKD', 'GBP', 'THB', 'KRW', 'SGD', 'MYR', 'AUD', '其他']
const topics = ['自然风光', '美食', '博物馆', '历史古迹', '地标建筑', '夜游', '非遗', '亲子']
export function helpers() {
  return buttons(
    btn('compare', '目的地比较', 'compass'),
    btn('preferences', '旅行偏好', 'sliders-horizontal'),
    btn('assist', '随身工具', 'globe'),
  )
}
export function tripExtras(id) {
  const tickets = db.settings.wallet?.[id] || []
  return (
    buttons(
      btn('wallet', '票夹 ' + tickets.length, 'ticket', '', id),
      btn('vote', '同行投票', 'users', '', id),
      btn('assist', '随身工具', 'globe'),
    ) +
    (tickets.filter((t) => t.date === today()).length
      ? row(
          'wallet',
          '今日票务',
          'bell',
          tickets
            .filter((t) => t.date === today())
            .map((t) => t.time + ' ' + t.name)
            .join(' · '),
          id,
        )
      : '')
  )
}
function wallet(id) {
  const t = itinerary(id)
  const wallet = (db.settings.wallet ??= {})
  const tickets = (wallet[id] ??= [])
  const rows = tickets.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  show(
    '我的票夹',
    `<div class="travel-art trip-art"><span>TICKETS</span><h3>${esc(t.city)}</h3><p>票据放在本机，出行当天会在行程页提示。</p></div>` +
      rows
        .map(
          (s) =>
            `<div class="line">${row('editTicket', s.name, 'ticket', [s.date, s.time, s.type, s.code].filter(Boolean).join(' · '), s.id) + tool('ticketStop', '加到路线', 'plus', s.id) + tool('removeTicket', '移除票据', 'trash-2', s.id)}</div>`,
        )
        .join('') +
      buttons(btn('editTicket', '手动录入', 'plus', 'primary'), btn('readTicket', '粘贴订单', 'type')) +
      (rows.length ? row('ticketCalendar', '导出日历提醒', 'bell', '导入日历后生效，不含订单号') : '') +
      row('quoteTrip','帮我选交通和住宿','ticket','按这份行程推荐，保留已打卡的地点',id) +
      row('rail', '查询火车票', 'ticket', '打开铁路 12306 官方网站'),
  )
  actions.ticketCalendar = () =>
    view(() => {
      show(
        '导出日历提醒',
        form(
          'calendarFile',
          '<p>生成本机日历文件，包含票据名称和日期。导入日历前请确认设备时区与当地时间。未填时间的票据会作为全天事项，不设置闹钟。</p>' +
            '<label>有时间的票据<select name="lead"><option value="60">提前 1 小时</option><option value="120">提前 2 小时</option><option value="30">提前 30 分钟</option><option value="0">不设置提醒</option></select></label>',
          '下载 .ics 文件',
        ),
        'compact',
      )
      actions.calendarFile = (i, el, v) => {
        const lines = [
          'BEGIN:VCALENDAR',
          'VERSION:2.0',
          'PRODID:-//Sulvji//Itinerary//ZH',
          'CALSCALE:GREGORIAN',
        ]
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '') + 'Z'
        const clean = (str) =>
          String(str)
            .replace(/\\/g, '\\\\')
            .replace(/\r?\n/g, '\\n')
            .replace(/([;,])/g, '\\$1')
        for (const r of rows) {
          const date = r.date.replaceAll('-', '')
          if (!/^\d{8}$/.test(date)) continue
          const timed = /^\d\d:\d\d$/.test(r.time)
          lines.push(
            'BEGIN:VEVENT',
            'UID:' + clean(r.id) + '@sulvji.local',
            'DTSTAMP:' + stamp,
            timed
              ? 'DTSTART:' + date + 'T' + r.time.replace(':', '') + '00'
              : 'DTSTART;VALUE=DATE:' + date,
            'SUMMARY:' + clean(r.type + ' · ' + r.name),
            'CLASS:PRIVATE',
          )
          if (timed && +v.lead)
            lines.push(
              'BEGIN:VALARM',
              'ACTION:DISPLAY',
              'DESCRIPTION:旅行提醒',
              'TRIGGER:-PT' + Number(v.lead) + 'M',
              'END:VALARM',
            )
          lines.push('END:VEVENT')
        }
        lines.push('END:VCALENDAR', '')
        const encoder = new TextEncoder()
        const body = lines
          .map((line) => {
            let text = '',
              len = 0
            for (const char of line) {
              const count = encoder.encode(char).length
              if (len + count > 75) {
                text += '\r\n '
                len = 1
              }
              text += char
              len += count
            }
            return text
          })
          .join('\r\n')
        download(new Blob([body], { type: 'text/calendar;charset=utf-8' }), '素旅记-票夹.ics')
        back()
        toast('请用日历打开下载的文件，确认导入与提醒设置')
      }
    })
  actions.editTicket = (key) => ticket(id, tickets.find((s) => s.id === key) || {})
  actions.removeTicket = (key) =>
    confirmAction('删除票据？', '只会移除本机票夹里的记录。', '删除', () => {
      wallet[id] = tickets.filter((s) => s.id !== key)
      save()
      back()
    })
  actions.ticketStop = (key) => {
    const s = tickets.find((v) => v.id === key)
    const day = t.startDate ? Math.floor((Date.parse(s.date) - Date.parse(t.startDate)) / 86400000) : 0
    const arr = t.days[day]?.stops
    if (!arr) return toast('票据日期超出行程，请先补全旅行天数')
    if (arr.some((v) => v.name === s.name && v.time === s.time)) return toast('路线中已有这条安排')
    arr.push({ name: s.name, time: s.time, done: false })
    save()
    toast('已加到第 ' + (day + 1) + ' 天')
  }
  actions.readTicket = () =>
    view(() => {
      show(
        '粘贴订单',
        form(
          'parseTicket',
          field('order', '粘贴短信或邮件内容', '', 'area', 'required maxlength="3000"') +
            '<p>在本机提取可能的日期、时间和订单号。下一步可核对，原文不会保存。</p>',
          '识别并核对',
        ),
      )
      actions.parseTicket = (i, el, { order }) => {
        const date = order.match(/(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})/)
        const clock = order.match(/([01]?\d|2[0-3])[:：](\d\d)/)
        const code = order.match(/(?:订单号|取票号|预订号|车次|航班)[：:\s]*([0-9a-zA-Z-]+)/)
        const name = order.match(/(?:名称|酒店名|地点|景点|目的地)[：:]\s*([^\s，,。]{2,45})/)
        ticket(
          id,
          {
            name: name?.[1] || '',
            code: code?.[1] || '',
            date: date
              ? date
                  .slice(1)
                  .map((s) => s.padStart(2, '0'))
                  .join('-')
              : '',
            time: clock ? clock[1].padStart(2, '0') + ':' + clock[2] : '',
            type: /航班/.test(order)
              ? '机票'
              : /酒店|住宿/.test(order)
                ? '住宿'
                : /车次|火车/.test(order)
                  ? '火车票'
                  : '门票',
          },
          true,
        )
      }
    })
}
function ticket(id, s, replace = false) {
  view(() => {
    show(
      '核对票据',
      form(
        'saveTicket',
        select('type', '类型', ['火车票', '机票', '住宿', '门票', '其他'], s.type) +
          field('name', '名称或地点', s.name, 'text', 'required maxlength="60"') +
          `<div class="fields">${field('date', '使用日期', s.date || itinerary(id).startDate || today(), 'date', 'required') + field('time', '时间', s.time, 'time')}</div>` +
          field('code', '车次、航班或订单号', s.code, 'text', 'maxlength="56"') +
          '<p>请核对原始订单。票夹不代表已购票，不会代为支付或退改。</p>',
        '保存到票夹',
      ),
    )
    actions.saveTicket = (i, el, v) => {
      if (s.id) Object.assign(s, v)
      else db.settings.wallet[id].push({ ...v, id: uid() })
      save()
      back()
    }
  }, replace)
}
function poll(id) {
  const t = itinerary(id)
  const choices = t.poll?.options || []
  const votes = t.poll?.votes || []
  const names = [...new Set(t.days.flatMap((d) => d.stops.map((s) => s.name)))]
  const voters = (key) => votes.filter((v) => v.choice === key).map((v) => v.who)
  show(
    '同行投票',
    (choices.length
      ? `<h3>${esc(t.poll.title)}</h3>` +
        choices
          .map(
            (n) =>
              `<div class="poll-line"><b>${esc(n)} · ${voters(n).length} 票</b><progress max="${votes.length || 1}" value="${voters(n).length}"></progress><small>${esc(voters(n).join('、'))}</small></div>`,
          )
          .join('') +
        form(
          'castVote',
          field('who', '投票人昵称', db.settings.name || '', 'text', 'required maxlength="24"') +
            select('choice', '选择一项', choices),
          '投票或修改选择',
        ) +
        row('newVote', '重新发起投票', 'refresh-cw')
      : form(
          'createVote',
          field('title', '想让大家一起决定什么？', '下一站去哪儿', 'text', 'required maxlength="64"') +
            field(
              'options',
              '每行一个选项，2 至 10 项',
              names.slice(0, 6).join('\n'),
              'area',
              'required maxlength="400"',
            ),
          '开始投票',
        )) +
      '<p class="map-note">同名投票会替换原选择。可在同一设备轮流投票，或通过共享行程手动上传并读取最新副本。</p>' +
      row('collab', '共享行程', 'users', '上传前检查版本', id),
  )
  actions.createVote = (i, el, v) => {
    const options = [
      ...new Set(
        v.options
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ]
    if (options.length < 2 || options.length > 10) return toast('请填写 2 至 10 个不同的选项')
    t.poll = { title: v.title, options, votes: [] }
    save()
    redraw()
  }
  actions.castVote = (i, el, v) => {
    const who = v.who.trim()
    if (!who) return toast('请填写昵称')
    t.poll.votes = [...votes.filter((s) => s.who !== who), { who, choice: v.choice }]
    save()
    redraw()
  }
  actions.newVote = () =>
    confirmAction('重新发起？', '当前投票和已有选择会被清除。', '重新发起', () => {
      delete t.poll
      save()
      back()
    })
}
export const homeAmount = (item) => Number(item.amount) * (Number(item.rate) || 1)
export function accountChoices() {
  return (
    `<div class="fields">${select('currency', '原币种', currencies, 'CNY') + field('rate', '每单位折合人民币', '1', 'number', 'required step="any" min=".000001"')}</div>` +
    field('payer', '付款人', db.settings.name || '我', 'text', 'maxlength="40"') +
    field('split', '分摊人，含付款人时也要填写', '', 'text', 'maxlength="160" placeholder="小林、小周"')
  )
}
function settle(id) {
  const t = itinerary(id),
    all = t.expenses || [],
    balance = new Map()
  function add(name, n) {
    balance.set(name, (balance.get(name) || 0) + n)
  }
  for (const bill of all) {
    if (bill.paid === false || !bill.split) continue
    const names = [
      ...new Set(
        bill.split
          .split(/[、，,]/)
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ]
    if (!names.length) continue
    const cost = Math.round(100 * homeAmount(bill))
    add(bill.payer?.trim() || '我', cost)
    names.forEach((n, i) => add(n, -Math.floor(cost / names.length) - (i < cost % names.length ? 1 : 0)))
  }
  const total = all.reduce((s, b) => s + homeAmount(b), 0)
  show(
    '预算与分账',
    `<div class="lead"><h3>合计 ¥${total.toFixed(2)}</h3><p>${+t.budget ? '预算余额 ¥' + (t.budget - total).toFixed(2) : '未设置预算'}</p></div>` +
      [...balance]
        .map(
          ([n, b]) =>
            `<div class="inline"><h3>${esc(n)}</h3><b>${b === 0 ? '已结清' : (b > 0 ? '应收 ' : '应付 ') + '¥' + (Math.abs(b) / 100).toFixed(2)}</b></div>`,
        )
        .join('') +
      '<p>按手填汇率折算成人民币。仅对已付且填过分摊人的账单均分，按分取整，余数按填写顺序分配。</p>',
  )
}
function compare() {
  const prefs = preferences()
  show(
    '目的地比较',
    form(
      'compareCities',
      `<div class="fields">${field('first', '候选一', prefs.from || '贵阳', 'text', 'required') + field('second', '候选二', '杭州', 'text', 'required')}</div>` +
        field('origin', '出发城市', prefs.from || db.settings.lastCity) +
        '<p>比较城市间的直线距离、已有回忆和计划。可从结果直接做攻略。</p>',
      '开始比较',
    ) + '<div id="comparison"></div>',
  )
  actions.compareCities = async (i, el, v) => {
    const cities = await request('journal/cities.json')
    if (!el.isConnected) return
    const cards = [v.first, v.second].map((c) => {
      const n = c.trim().replace(/市$/, '')
      const a = cities[v.origin.trim().replace(/市$/, '')],
        b = cities[n]
      const count = memories().filter((s) => s.city?.replace(/市$/, '') === n && !s.privateOnly).length
      const trips = db.itineraries.filter((t) => t.city?.includes(n))
      return `<div class="lead"><h3>${esc(n)}</h3><p>${a && b ? '直线约 ' + Math.round(L.latLng(a).distanceTo(b) / 1000) + ' 公里' : '未取得城市中心距离'} · ${count} 段回忆 · ${trips.length} 份行程</p>${row('routeAt', '看地图', 'map', '', n) + row('weatherAt', '天气', 'sun', '', n) + row('exploreAt', '做攻略', 'compass', '', n)}</div>`
    })
    $('#comparison').innerHTML = cards.join('')
  }
}
function tools() {
  const me = db.settings.contact || {}
  show(
    '随身工具',
    `<div class="travel-art profile-art"><span>ON THE ROAD</span><h3>旅途联系卡</h3><p>本机保存，离线可用</p></div>` +
      (me.phone
        ? `<div class="lead"><h3>${esc(me.name)}</h3><a href="tel:${esc(me.phone.replace(/[^\d+]/g, ''))}">拨打 ${esc(me.phone)}</a><p>${esc(me.address)}</p></div>`
        : '') +
      row('editContact', '设置紧急联系人和住宿地址', 'user') +
      row('showCoords', '显示我的坐标', 'map-pin', '仅在本机显示，由你决定是否复制') +
      row('phrasebook', '随身翻译卡', 'globe', '交通、住宿、餐饮和求助用语') +
      row('map', '旅行地图', 'map') +
      row('rail', '铁路 12306', 'ticket', '打开铁路官网'),
  )
  actions.editContact = () =>
    view(() => {
      show(
        '紧急联系人',
        form(
          'contact',
          field('name', '称呼', me.name) +
            field('phone', '电话号码', me.phone, 'tel', 'required pattern="[0-9+ \\(\\)\\-]{3,32}"') +
            field('address', '住宿地址', me.address, 'area'),
        ),
      )
      actions.contact = (i, el, v) => {
        db.settings.contact = v
        save()
        back()
      }
    })
}
const phrases = [
  ['请帮我联系家人。', 'Please help me contact my family.'],
  ['请帮我叫救护车。', 'Please call an ambulance.'],
  ['请带我去这个地址。', 'Please take me to this address.'],
  ['最近的车站在哪里？', 'Where is the nearest station?'],
  ['请问从哪里上车？', 'Where do I board?'],
  ['我想办理入住。', 'I would like to check in.'],
  ['这道菜里有什么？', 'What ingredients are in this dish?'],
  ['请给我一杯水。', 'Could I have a glass of water?'],
]
Object.assign(actions, {
  assist: () => view(tools),
  wallet: (id) => view(() => wallet(id)),
  vote: (id) => view(() => poll(id)),
  splitBill: (id) => view(() => settle(id)),
  rail: () => window.open('https://www.12306.cn/', '_blank', 'noopener'),
  showCoords: async (i, el) => {
    let pos
    try {
      pos = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 9000 }),
      )
    } catch {
      return toast('无法获取当前位置，请检查定位权限')
    }
    if (!el.isConnected) return
    const s = [pos.coords.latitude.toFixed(6), pos.coords.longitude.toFixed(6)].join(', ')
    view(() => {
      show(
        '我的坐标',
        `<h3>${s}</h3><p>纬度、经度 · 设备报告精度约 ${Math.round(pos.coords.accuracy)} 米</p>` +
          buttons(btn('copyCoord', '复制坐标', 'map-pin', 'primary')),
        'compact',
      )
      actions.copyCoord = async () => {
        await navigator.clipboard.writeText(s)
        toast('已复制坐标')
      }
    })
  },
  phrasebook: () =>
    view(() => {
      show(
        '随身翻译卡',
        '<p>点击一条英文用语朗读，语音取决于设备支持。</p>' +
          phrases.map(([zh, en]) => row('phrase', zh, 'sound', en, en)).join(''),
      )
      cleanup(() => window.speechSynthesis?.cancel())
    }),
  phrase: (s) => {
    if (!window.speechSynthesis) return toast('此设备不支持朗读')
    const u = new SpeechSynthesisUtterance(s)
    u.lang = 'en-US'
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  },
  compare: () => view(compare),
  preferences: () =>
    view(() => {
      const p = preferences()
      show(
        '旅行偏好',
        form(
          'savePreferences',
          field('from', '常用出发城市', p.from) +
            select('topic', '感兴趣的主题', topics, p.topic) +
            select('pace', '行程节奏', ['轻松慢游', '适中', '紧凑'], p.pace) +
            field('price', '酒店每晚预算（元）', p.price, 'number', 'min="1"') +
            '<p>保存在本机。与 AI 导游对话时会附上这些偏好，随时可以在对话里更改。</p>',
        ),
      )
    }),
  savePreferences(i, el, v) {
    db.settings.preferences = v
    save()
    back()
  },
  voice(i, el) {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Speech) return toast('当前浏览器不支持语音输入，请使用键盘')
    const mic = new Speech()
    mic.lang = 'zh-CN'
    mic.onresult = (e) => {
      if (el.isConnected) el.form.elements.question.value = e.results[0][0].transcript
    }
    mic.onerror = () => {
      if (el.isConnected) toast('未听清，请使用键盘或重试')
    }
    mic.start()
    toast('请说出你的问题')
  },
})
