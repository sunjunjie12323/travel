import { db, save, sync, request, uid, today, photos, place, source } from './state.js'
import { dateAt, dateLabel, weekend, gapDays, stampDays, resizeTrip } from './calendar.js'
import { checks } from './review.js'
import { savedAdvice } from './advisor.js'
import {
  $,
  btn,
  tool,
  icon,
  view,
  show,
  back,
  current,
  cleanup,
  redraw,
  actions,
  run,
  close,
  panel,
  toast,
  esc,
  field,
  form,
  row,
  select,
  empty,
  confirmAction,
  download,
} from './ui.js'
import { helpers, tripExtras, homeAmount, accountChoices } from './companion.js'
import { grid } from './library.js'

const trip = (id) => db.itineraries.find((t) => t.id === id)
const name = (t) => t.title || t.city || '我的行程'
const summary = (t) =>
  [t.city, [...new Set([t.startDate, t.endDate].filter(Boolean))].join(' — ')]
    .filter(Boolean)
    .join(' · ')
const buttons = (content) => `<div class="buttons">${content}</div>`
const dates = (t) =>
  `<div class="fields">${field('startDate', '出发日期', t.startDate, 'date') + field('endDate', '返回日期', t.endDate, 'date')}</div>`
const checkDates = (v) => {
  if (v.endDate && v.startDate && v.startDate > v.endDate) throw Error('返回日期不能早于出发日期')
}
function tripList() {
  show(
    '行程中心',
    `<div class="travel-art trip-art"><span>ITINERARY</span><h3>${db.itineraries.length ? '我的 ' + db.itineraries.length + ' 段行程' : '下一站，想去哪里？'}</h3><p>路线、行李和花费，按天整理。</p></div>` +
      buttons(
        btn('explore', '和 AI 规划行程', 'sparkles', 'primary') +
          btn('editTrip', '手动新建', 'plus'),
      ) +
      row('weekend', '周末出走', 'compass', '算返程、试预算，先翻一本旅行样书') +
      (db.itineraries.length
        ? db.itineraries
            .map((t) => {
              const stops = normalize(t).days.flatMap((d) => d.stops)
              return row(
                'trip',
                name(t),
                'ticket',
                summary(t) +
                  '　' +
                  t.days.length +
                  ' 天 · ' +
                  stops.filter((s) => s.done).length +
                  '/' +
                  stops.length +
                  ' 站',
                t.id,
              )
            })
            .join('')
        : row('community', '从社区找灵感', 'users', '把游记里的地点加到自己的行程')) +
      helpers() +
      row('inspire', '为你推荐下一站', 'heart', '看看想去的地方和还没去过的景点') +
      row('shared', '共享行程', 'users', '输入邀请码或打开已有的共享行程'),
  )
}
function normalize(t) {
  for (const k of ['checklist', 'expenses', 'days', 'hotels', 'flights', 'trains', 'pois'])
    if (!Array.isArray(t[k])) t[k] = []
  if (!t.days.length) t.days.push({ stops: [] })
  for (const d of t.days) if (!Array.isArray(d.stops)) d.stops = []
  return t
}
function create(fields) {
  const t = stampDays(normalize({ ...fields, id: uid(), createdAt: Date.now() }))
  db.itineraries.unshift(t)
  save()
  view(() => detail(t.id), true)
}
function editTrip(id, place = '') {
  const t = trip(id) || { city: place, startDate: today(), endDate: today() }
  show(
    id ? '编辑行程' : '新建行程',
    form(
      'saveTrip',
      field('city', '目的地', t.city, 'text', 'required maxlength="40"') +
        field('title', '行程名称', t.title, 'text', 'maxlength="54"') +
        dates(t) +
        `<div class="fields">${field('companions', '同行人', t.companions) + field('budget', '预算（元）', t.budget, 'number', 'min="0" step=".01"')}</div>` +
        field('notes', '备注', t.notes, 'area', 'maxlength="1000"'),
      '保存行程',
      id,
    ),
  )
  const start = $('[name=startDate]'),
    end = $('[name=endDate]')
  let was = start.value
  start.onchange = () => {
    const span = gapDays(end.value, was)
    if (start.value)
      end.value = dateAt(
        start.value,
        Number.isFinite(span) ? Math.max(0, span) : (t.days?.length || 1) - 1,
      )
    was = start.value
  }
}
function detail(id) {
  const t = normalize(trip(id))
  const stops = t.days.flatMap((d) => d.stops)
  const spend = t.expenses.reduce((a, b) => a + homeAmount(b), 0)
  const index = t.startDate ? Math.floor((Date.parse(today()) - Date.parse(t.startDate)) / 86400000) : -1
  const route = t.days
    .map(
      (
        d,
        i,
      ) => `<h3>${i === index ? '今天 · ' : ''}第 ${i + 1} 天　${dateLabel(dateAt(t.startDate, i))}　${esc(d.theme)}</h3>${d.stops
        .map(
          (s, j) => `<div class="line">
    ${tool('doneStop', s.done ? '取消打卡' : '到访打卡', s.done ? 'check' : 'map-pin', i + '-' + j)}
    ${row('stop', [s.done ? '已到访 · ' : '', s.time, s.name].filter(Boolean).join(' '), '', [s.address, s.note].filter(Boolean).join(' · '), i + '-' + j)}
    ${tool('chatPlace', '请导游讲解', 'sparkles', JSON.stringify([t.city, s.name]))}
    ${j ? tool('upStop', '提前一站', 'bring-to-front', i + '-' + j) : ''}</div>`,
        )
        .join('')}
    ${buttons(btn('stop', '添加地点', 'plus', '', i) + btn('runDay', '当日路线', 'map', '', i))}`,
    )
    .join('')
  show(
    name(t),
    `<div class="lead"><h3>${esc(summary(t))}</h3><p>${esc([t.companions, t.notes].filter(Boolean).join('\n'))}</p>
    <p>已到访 ${stops.filter((s) => s.done).length} / ${stops.length} 站　·　支出 ¥${spend.toFixed(2)} ${+t.budget ? ' / ' + Number(t.budget) : ''}</p></div>` +
      checks(t, db.settings.wallet?.[id] || []) +
      row('chatTrip', '让 AI 调整行程', 'sparkles', '告诉我哪里想改，保留已打卡的地点', id) +
      row('summary', '把这一程装进书里', 'book-open', '匹配沿途照片、回顾开销，生成旅行绘本', id) +
      savedAdvice(t) +
      row('quoteTrip','帮我选交通和住宿','ticket','结合每天的安排，比较价格、时间和住宿口碑',id) +
      buttons(
        btn('editTrip', '编辑', 'pencil', '', id) +
          btn('checklist', '行李', 'check', '', id) +
          btn('expenses', '记账', 'ticket', '', id) +
          btn('collab', '共享', 'users', '', id),
      ) +
      tripExtras(id) +
      row('tripMap', '在地图上排路线', 'map', '添加地点、调整顺序、到访打卡', id) +
      (t.days[index]
        ? row(
            'runDay',
            '今天 · 第 ' + (index + 1) + ' 天',
            'sun',
            t.days[index].stops.find((s) => !s.done)?.name || '查看今日安排',
            index,
          )
        : '') +
      route +
      buttons(
        btn('day', '增加一天', 'plus', '', id) + btn('nearby', '看看附近', 'compass', '', id),
      ) +
      buttons(
        btn('weather', '天气', 'sun', '', id) + btn('shareText', '行程文本', 'ticket', '', id),
      ) +
      reservations(t) +
      row('copyLink', '生成行程链接', 'send-to-back', '只包含路线、日期和备注', id) +
      row('removeTrip', '移除本机行程', 'trash-2', '', id),
  )
  const change = (fn) => {
    fn()
    t.updatedAt = Date.now()
    save()
    redraw()
  }
  const get = (key) => {
    const [i, j] = key.split('-').map(Number)
    return [t.days[i].stops, j]
  }
  actions.doneStop = (key) =>
    change(() => {
      const [items, j] = get(key)
      items[j].done = !items[j].done
    })
  actions.upStop = (key) =>
    change(() => {
      const [items, j] = get(key)
      items.splice(j - 1, 0, items.splice(j, 1)[0])
    })
  actions.day = () =>
    change(() => {
      if (t.days.length >= 366) return toast('单次行程请设在一年内')
      t.days.push({ stops: [] })
      stampDays(t)
    })
  actions.stop = (key) => {
    const [items, j] = get(key),
      s = items[j] || {}
    view(() => {
      show(
        j == null ? '添加地点' : '编辑地点',
        form(
          'saveStop',
          field('name', '地点名称', s.name, 'text', 'required maxlength="90"') +
            field('time', '时间', s.time, 'time') +
            field('address', '地址', s.address) +
            field('note', '备注', s.note, 'area'),
        ) +
          (j == null
            ? ''
            : buttons(
                btn('captureStop', '在这里拍照', 'camera') +
                  btn('dropStop', '删除这一站', 'trash-2', 'danger'),
              )),
      )
      actions.captureStop = () =>
        run('cameraAt', { city: t.city, place: s.name, province: t.province || '' })
      actions.saveStop = (id, el, v) => {
        if (j == null) items.push(v)
        else {
          if (s.name !== v.name || (s.address || '') !== v.address) {
            for (const k of ['lat', 'lng', 'poiId', 'art', 'approx', 'isCity', 'text']) delete s[k]
          }
          Object.assign(s, v)
        }
        save()
        back()
      }
      actions.dropStop = () => {
        items.splice(j, 1)
        save()
        back()
      }
    })
  }
  actions.runDay = (index) => {
    const d = t.days[index]
    if (!d.stops.length) return toast('先添加一个地点')
    view(() =>
      show(
        '当日路线',
        d.stops
          .map((s) =>
            row(
              'navigate',
              s.name,
              'map-pin',
              [s.time, s.address, s.note].filter(Boolean).join(' · '),
              [t.city, s.name].join(' '),
            ),
          )
          .join('') +
          row('dayMap', '地图上看这一天', 'map', '', JSON.stringify([id, +index])) +
          row('camera', '拍下此刻', 'camera'),
      ),
    )
  }
}
function reservations(t) {
  const rail = (t.trains || []).length
    ? '<h3>火车 · 参考班次</h3>' +
      t.trains
        .map(
          (r) =>
            `<p>${esc([r.trainNo, [r.depStation, r.depTime].filter(Boolean).join(' ') + ' → ' + [r.arrStation, r.arrTime].filter(Boolean).join(' '), r.duration, r.seatClass, r.price ? '¥' + r.price : '', r.transfer].filter(Boolean).join(' · '))}</p>`,
        )
        .join('') +
      row('rail', '去铁路 12306 核对车次与票价', 'ticket')
    : ''
  return (
    rail +
    [...(t.hotels || []), ...(t.flights || [])]
      .map((it) => {
        const url = it.jumpUrl || ''
        const label = it.name || it.flightNo
        return `<p>${esc([label, it.depTime, it.address, it.price ? '¥' + it.price : ''].filter(Boolean).join(' · '))} ${/^https:\/\//i.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">查看预订</a>` : ''}</p>`
      })
      .join('')
  )
}
function ledger(t, kind) {
  const exp = kind === 'expenses',
    items = t[kind]
  show(
    exp ? '旅行记账' : '行李清单',
    (exp
      ? row(
          'splitBill',
          '预算与分账',
          'ticket',
          '总计 ¥' + items.reduce((sum, item) => sum + homeAmount(item), 0).toFixed(2),
          t.id,
        )
      : '') +
      items
        .map(
          (s, i) =>
            `<div class="line">${row('toggleTask', s.text || s.title || s.category || s.name || '支出', exp ? 'ticket' : s.done ? 'check' : 'clock', exp ? (s.currency || 'CNY') + ' ' + s.amount + ' · ' + (s.paid === false ? '待付' : '已付') : s.done ? '已准备' : '未准备', i)}${tool('dropEntry', '移除', 'trash-2', i)}</div>`,
        )
        .join('') +
      `<h3>${exp ? '新增花费' : '添加物品'}</h3>` +
      form(
        'entry',
        field('text', exp ? '用途' : '物品', '', 'text', 'required maxlength="72"') +
          (exp
            ? field('amount', '金额', '', 'number', 'step=".01" min=".01" required') + accountChoices()
            : ''),
        '添加',
      ),
  )
  if (exp)
    $('[name=currency]').onchange = (e) => {
      $('[name=rate]').value = e.target.value === 'CNY' ? 1 : ''
    }
  actions.toggleTask = (i) => {
    if (exp) items[i].paid = items[i].paid === false
    else items[i].done = !items[i].done
    save()
    redraw()
  }
  actions.dropEntry = (i) => {
    items.splice(Number(i), 1)
    save()
    redraw()
  }
  actions.entry = (id, el, v) => {
    if (exp && v.currency === 'CNY') v.rate = '1'
    items.push({ ...v, id: uid(), date: today(), done: false })
    save()
    redraw()
  }
}
function plan(data, v = {}) {
  const p = data.plan || {},
    days = p.days || []
  view(() => {
    show(
      p.title || data.city + '路线',
      `<div class="lead"><p>${data.demo ? '示例行程 · ' + esc(v.startDate) + ' 出发，费用和班次仅作演示\n' : (data.planner === 'model' ? 'AI 编排' : '规则编排') + ' · 价格仅供参考，出发前请核对\n'}${esc(p.summary || '')}</p></div>` +
        days
          .map(
            (d, i) =>
              `<h3>第 ${i + 1} 天 · ${dateLabel(dateAt(v.startDate, i))} ${esc(d.theme)}</h3>` +
              d.stops
                .map((s) =>
                  row(
                    'navigate',
                    s.name,
                    'map-pin',
                    [s.time, s.note].filter(Boolean).join(' · '),
                    data.city + ' ' + s.name,
                  ),
                )
                .join(''),
          )
          .join('') +
        reservations(data) +
        buttons(
          btn('adopt', '加入我的行程', 'plus', 'primary') + btn('pinPlan', '贴进绘本', 'book-open'),
        ),
    )
    actions.pinPlan = () =>
      run('noteFrom', p.summary || days.map((d) => d.stops.map((s) => s.name).join('、')).join(' · '), {
        city: data.city,
      })
    actions.adopt = () =>
      create({
        ...v,
        title: p.title || data.city,
        city: data.city,
        days,
        pois: data.pois,
        hotels: data.hotels,
        flights: data.flights,
        trains: data.trains,
        notes: v.notes || p.summary,
        source: data.demo ? 'demo' : 'flyai',
      })
  })
}
function guidePage(id) {
  const s = db.stickers.find((s) => s.id === id)
  const selected = s
    ? `<img class="preview" alt="待讲解照片" src="${esc(source(s))}"><p>生成讲解时会把这张照片与地点发送给已配置的 AI 服务。</p>` +
      (s.privateOnly
        ? '<p>照片已设为私密，无法发送。</p>'
        : buttons(btn('explain', '生成讲解', 'sparkles', 'primary', id)))
    : ''
  show(
    '照片与地点讲解',
    selected ||
      `<div class="travel-art guide-art"><span>AUDIO GUIDE</span><h3>听一处风景</h3><p>选一张旅途照片，听听背后的故事。</p></div>${buttons(btn('camera', '拍照', 'camera') + btn('import', '相册导入', 'image'))}
    ${grid(
      photos()
        .filter((s) => !s.privateOnly)
        .slice(0, 8),
      'guidePhoto',
    )}` +
        row('guideCity', '按地点听讲解', 'sound') +
        row('map', '边走边听', 'map', '打开地图，定位后使用附近的随行朗读') +
        row('demoGuide', '听一段指南村讲解', 'play', '本地示例') +
        db.guides.map((g) => row('guideDetail', g.title || '历史讲解', 'clock', g.city, g.id)).join(''),
  )
}
function guideDetail(g, demo = false) {
  const history = (g.followups ??= [])
  const lines = (arr) =>
    (arr || [])
      .map((f) => {
        const label = esc(f.source?.name || '未标注')
        const ref = /^https?:\/\//i.test(f.source?.url)
          ? '<a target="_blank" rel="noopener noreferrer" href="' +
            esc(f.source.url) +
            '">' +
            label +
            '</a>'
          : label
        return '<p>' + esc(f.text || f) + '</p><small>来源 · ' + ref + '</small>'
      })
      .join('')
  const versions = g.versions || {}
  let speech = versions.pro || g.spoken || g.summary
  const photo = db.stickers.find((s) => s.id === g.stickerId)
  const tabs = Object.entries({ pro: '专业版', child: '儿童版', story: '故事版' })
    .filter(([k]) => versions[k])
    .map(([k, v]) => btn('version', v, '', k === 'pro' ? 'on' : '', k))
    .join('')
  show(
    g.title || '旅行讲解',
    `<div class="lead"><p>${demo ? '本地示例\n' : ''}${esc(g.summary)}</p></div>` +
      (tabs ? '<div class="chips">' + tabs + '</div><p id="speech">' + esc(speech) + '</p>' : '') +
      buttons(
        btn('speak', '朗读', 'play', 'primary') +
          btn('stopSpeak', '停止', 'x') +
          btn('pinGuide', '贴进绘本', 'book-open'),
      ) +
      (photo
        ? row('correctPlace', '修正地点后重新讲解', 'map-pin', place(photo) || '未指定地点', photo.id)
        : '') +
      (g.sources?.length
        ? '<h3>参考来源</h3>' + lines(g.sources.map((s) => ({ text: '', source: s })))
        : '') +
      (g.facts?.length ? '<h3>景点故事</h3>' + lines(g.facts) : '') +
      (g.legends?.length ? '<h3>地方传说</h3>' + lines(g.legends) : '') +
      history
        .map(
          (m) =>
            `<h3>${m.role === 'user' ? '你的问题' : '讲解员'}</h3><p>${esc(m.content)}</p>` +
            (m.facts?.length ? '<h3>史实</h3>' + lines(m.facts) : '') +
            (m.legends?.length ? '<h3>传说</h3>' + lines(m.legends) : ''),
        )
        .join('') +
      (demo
        ? ''
        : form(
            'ask',
            btn('voice', '语音输入', 'mic', 'link') +
              field('question', '继续提问', '', 'text', 'required maxlength="180"'),
            '提问',
          )),
  )
  actions.version = (id) => {
    speech = versions[id]
    window.speechSynthesis?.cancel()
    $('#speech').textContent = speech
    document
      .querySelectorAll('[data-do=version]')
      .forEach((el) => el.classList.toggle('on', el.dataset.id === id))
  }
  actions.pinGuide = () =>
    run(
      'noteFrom',
      speech,
      photo
        ? { province: photo.province, city: photo.city, place: photo.place }
        : { province: g.place?.province || '', city: g.city || g.place?.city, place: g.place?.name },
    )
  actions.correctPlace = (id) =>
    view(() => {
      show(
        '修正地点',
        form(
          'reguide',
          field('city', '城市', photo.city) +
            field('place', '地点', photo.place, 'text', 'required') +
            '<p>将照片和修正后的地点发送给已配置的 AI 服务。</p>',
          '保存并重新讲解',
          id,
        ),
      )
      actions.reguide = async (id, el, v) => {
        Object.assign(photo, v)
        save()
        await actions.explain(id, el)
      }
    })
  actions.speak = () => {
    if (!window.speechSynthesis) return toast('当前浏览器不支持朗读')
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(speech)
    u.lang = g.lang === 'English' ? 'en-US' : 'zh-CN'
    speechSynthesis.speak(u)
  }
  actions.stopSpeak = () => window.speechSynthesis?.cancel()
  cleanup(actions.stopSpeak)
  actions.ask = async (i, el, { question }) => {
    const r = await request('/api/ai/guide/followup', { guide: g, question, history })
    history.push(
      { role: 'user', content: question },
      { role: 'assistant', content: r.answer, facts: r.facts, legends: r.legends },
    )
    save()
    if (el.isConnected) redraw()
  }
}
async function shared() {
  show(
    '共享行程',
    form('join', field('code', '邀请码', '', 'text', 'required'), '加入行程') +
      row('account', '登录或注册', 'user'),
  )
  const intent = current()
  try {
    const r = await sync('trips')
    if (intent === current())
      $('.scroll').insertAdjacentHTML(
        'beforeend',
        r.trips
          .map((t) => row('cloudTrip', t.name, 'users', t.ownerName + ' · 版本 ' + t.revision, t.id))
          .join(''),
      )
  } catch (e) {
    if (intent === current()) toast(e.message)
  }
}
const routeOnly = (t) => ({
  title: t.title,
  city: t.city,
  startDate: t.startDate,
  endDate: t.endDate,
  days: t.days,
  notes: t.notes,
})
const sharedPayload = (t) => ({ ...routeOnly(t), ...(t.poll ? { poll: t.poll } : {}) })
function connect(t, r) {
  t.shared = { id: r.id, revision: r.revision }
  save()
}
function importCloud(r) {
  create({ ...sharedPayload(r.payload), shared: { id: r.id, revision: r.revision } })
}
async function collaboration(id) {
  const t = trip(id)
  if (!t.shared?.id) {
    show(
      '共享行程',
      '<p>创建共享副本后，成员可共同编辑路线、日期、备注与投票（含昵称）。照片、票夹和个人账单不进入共享副本。</p>' +
        buttons(btn('createCloud', '创建共享副本', 'users', 'primary', id)) +
        row('account', '登录账号', 'user'),
    )
    return
  }
  show('共享行程', '<p>正在读取成员…</p>')
  const intent = current()
  let r
  try {
    r = await sync('trips/' + t.shared.id)
  } catch (e) {
    if (intent === current()) show('共享行程', row('account', '登录账号', 'user', e.message))
    return
  }
  if (intent !== current()) return
  const owner = r.role === 'owner'
  show(
    '共享行程',
    `<p>本机版本 ${Number(t.shared.revision)}　共享版本 ${r.revision}</p>` +
      row('sendRoute', '上传本机路线', 'send-to-back', '使用版本校验，冲突时请先读取最新副本') +
      row('copyRoute', '读取云端为新副本', 'download') +
      (owner ? row('invite', '生成新邀请码', 'user-plus', '有效期 24 小时，之前的码会失效') : '') +
      '<h3>同行成员</h3>' +
      r.members
        .map((m) =>
          owner && m.role !== 'owner'
            ? row('kick', m.name, 'user', '移除成员', m.id)
            : `<p>${esc(m.name)} · ${m.role === 'owner' ? '创建者' : '成员'}</p>`,
        )
        .join('') +
      row('leaveCloud', owner ? '解散共享行程' : '退出共享行程', 'trash-2'),
  )
  const prefix = 'trips/' + r.id
  actions.sendRoute = () =>
    confirmAction('上传路线', '上传后，同行人可以读取路线、备注和投票昵称。', '上传', async () => {
      let v
      try {
        v = await sync(prefix, { revision: t.shared.revision, payload: sharedPayload(t) })
      } catch (e) {
        if (e.status !== 409) throw e
        await back()
        toast('同行人已修改行程，请读取最新副本再编辑。本机改动已保留。')
        return
      }
      connect(t, { id: r.id, revision: v.revision })
      await back()
    })
  actions.copyRoute = () => importCloud(r)
  actions.invite = async () => {
    const invite = await sync(prefix + '/invite', {})
    if (intent === current())
      view(() =>
        show(
          '同行邀请码',
          `<div class="lead"><h3>${esc(invite.code)}</h3><p>24 小时内有效，请仅告知同行人。</p></div>`,
          'compact',
        ),
      )
  }
  actions.kick = (uid) =>
    confirmAction('移除成员', '对方将无法再访问这条行程。', '移除', async () => {
      await sync(prefix + '/remove', { uid })
      await back()
    })
  actions.leaveCloud = () =>
    confirmAction(
      owner ? '解散行程' : '退出行程',
      '本机副本将保留，操作无法撤销。',
      '确认',
      async () => {
        await sync(prefix + (owner ? '/delete' : '/leave'), { revision: r.revision })
        delete t.shared
        save()
        close()
      },
    )
}
Object.assign(actions, {
  planPlace(place) {
    view(() =>
      show(
        '加入行程',
        `<div class="travel-art trip-art"><span>DESTINATION</span><h3>${esc(place)}</h3></div>` +
          row('exploreAt', '让 AI 安排行程', 'sparkles', '', place) +
          row('newAt', '以这里为目的地手动新建', 'plus', '', place) +
          db.itineraries
            .map((t) => row('dayAt', name(t), 'ticket', summary(t), JSON.stringify([t.id, place])))
            .join(''),
        'compact',
      ),
    )
  },
  newAt: (place) => view(() => editTrip('', place)),
  dayAt(data) {
    const [id, place] = JSON.parse(data),
      t = normalize(trip(id))
    view(() => {
      show(
        '选择哪一天',
        '<h3>' +
          esc(place) +
          '</h3>' +
          t.days
            .map((d, i) =>
              row(
                'putStop',
                '第 ' + (i + 1) + ' 天',
                'plus',
                d.stops.map((s) => s.name).join(' → ') || '还没有安排',
                i,
              ),
            )
            .join(''),
        'compact',
      )
      actions.putStop = (i) => {
        const stops = t.days[i].stops
        if (stops.some((s) => s.name === place)) return toast('这一天已经有该地点')
        stops.push({ name: place, done: false, time: '', address: '', note: '' })
        save()
        close()
        run('trip', id)
        toast('已加入第 ' + (+i + 1) + ' 天')
      }
    })
  },
  trips: () => view(tripList),
  trip: (id) => view(() => detail(id)),
  editTrip: (id) => view(() => editTrip(id)),
  saveTrip(id, el, v) {
    checkDates(v)
    if (!v.startDate && v.endDate) return toast('请补上出发日期，或者一起清空两个日期。')
    v.budget = Number(v.budget)
    const len = v.startDate && v.endDate ? gapDays(v.endDate, v.startDate) + 1 : 1
    if (!Number.isInteger(len) || len < 1 || len > 366) return toast('单次行程请设在一年内')
    if (id) {
      const t = normalize(trip(id))
      const days = resizeTrip(t.days, v.startDate && v.endDate ? len : t.days.length)
      const next = stampDays({ ...t, ...v, days: days.map((d) => ({ ...d })) })
      Object.assign(t, next)
      t.updatedAt = Date.now()
      save()
      back()
    } else create({ ...v, days: Array.from({ length: len }, () => ({ stops: [] })) })
  },
  shareText: (id) =>
    view(() => {
      const t = trip(id)
      const text = [
        name(t),
        summary(t),
        ...t.days.map(
          (d, i) =>
            '第 ' +
            (i + 1) +
            ' 天　' +
            d.stops.map((s) => [s.time, s.name].filter(Boolean).join(' ')).join(' → '),
        ),
        t.notes,
      ]
        .filter(Boolean)
        .join('\n')
      show(
        '行程文本',
        '<textarea aria-label="行程文本" rows="9" readonly>' +
          esc(text) +
          '</textarea>' +
          buttons(btn('copyText', '复制文本', 'ticket', 'primary')),
      )
      actions.copyText = async () => {
        await navigator.clipboard.writeText(text)
        toast('已复制行程')
      }
    }),
  weatherAt: (city) => run('weather', { city }),
  weather: (id) =>
    view(async function forecast() {
      const t = typeof id === 'string' ? trip(id) : id
      show('目的地天气', '<p>正在查询 ' + esc(t.city) + ' 的天气…</p>')
      try {
        const cities = await request('journal/cities.json')
        const coords =
          cities[t.city?.replace(/市$/, '')] ||
          cities[{ 黔东南: '凯里', 黔西南: '兴义', 黔南: '都匀' }[t.city]]
        if (!coords) throw Error()
        const [lat, lng] = coords
        const { daily } = await request(
          'https://api.open-meteo.com/v1/forecast?latitude=' +
            lat +
            '&longitude=' +
            lng +
            '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto',
        )
        if (current() !== forecast) return
        show(
          t.city + ' · 天气',
          daily.time
            .map(
              (d, i) =>
                '<h3>' +
                d +
                '</h3><p>' +
                daily.temperature_2m_min[i] +
                ' – ' +
                daily.temperature_2m_max[i] +
                ' ℃　降水概率 ' +
                (daily.precipitation_probability_max[i] ?? '—') +
                '%</p>',
            )
            .join('') +
            '<p>数据来自 <a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a></p>',
        )
      } catch {
        if (current() === forecast)
          show('目的地天气', empty('sun', '暂时没有预报', '请检查目的地城市和网络连接。'))
      }
    }),
  checklist: (id) => view(() => ledger(trip(id), 'checklist')),
  expenses: (id) => view(() => ledger(trip(id), 'expenses')),
  navigate: (q) =>
    window.open('https://uri.amap.com/search?keyword=' + encodeURIComponent(q), '_blank', 'noopener'),
  removeTrip(id) {
    confirmAction('移除行程', '仅移除本机行程，不会删除回忆和共享副本。', '移除', () => {
      db.itineraries.splice(db.itineraries.indexOf(trip(id)), 1)
      if (db.settings.wallet) delete db.settings.wallet[id]
      save()
      close()
    })
  },
  async demoPlan(i, el) {
    const data = await request('demo/explore.json')
    if (el.isConnected) plan({ ...data, demo: true }, { startDate: weekend() })
  },
  nearby(id) {
    const t = trip(id)
    view(() =>
      show(
        '看看附近',
        row('tripMap', '地图上看附近', 'map', '定位后按距离查看，支持随行朗读', id) +
          row('navigate', '在高德地图查找附近景点', 'map-pin', t.city, t.city + ' 景点') +
          t.pois
            .slice(0, 20)
            .map((p) => row('navigate', p.name, 'map-pin', p.address, t.city + ' ' + p.name))
            .join(''),
      ),
    )
  },
  guideCity: () =>
    view(() =>
      show(
        '按地点听讲解',
        form(
          'guideLocation',
          field('city', '城市', db.settings.lastCity) +
            field('name', '地点', '', 'text', 'required maxlength="60"'),
          '下一步',
        ),
        'compact',
      ),
    ),
  guideLocation: (i, el, v) => run('placeGuide', JSON.stringify([v.city, v.name])),
  placeGuide(data) {
    const [city, name] = JSON.parse(data)
    view(() => {
      show(
        '地点讲解',
        `<div class="travel-art guide-art"><span>LOCAL GUIDE</span><h3>${esc(name)}</h3><p>${esc(city)}</p></div>` +
          form(
            'guideByName',
            select('style', '讲给谁听', ['旅行者', '小朋友', '历史爱好者']) +
              select('length', '讲解长度', ['简要', '详细']) +
              select('lang', '语言', ['中文', 'English']) +
              '<p>将地点名称和讲解偏好发给配置的 AI 服务。生成内容请结合现场信息核对。</p>',
            '开始讲解',
          ),
      )
      actions.guideByName = async (i, el, v) => {
        const guide = { title: name, place: { name, city } }
        const r = await request('/api/ai/guide/followup', {
          guide,
          question: `请用${v.lang}给${v.style}做一段${v.length}的地点导览，区分史实和传说。不确定的内容请明确说明。`,
          history: [],
        })
        if (!el.isConnected) return
        const g = {
          ...guide,
          city,
          summary: r.answer,
          spoken: r.answer,
          lang: v.lang,
          facts: r.facts,
          legends: r.legends,
          sources: r.sources,
          id: uid(),
          createdAt: Date.now(),
        }
        db.guides.unshift(g)
        save()
        view(() => guideDetail(g), true)
      }
    })
  },
  guidePhoto: (id) => view(() => guidePage(id)),
  guideLibrary: () => view(() => guidePage()),
  async explain(id, el) {
    const s = db.stickers.find((o) => o.id === id)
    if (!s || s.privateOnly) return
    const data = await request('/api/ai/guide', {
      image: s.photo || s.frame,
      city: s.city || '',
      place: s.place || '',
    })
    const g = { ...data.guide, stickerId: id, id: uid(), createdAt: Date.now() }
    db.guides.unshift(g)
    save()
    if (el.isConnected) view(() => guideDetail(g))
  },
  guideDetail: (id) => view(() => guideDetail(db.guides.find((g) => g.id === id))),
  async demoGuide(i, el) {
    const data = await request('demo/guide.json')
    if (el.isConnected) view(() => guideDetail(data.guide, true))
  },
  copyLink(id) {
    const raw = JSON.stringify({ v: 1, ...routeOnly(trip(id)) })
    const url =
      location.href.split('#')[0] +
      '#trip=' +
      btoa(unescape(encodeURIComponent(raw)))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replace(/=+$/, '')
    view(() =>
      show(
        '行程链接',
        `<p>链接包含路线、日期与备注，持有者可查看。只发给可信的同行人。</p><textarea readonly aria-label="行程链接">${esc(url)}</textarea>` +
          buttons(btn('copy', '复制链接', 'ticket', 'primary')),
      ),
    )
    actions.copy = async () => {
      await navigator.clipboard.writeText(url)
      toast('链接已复制')
    }
  },
  sharedLink() {
    if (!location.hash.startsWith('#trip=')) return
    const raw = location.hash.slice(6).replaceAll('-', '+').replaceAll('_', '/')
    history.replaceState(null, '', location.pathname + location.search)
    try {
      const t = JSON.parse(decodeURIComponent(escape(atob(raw))))
      if (
        t.v !== 1 ||
        !Array.isArray(t.days) ||
        !t.days.every(
          (d) => Array.isArray(d.stops) && d.stops.every((s) => s && typeof s.name === 'string'),
        )
      )
        throw Error()
      confirmAction('导入行程', String(name(t)) + ' 会保存为独立副本。', '导入', () =>
        create(routeOnly(t)),
      )
    } catch {
      toast('行程链接无效')
    }
  },
  shared: () => view(shared),
  async join(i, el, v) {
    const r = await sync('trips/join', v)
    if (el.isConnected) importCloud(r)
  },
  async cloudTrip(id, el) {
    const r = await sync('trips/' + id)
    if (el.isConnected) importCloud(r)
  },
  collab: (id) => view(() => collaboration(id)),
  async createCloud(id, el) {
    const t = trip(id)
    const r = await sync('trips/create', { payload: sharedPayload(t) })
    connect(t, r)
    if (el.isConnected) await redraw()
  },
})
