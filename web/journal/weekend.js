import { db, save, today, uid, source, photos, cleanDate } from './state.js'
import { $, btn, actions, view, show, run, esc, toast, row, icon } from './ui.js'
import { dateAt, dateLabel, weekend, stampDays } from './calendar.js'
import { schedule, sample, places, clock, pairPhotos } from './outings.js'

const photo = (name) => 'journal/notes/' + name + '.webp'
const num = (label, key, value, unit) =>
  `<label>${label}<span><input type="number" step="1" min="0" max="${key === 'buffer' ? 600 : 99999}" name="${key}" value="${value}" required>${unit}</span></label>`
function outings() {
  const drafts = places.map((_, i) => sample(i))
  const shared = { date: weekend() }
  let o = { ...drafts[0], ...shared }
  let open = false,
    saved
  function render() {
    const p = places[o.which]
    show(
      '周末出走',
      `<div class="outing">
      <section class="out-scene">
      <div class="out-print"><img src="${photo(p.cover)}" alt="${p.area}"><span>贵州　/　${p.city}</span><strong>${dateLabel(o.date)}</strong></div>
      <div class="out-switch">${places.map((place, i) => btn('outingPlace', place.area, '', '', i, 'aria-pressed="' + (i === o.which) + '"')).join('')}</div>
      <h3>${p.title}</h3><p>${p.brief}</p>
      <div class="out-book">${btn(
        'readOuting',
        `<span class="mini-leaves">${p.stops
          .slice(0, 3)
          .map((s) => `<img src="${photo(s[1])}" alt="">`)
          .join(
            '',
          )}</span><span>翻看这趟的样书<small>用示例照片在本机绘制</small></span>${icon('arrow', 18)}`,
      )} </div>
      </section>
      <section class="out-plan">
        <div class="out-label">一日路线　/　从第一站开始${btn('outReset', '重置', '', 'link')}</div>
        <div class="out-controls">
          <label>出游日期<input type="date" name="date" value="${o.date}" min="${today()}" required></label>
          <label>第一站<input type="time" name="start" value="${o.start}" required></label>
          <label>最晚到家<input type="time" name="by" value="${o.by}" required></label>
        </div>
        <div id="out-route"></div>
        <div class="out-controls out-primary">${num('每人预算', 'budget', o.budget, '元') + num('预留返程', 'buffer', o.buffer, '分钟')}</div>
        <details class="out-cost" ${open ? 'open' : ''}><summary>调整预估花费 <span>${[o.ride, o.entry, o.food].join(' + ')} 元起</span></summary>
        <div class="out-controls">${num('交通', 'ride', o.ride, '元') + num('门票', 'entry', o.entry, '元') + num('餐食', 'food', o.food, '元') + num('可选末站', 'extra', o.extra, '元')}</div></details>
        <div id="out-balance" aria-live="polite"></div>
        <div class="buttons">${btn('useOuting', '存入行程', 'check', 'primary') + btn('discussOuting', '交给导游调整', 'chat')}</div>
        <p class="out-note">示例按每人估算，含站间转场和返程预留。没有查询实时路况、营业时间或票价，出发前请核实。</p>
      </section></div>`,
      'wide weekend',
    )
    const session = $('.out-plan')
    const check = () =>
      [...session.querySelectorAll('input')].every((input) => input.checkValidity())
    const refresh = () => {
      session.querySelector('[name=date]').min = today()
      const good = check()
      for (const key of ['useOuting', 'discussOuting']) $('[data-do=' + key + ']').disabled = !good
      if (!good) {
        $('#out-balance').textContent = '请填写有效的日期、时间和非负整数。'
        return
      }
      const r = schedule(o)
      $('.out-print strong').textContent = dateLabel(o.date)
      $('.out-cost summary span').textContent =
        `交通 ${o.ride} · 票 ${o.entry} · 餐 ${o.food}${o.short ? '' : ' · 另 ' + o.extra}`
      $('#out-route').innerHTML =
        r.times
          .map(
            (s, i) =>
              `<div><time>${s.time}</time><i></i><b>${s.name}</b><small>${s.duration} 分钟</small></div>`,
          )
          .join('') +
        btn(
          'outToggle',
          o.short
            ? '加回 ' + p.stops[3][0]
            : '去掉末站 · 提前 ' + (p.stops[3][2] + r.times.at(-1).transfer) + ' 分钟到家',
          '',
          'link',
        )
      const ahead = r.slack >= 0
      const cheaper = r.remaining >= 0
      const alt = schedule({ ...o, short: true })
      const cut = !o.short && (!ahead || !cheaper) && alt.slack >= 0 && alt.remaining >= 0
      $('#out-balance').innerHTML =
        `<div class="out-result"><div class="${cheaper ? '' : 'over'}"><strong>¥${r.cost}</strong>${cheaper ? '余' : '超'} ¥${Math.abs(r.remaining)}</div>
        <div class="${ahead ? '' : 'over'}"><strong>${r.arrival >= 1440 ? '次日 ' : ''}${clock(r.arrival)}</strong>${ahead ? '提前' : '晚到'} ${Math.abs(r.slack)} 分</div></div>` +
        (cut
          ? btn(
              'outToggle',
              `去掉末站就够了 · ${r.cost > alt.cost ? '省 ¥' + (r.cost - alt.cost) + ' / ' : ''}提前 ${r.arrival - alt.arrival} 分钟`,
              'refresh-cw',
              'out-fix',
            )
          : !ahead || !cheaper
            ? '<p>仍有冲突，可以提前出发、调整花费或请导游重新安排。</p>'
            : '')
      $('[data-do=useOuting]').disabled = !cheaper || !ahead
    }
    session.oninput = (e) => {
      const input = e.target
      if (!input.name) return
      o[input.name] = input.type === 'number' ? +input.value : input.value
      if (input.checkValidity() && ['date', 'budget', 'buffer', 'by'].includes(input.name))
        shared[input.name] = o[input.name]
      refresh()
    }
    $('.out-cost').ontoggle = (e) => {
      open = e.target.open
    }
    actions.outToggle = () => {
      o.short = !o.short
      refresh()
    }
    actions.outReset = () => {
      for (const key of ['budget', 'buffer', 'by']) delete shared[key]
      shared.date = weekend()
      places.forEach((_, i) => {
        drafts[i] = sample(i)
      })
      o = { ...drafts[o.which], ...shared }
      render()
    }
    actions.outingPlace = (i) => {
      if (+i === o.which) return
      if (!check()) return toast('请先补全日期、时间和费用，或重置示例。')
      drafts[o.which] = { ...o }
      o = { ...drafts[+i], ...shared }
      render()
    }
    const toPlan = () => {
      const estimates = schedule(o)
      return stampDays({
        city: p.city,
        title: p.area + '一日记',
        startDate: o.date,
        budget: o.budget,
        notes: `出游估算每人 ¥${estimates.cost}，${o.by} 前到家，预留 ${o.buffer} 分钟返程。费用待核实。`,
        days: [
          {
            theme: p.title,
            stops: estimates.times.map((s, i) => ({
              name: s.name,
              time: s.time,
              note: `${s.transfer ? '转场 ' + s.transfer + ' 分钟，' : ''}停留 ${s.duration} 分钟`,
              done: false,
              ...(s.name === p.area ? { art: p.art } : {}),
            })),
          },
        ],
      })
    }
    actions.useOuting = () => {
      const plan = toPlan()
      const key = JSON.stringify(plan)
      if (saved?.key === key && db.itineraries.some((t) => t.id === saved.id))
        return run('trip', saved.id)
      const trip = { ...plan, id: uid(), source: 'weekend', createdAt: Date.now() }
      db.itineraries.unshift(trip)
      try {
        save()
      } catch (e) {
        db.itineraries.shift()
        throw e
      }
      saved = { key, id: trip.id }
      run('trip', trip.id)
    }
    actions.discussOuting = () => run('chatOuting', toPlan())
    actions.readOuting = () =>
      run(
        'paperDraft',
        p.stops.slice(0, o.short ? 3 : 4).map(([place, img, , , title, note, aside], i) => ({
          title,
          place,
          city: p.city,
          photo: photo(img),
          note,
          aside,
          palette: img.endsWith('night') ? '夜色' : i === 1 ? '青绿' : '暖棕',
          brush: i === 1 ? '建筑' : '静物',
        })),
        { title: p.title, preface: p.preface, sample: true },
      )
    refresh()
  }
  view(render)
}

function recap(id) {
  const trip = () => db.itineraries.find((t) => t.id === id)
  const selected = new Set(),
    notes = new Map()
  const seen = new Set()
  function render() {
    const t = trip()
    if (!t) return toast('这段行程已移除')
    const available = photos()
      .filter((s) => !s.privateOnly)
      .reverse()
    const clean = available.map((p) => ({ ...p, date: cleanDate(p) }))
    const matched = pairPhotos(t, clean, dateAt)
    const include = new Set(matched.map((m) => m.photo.id))
    const newlyTaken = matched.filter((m) => !seen.has(m.photo.id))
    for (const m of newlyTaken) {
      seen.add(m.photo.id)
      if (selected.size < 24) selected.add(m.photo.id)
    }
    for (const sid of selected) if (!available.some((s) => s.id === sid)) selected.delete(sid)
    const stops = t.days.flatMap((d) => d.stops || [])
    const paid =
      (t.expenses || []).reduce(
        (sum, e) => sum + (e.paid === false ? 0 : Math.round(e.amount * (+e.rate || 1) * 100)),
        0,
      ) / 100
    const due =
      (t.expenses || []).reduce(
        (sum, e) => sum + (e.paid === false ? Math.round(e.amount * (+e.rate || 1) * 100) : 0),
        0,
      ) / 100
    const remain = Math.round(((+t.budget || 0) - paid - due) * 100) / 100
    const title = t.title || t.city + '手记'
    const other = available.filter((p) => !include.has(p.id))
    const byId = new Map(available.map((s) => [s.id, s]))
    const tile = (s, why) =>
      btn(
        'recapPick',
        `<img loading="lazy" alt=""><b>${esc(s.place || s.city || s.title || '照片')}</b><small>${esc(why)}</small><span></span>`,
        '',
        '',
        s.id,
        'aria-pressed="' + selected.has(s.id) + '"',
      )
    const visits = t.days
      .map(
        (day, i) =>
          `<section><h4>${dateLabel(dateAt(t.startDate, i)) || '第 ' + (i + 1) + ' 天'}</h4>${(day.stops || []).map((s, j) => `<div class="rc-stop">${icon(s.done ? 'check' : 'map-pin', 17)}<span>${esc(s.name)}<small>${s.done ? '已到访' : '计划中'}</small></span>${btn('recapCamera', '拍照', 'camera', 'link', i + '-' + j)} </div>`).join('')}</section>`,
      )
      .join('')
    show(
      '旅程总结',
      `<div class="recap"><section class="rc-card"><small>我的行程　/　${esc(t.city)}</small><h3>${esc(title)}</h3><p>${esc([t.startDate, t.endDate !== t.startDate ? t.endDate : ''].filter(Boolean).join(' — '))}</p>
      <div class="rc-numbers"><b>${stops.filter((s) => s.done).length} / ${stops.length}<small>到访站点</small></b><b>${matched.length}<small>匹配照片</small></b><b>¥${paid.toFixed(2)}<small>已付</small></b></div>
      <p>待付 ¥${due.toFixed(2)} ${+t.budget ? '· ' + (remain < 0 ? '超出' : '预算余') + ' ¥' + Math.abs(remain).toFixed(2) : ''}</p>
      <div class="buttons">${btn('splitBill', '看分账', 'ticket', '', id) + btn('tripMap', '看路线', 'map', '', id)}</div>
      <details class="rc-more"><summary>沿途拍照 · ${stops.length} 站</summary>${visits}</details>
    </section>
    <section class="rc-pages"><h3>把这一程装进书里</h3><p>按行程日期和地点找到了 ${matched.length} 张照片。可手动增减，按拍摄时间排书，已排除私密照片。</p>
      <div class="rc-grid">${matched.map(({ photo: p, confirmed }) => tile(p, confirmed ? '同日同站' : '同日同城')).join('')}</div>
      ${other.length ? `<details class="rc-more" ${matched.length ? '' : 'open'}><summary>从其余 ${other.length} 张中补选</summary><div class="rc-grid">${other.map((s) => tile(s, cleanDate(s))).join('')}</div></details>` : ''}
      ${!available.length ? row('makeStory', '从设备选照片', 'image', '也能直接在本机绘制') : ''}
      <div id="rc-words"></div>
      <div class="buttons">${btn('recapPrint', '直接成书', 'book-open', 'primary') + btn('recapGPT', '交给 AI 编排', 'sparkles')}</div>
      <p>直接成书只用本机画笔和你的文字。AI 编排会先打开选图页，确认后才开始生成。</p>
      ${row('pinTrip', '把路线贴进手账', 'pencil', '仅保留地点与日期，不包含账单') + row('album', '回看全部照片', 'image')}
    </section></div>`,
      'wide',
    )
    for (const el of document.querySelectorAll('[data-do=recapPick]')) {
      const s = byId.get(el.dataset.id)
      if (s) el.querySelector('img').src = source(s)
    }
    const chosen = () =>
      available.filter((s) => selected.has(s.id) && !s.privateOnly && db.stickers.includes(s))
    const update = () => {
      const list = chosen()
      for (const el of document.querySelectorAll('[data-do=recapPick]')) {
        const i = list.findIndex((s) => s.id === el.dataset.id)
        el.setAttribute('aria-pressed', i >= 0)
        el.lastElementChild.textContent = i >= 0 ? i + 1 : '+'
      }
      for (const a of ['recapPrint', 'recapGPT']) $('[data-do=' + a + ']').disabled = !list.length
      $('#rc-words').innerHTML = list.length
        ? `<div class="rc-note"><label>给这趟旅行留一句话 · 已选 ${list.length} 张<input name="recap-note" maxlength="80" placeholder="比如，记得那天一起躲过的雨" value="${esc(notes.get(id) || '')}"></label></div>`
        : ''
      if (list.length) $('[name=recap-note]').oninput = (e) => notes.set(id, e.target.value)
    }
    actions.recapPick = (sid) => {
      if (selected.has(sid)) selected.delete(sid)
      else if (selected.size < 24) selected.add(sid)
      else return toast('一本最多 24 张，先取消一张。')
      update()
    }
    actions.recapCamera = (key) => {
      const [i, j] = key.split('-')
      run('cameraAt', { city: t.city, place: t.days[i].stops[j].name, province: t.province || '' })
    }
    actions.recapPrint = () => run('paperDraft', chosen(), { title, preface: notes.get(id) })
    actions.recapGPT = () => run('recapStory', chosen(), notes.get(id) || '')
    actions.pinTrip = () =>
      run(
        'noteFrom',
        [title, t.startDate, ...t.days.map((d) => d.stops.map((s) => s.name).join(' → '))]
          .filter(Boolean)
          .join('\n'),
      )
    update()
  }
  view(render)
}
Object.assign(actions, { weekend: outings, summary: recap })
