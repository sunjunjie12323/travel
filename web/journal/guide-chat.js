import { dateAt, stampDays } from './calendar.js'
import { readMemory, remember, defaultsFor } from './guide-memory.js'
import { wantsOffers, fromPlan, lookup, offersHTML, bindOffers, editOffers } from './booking.js'
import {
  shouldAdvise,
  recommend,
  itineraryPrompt,
  adviceContext,
  criteriaText,
  needsPlan,
  fitArrival,
  cleanDraft,
  adviceHTML,
  choicesHTML,
  savedAdvice,
} from './advisor.js'
import { db, request, save, today, uid } from './state.js'
import {
  $,
  actions,
  back,
  btn,
  cleanup,
  confirmAction,
  current,
  esc,
  field,
  form,
  icon,
  redraw,
  row,
  run,
  show,
  toast,
  tool,
  view,
} from './ui.js'

const comparePrefix = '帮我比较以下报价'
const tripById = (id) => db.itineraries.find((t) => t.id === id)
const clone = (v) => structuredClone(v)
const emptyDay = () => ({ theme: '', stops: [] })
const route = (t) => ({
  title: t.title || '',
  city: t.city || '',
  origin: t.origin || '',
  startDate: t.startDate || '',
  budget: t.budget || '',
  maxPrice: t.maxPrice || '',
  suggestion: t.suggestion,
  days: t.days?.length ? clone(t.days) : [emptyDay()],
})
const identity = (t) => JSON.stringify(route(t))
const title = (p) => p.title || p.city + '之旅'
const prefs = (mem) => {
  const { from, topic, pace, price } = db.settings.preferences || {}
  return { from, topic, pace, price, ...(mem ? defaultsFor(mem) : {}) }
}
// Only the itinerary the user is working on goes into the conversation.
function context(p, day) {
  if (!p) return null
  return {
    title: p.title,
    city: p.city,
    origin: p.origin,
    startDate: p.startDate,
    budget: p.budget,
    maxPrice: p.maxPrice,
    focusDay: day + 1,
    count: p.days.length,
    days: p.days.map((d, i) => ({
      day: i + 1,
      theme: d.theme,
      stops: d.stops.map(({ name, time, note, done }) => ({
        name,
        time,
        note: note?.slice(0, 140),
        done: !!done,
      })),
    })),
  }
}
function mergeRoute(before, patch) {
  const { days, count, ...fields } = patch
  const old = before || route({})
  const moved =
    fields.city && old.city && fields.city.replace(/市$/, '') !== old.city.replace(/市$/, '')
  const next = {
    ...old,
    ...fields,
    days: Array.from({ length: count }, (_, i) => old.days[i] || emptyDay()),
  }
  for (const changed of days) {
    const i = changed.day - 1
    const original = moved ? emptyDay() : old.days[i] || emptyDay()
    const remaining = original.stops.slice()
    const stops = changed.stops.map((s) => {
      const match = remaining.findIndex((x) => x.name === s.name)
      if (match < 0) return s
      const prev = remaining.splice(match, 1)[0]
      return prev.done ? prev : { ...prev, ...s }
    })
    // Already visited stops are a record of the journey. Protect them even on a shortened trip.
    original.stops.forEach((s, k) => {
      if (s.done && remaining.includes(s)) stops.splice(k, 0, s)
    })
    next.days[i] = { ...original, theme: changed.theme, stops }
  }
  if (old.days.some((d, i) => (moved || i >= count) && d.stops.some((s) => s.done)))
    throw Error('这次调整会移除已打卡的地点。可以保留这些天，或另开一段新行程。')
  if (moved && !patch.title) next.title = ''
  return next
}

// Keep the active thread when the sheet closes. Drafts are never part of shared trip payloads.
let active
export const hasGuideDraft = () => !!(active?.input || active?.changed || active?.messages.length)
function start({ trip, plan, prompt = '', day = 0 } = {}) {
  const state = {
    id: trip?.id,
    baseline: trip && identity(trip),
    draft: trip ? route(trip) : plan,
    input: prompt,
    day,
    messages: [],
    changed: !!plan,
  }
  openChat(state)
}
function openChat(state) {
  active = state
  const render = () => {
    active = state
    const p = state.draft
    const chat = state.messages.length || p || state.error
    const latest = state.messages.at(-1)
    const shopping = !state.busy && !state.error && state.shopping
    const advice = !state.busy && !state.error && state.advice
    const recent =
      db.itineraries.find(
        (t) => t.startDate && t.startDate <= today() && (t.endDate || t.startDate) >= today(),
      ) || db.itineraries[0]
    const bubble = (m, i) =>
      `<div class="talk ${m.role}">${m.role === 'assistant' ? icon('sparkles', 18) : ''}<p>${esc(m.content)}</p>${m.role === 'assistant' && window.speechSynthesis ? tool('chatRead', '朗读或停止', 'sound', i) : ''}</div>`
    const intro = `<div class="chat-welcome">
      <div class="guide-view"><span>${icon('compass', 18)} 素旅记</span>
      <h3>下一站，想去哪儿？</h3>
      <p>告诉我想怎么度过这几天。<br>我来选车和住处，再安排每天去哪玩。</p></div>
      <div class="guide-ideas">${recent ? btn('chatTrip', '调整「' + esc(title(recent).slice(0, 14)) + '」' + icon('arrow', 16), 'ticket', '', recent.id) : ''}${[
        ['明天从贵阳去北京玩三天，列车价格适中，酒店口碑好又不贵', 'ticket'],
        ['明天上海去杭州，车票选最便宜的，酒店住舒服点', 'moon'],
        ['贵阳玩两天，想看天河潭，吃点当地小吃', 'map-pin'],
        ['给我讲讲甲秀楼的故事', 'sound'],
      ]
        .map(([q, sym]) => btn('chatExample', esc(q) + icon('arrow', 16), sym, '', q))
        .join('')}</div>
      ${btn('weekend', '试算周末预算和返程' + icon('chevron-right', 15), 'clock', 'memory-link')}
      ${btn('guideMemory', '导游记忆' + icon('chevron-right', 15), 'sparkles', 'memory-link')}
      </div>`
    const log = state.messages.map(bubble).join('')
    const issue = state.error
      ? `<div class="chat-error" role="alert">${esc(state.error)}${btn('chatRetry', '重试', 'refresh-cw', 'link')}</div>`
      : ''
    const pending = state.busy
      ? `<div role="status" class="chat-thinking">${icon('sparkles', 17)}<span>${state.advising ? '正在比较票价、路程和住宿…' : state.searching ? '正在向飞猪查询报价…' : '正在思考你的安排…'}</span>${btn('chatCancel', '停止', '', 'link')}</div>`
      : ''
    const hint = advice
      ? advice.question
        ? '直接告诉我出发地或日期'
        : '比如票再便宜点，酒店住好点'
      : shopping
        ? shopping.question
          ? '直接回复，或点修改补全条件'
          : shopping.tab === 'hotel'
            ? '比如住两晚，每晚 300 以内'
            : '比如只看明天上午的'
        : p
          ? '想怎么改？比如第二天晚点出发'
          : '告诉我想去哪儿、怎么玩…'
    show(
      'AI 导游',
      `<div id="chatLog" role="log" aria-live="polite">
      ${chat ? log : intro}${pending || issue}
      ${shopping ? offersHTML(shopping) : ''}
      ${advice ? adviceHTML(advice, p) : ''}
      ${p ? itinerary(state) : ''}
      </div>
      <div class="chat-footer">
        <form data-do="chatSend" id="chatForm">
          <textarea name="message" aria-label="和 AI 导游对话" placeholder="${hint}" maxlength="1200" rows="1" required>${esc(state.input)}</textarea>
          <button type="submit" class="primary" aria-label="发送" ${state.busy ? 'disabled' : ''}>${icon('arrow', 23)}</button>
        </form>
        <div class="chat-options">
          ${btn('chatTools', '更多', 'plus', 'link')}
          ${state.busy ? '' : btn('offerOpen', '单独查价', 'ticket', 'link')}
          <small>${state.local ? '本地备用模型' : state.model === 'gpt-6.3-astra' ? 'GPT 6.3 · 低强度' : '724codes 接收对话与偏好'}<br>${state.model ? '724codes 规划 · 飞猪查价' : '查价向飞猪发送出行条件'}</small>
        </div>
      </div>`,
      'travel-chat',
    )
    if (shopping) bindOffers(state)
    if (advice) {
      const picture = $('.pick-room img')
      if (picture) {
        picture.onerror = () => picture.remove()
        if (picture.complete && !picture.naturalWidth) picture.remove()
      }
      actions.offerEdit = () => adjustAdvice(state)
    }
    const header = $('#panel header [data-do=close]')
    if (chat || state.input)
      header.insertAdjacentHTML('beforebegin', tool('chatNew', '新对话', 'chat'))
    const input = $('#chatForm textarea')
    if (!state.busy && !matchMedia('(pointer: coarse)').matches)
      input.focus({ preventScroll: true })
    const resize = () => {
      input.style.height = 'auto'
      input.style.height = Math.min(120, input.scrollHeight) + 'px'
    }
    input.oninput = () => {
      state.input = input.value
      resize()
    }
    input.onkeydown = (e) => {
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !e.isComposing &&
        e.keyCode !== 229 &&
        !matchMedia('(pointer: coarse)').matches
      ) {
        e.preventDefault()
        if (!state.busy) input.form.requestSubmit()
      }
    }
    resize()
    const scroll = $('#chatLog')
    if (chat) {
      const target =
        state.busy || issue
          ? $('.chat-thinking, .chat-error')
          : $('.advice') || $('.offer-panel') || $('.route-paper') || scroll.lastElementChild
      const lastAnswer = !issue && latest?.role === 'assistant' && target?.previousElementSibling
      if (target)
        scroll.scrollTop = Math.max(
          0,
          ((p || shopping || advice) && lastAnswer ? lastAnswer : target).offsetTop - 16,
        )
      const selected = $('.day-strip .on')
      if (selected)
        selected.parentElement.scrollLeft =
          selected.offsetLeft - selected.parentElement.offsetLeft - 12
    }
    const pendingRequest = state.busy
    cleanup(() => {
      if (pendingRequest && state.busy === pendingRequest) cancel()
      if (state.reading) {
        window.speechSynthesis.cancel()
        state.reading = null
      }
    })
  }
  function cancel() {
    state.busy?.abort()
    state.searching = false
    state.busy = null
    if (state.messages.at(-1)?.role === 'user') {
      const cancelled = state.messages.pop()
      state.input ||= cancelled.content
    }
  }
  function change(plan, day) {
    state.previous = {
      draft: state.draft,
      day: state.day,
      changed: state.changed,
      messages: state.messages.slice(0, state.busy ? -1 : undefined),
      advice: state.advice,
      unadjusted: state.unadjusted,
      protected: state.protected,
    }
    state.shopping = null
    state.advice = null
    state.unadjusted = null
    state.protected = true
    state.draft = plan
    state.day = Math.min(plan.days.length - 1, Math.max(0, day))
    state.changed = true
    state.error = ''
  }
  async function send(text, explicit) {
    const message = text.trim()
    if (!message || state.busy) return
    const comparing =
      !explicit &&
      (message.startsWith(comparePrefix) ||
        (/比较|怎么选|选哪|划算|更值/.test(message) &&
          (message.match(/(?:¥|￥)\s*\d+|\d+\s*(?:元|块)/g) || []).length >= 2))
    if (comparing && message === comparePrefix) return toast('请补充班次、价格或酒店条件')
    if (
      comparing &&
      /身份证|护照|订单号|手机号|验证码|密钥|密码|sk-|https?:|1[3-9]\d{9}|\d{17}[\dXx]/i.test(
        message,
      )
    )
      return toast('请先去掉个人信息、订单号和链接，只保留报价条件。')
    const controller = new AbortController()
    const history = state.messages
      .filter((m) => !m.private)
      .slice(-12)
      .map(({ role, content }) => ({ role, content }))
    const shopping = !comparing && (!!explicit || wantsOffers(message, state))
    const advising =
      !comparing && (!!explicit?.advisor || (!explicit && shouldAdvise(message, state, shopping)))
    state.advising = advising
    const mixed =
      !explicit && shopping && /规划|安排.{0,6}行程|制定.{0,5}路线|做.{0,5}攻略/.test(message)
    state.searching = shopping
    state.error = ''
    state.busy = controller
    state.input = ''
    state.messages.push({ role: 'user', content: message })
    render()
    try {
      const mem = await readMemory()
      if (state.busy !== controller || current() !== render) return
      const note = explicit ? null : await remember(message, mem)
      if (state.busy !== controller || current() !== render) return
      if (note) {
        state.messages.at(-1).private = true
        if (!note.trip) {
          state.messages.push({ role: 'assistant', content: note.answer, private: true })
          state.local = false
          state.model = null
          return
        }
        toast(note.answer)
      }
      const preferences = prefs(mem)
      state.local = false
      state.model = null
      if (comparing) {
        const status = $('.chat-thinking span')
        if (status) status.textContent = '正在比较你提供的价格和时间…'
        const conditions = state.advice?.advice ? criteriaText(state.advice) : ''
        const compareMessage =
          '只比较以下用户自行提供的报价，不改行程，不声称实时查询。按偏好给首选和次选，说明差价、交通时间和未包含的费用，缺失信息不要猜测。' +
          conditions +
          '\n' +
          message
        if (compareMessage.length > 1200)
          throw Error('报价内容过长，请分批发送，以免漏掉重要条件。')
        const data = await request(
          '/api/ai/travel-chat',
          {
            message: compareMessage,
            today: today(),
            history: [],
            preferences,
            plan: context(state.draft, state.day),
          },
          controller.signal,
        )
        if (state.busy !== controller || current() !== render) return
        state.model = data.model
        state.local = data.local
        state.messages.at(-1).private = true
        state.messages.push({
          role: 'assistant',
          content: '你提供的报价 · 仅供比较\n' + data.answer,
          private: true,
        })
        return
      }
      if (advising) {
        const result = await recommend(
          state,
          explicit ? '' : message,
          preferences,
          controller.signal,
          explicit,
        ).catch((err) => {
          if (controller.signal.aborted || (err.status && err.status < 500 && err.status !== 429))
            throw err
          return null
        })
        if (!result) {
          if (state.busy !== controller || current() !== render) return
          const fallback = await request(
            '/api/ai/travel-chat',
            {
              message,
              history,
              preferences,
              today: today(),
              plan: context(state.draft, state.day),
            },
            controller.signal,
          )
          if (state.busy !== controller || current() !== render) return
          if (fallback.plan) change(mergeRoute(state.draft, fallback.plan), 0)
          state.advice = null
          state.shopping = null
          state.local = fallback.local
          state.model = fallback.model
          state.messages.push({
            role: 'assistant',
            content: fallback.answer + '\n查价服务暂不可用，交通和住宿需另行核实。',
          })
          return
        }
        if (state.busy !== controller || current() !== render) return
        let generated = false
        let base = state.unadjusted || state.draft
        const q = result.query
        const different =
          base && q.city && base.city.replace(/市$/, '') !== q.city.replace(/市$/, '')
        if (different && state.id) throw Error('请新开对话规划另一个目的地，原行程会保留。')
        const rebuild = needsPlan(state, result, message)
        if (rebuild || (q.city && !result.question)) {
          const status = $('.chat-thinking span')
          if (status)
            status.textContent = rebuild
              ? '正在安排每天的游览和休息时间…'
              : '正在按你的要求调整建议…'
          const prompt = rebuild ? itineraryPrompt(result, message) : message
          let data
          try {
            data = await request(
              '/api/ai/travel-chat',
              {
                message: prompt,
                today: today(),
                history: different ? [] : history,
                preferences,
                advice: adviceContext(result, base, !rebuild),
                plan: null,
              },
              controller.signal,
            )
          } catch (err) {
            if (controller.signal.aborted) return
            result.answer += ' 导游模型暂未响应。'
          }
          if (state.busy !== controller || current() !== render) return
          if (data) {
            state.local = data.local
            state.model = data.model
            result.choice = data.choice
            if (
              rebuild &&
              data.plan &&
              data.plan.city?.replace(/市$/, '') === q.city.replace(/市$/, '')
            ) {
              const fresh = cleanDraft(data.plan, q)
              if (fresh.days.some((d) => d.stops.length)) {
                base = fresh
                generated = true
              }
            }
            if (!rebuild || generated) {
              result.answer = [
                data.answer,
                result.question && !data.answer.includes('？') ? result.question : '',
              ]
                .filter(Boolean)
                .join('\n')
            }
          }
          if (rebuild && !generated) result.answer += ' 游览路线暂未生成，可以说“重新规划”再试。'
        }
        if (base && (!different || generated) && (!q.stayOnly || q.localTour || state.draft)) {
          const protect = !generated && (state.protected || !!state.id)
          if (result.unavailable && !generated && state.draft) base = state.draft
          const next = fitArrival(base, result, protect)
          if (generated || identity(next) !== identity(state.draft)) {
            change(next, 0)
            state.protected = protect
            state.unadjusted = base
          }
        }
        state.advice = result
        state.shopping = null
        state.messages.push({ role: 'assistant', content: result.answer })
        return
      }
      const routeTask =
        !shopping || mixed
          ? request(
              '/api/ai/travel-chat',
              {
                message,
                today: today(),
                history,
                preferences,
                plan: context(state.draft, state.day),
              },
              controller.signal,
            )
          : null
      const query = explicit || state.shopping?.query || fromPlan(state.draft, preferences.from)
      const shopTask = shopping ? lookup(explicit ? '' : message, query, controller.signal) : null
      const [chat, offers] = await Promise.allSettled([routeTask, shopTask])
      if (state.busy !== controller || current() !== render) return
      const data = chat.value
      const result = offers.value
      if (result?.groups?.[state.shopping?.tab]?.items?.length && !mixed)
        result.tab = state.shopping.tab
      if (!data && !result) throw chat.reason || offers.reason
      if (data?.plan) {
        const next = mergeRoute(state.draft, data.plan)
        change(next, data.plan.days[0] ? data.plan.days[0].day - 1 : state.day)
      }
      if (data) {
        state.local = data.local
        state.model = data.model
      }
      state.advice = null
      state.shopping = result
      const answer = [
        data?.answer,
        result?.answer,
        chat.reason ? '路线暂未生成，可以稍后再试。' : '',
        offers.reason ? '暂时无法查价，可点“单独查价”重试。' : '',
      ]
        .filter(Boolean)
        .join('\n')
      state.messages.push({ role: 'assistant', content: answer })
    } catch (e) {
      if (state.busy !== controller) return
      state.error = navigator.onLine ? e.message : '当前离线，联网后可继续。'
      state.retry = message
      state.retryQuery = explicit
      state.messages.pop()
      state.input ||= message
    } finally {
      if (state.busy === controller) {
        state.busy = null
        state.searching = false
        state.advising = false
        if (current() === render) render()
      }
    }
  }
  state.send = send
  state.render = render
  state.cancel = cancel
  state.change = change
  view(render)
}

function adjustAdvice(state) {
  editOffers(
    {
      send: (text, query) =>
        state.send(text, {
          ...query,
          advisor: true,
          stayOnly: query.kinds.length === 1 && query.kinds[0] === 'hotel',
          lodging: query.kinds.includes('hotel'),
          daysCount: query.kinds.includes('hotel') ? Number(query.nights) + 1 : query.daysCount,
        }),
    },
    state.advice.query,
  )
}
function showChoices(state) {
  const data = structuredClone(state.advice)
  view(() => {
    show('备选交通与住宿', choicesHTML(data), 'advisor-choices')
    bindOffers({
      shopping: data,
      send: (message, explicit) => {
        back()
        return state.send(message, explicit ? { ...explicit, advisor: true } : null)
      },
    })
    actions.offerEdit = () => {
      back()
      adjustAdvice(state)
    }
  })
}
function itinerary(state) {
  const { draft: p, day, changed, previous, id } = state
  const currentDay = p.days[day]
  const meta = [
    p.origin ? p.origin + ' → ' + p.city : '',
    dateAt(p.startDate, day),
    p.budget ? '预算 ¥' + p.budget : '',
    p.maxPrice ? '住宿 ≤ ¥' + p.maxPrice + '/晚' : '',
  ]
  const edit = state.busy ? '' : btn('chatEdit', '自定义', 'pencil', 'link')
  const tools = state.busy
    ? ''
    : `<div class="chat-actions">
    ${previous ? tool('chatUndo', '撤销上次调整', 'undo-2') : ''}
    ${
      changed
        ? btn('chatSave', id ? '更新行程' : '保存行程', 'check', 'primary')
        : btn('trip', '查看行程', 'ticket', '', id) + btn('tripMap', '看地图', 'map', 'primary', id)
    }
    </div>`
  return `<section class="route-paper">
    <div class="chat-plan-title"><h3>${esc(title(p))}</h3>${edit}</div>
    ${meta.some(Boolean) ? '<p>' + esc(meta.filter(Boolean).join(' · ')) + '</p>' : ''}
    <div class="day-strip">${p.days
      .map((d, i) =>
        btn(
          'chatDay',
          '第 ' + (i + 1) + ' 天',
          '',
          i === day ? 'on' : '',
          i,
          `aria-pressed="${i === day}" ${state.busy ? 'disabled' : ''}`,
        ),
      )
      .join('')}</div>
    <section class="chat-stops">
    ${currentDay.theme ? `<b>${esc(currentDay.theme)}</b>` : ''}
    ${
      currentDay.stops
        .map((s) =>
          btn(
            'navigate',
            `<time>${esc(s.time || '待定')}</time><span><strong>${s.done ? '已到访 · ' : ''}${esc(s.name)}</strong>${s.note ? `<small>${esc(s.note)}</small>` : ''}</span>${icon('map-pin', 16)}`,
            '',
            'chat-stop',
            p.city + ' ' + s.name,
          ),
        )
        .join('') || (currentDay.theme ? '' : '<p>这天还没有安排，可以告诉我想去哪里。</p>')
    }
    </section>${!state.advice ? savedAdvice(p) : ''}${!state.busy && !state.shopping && !state.advice ? btn('quotePlan', '按行程帮我选交通和住宿', 'sparkles', 'quote-plan') : ''}${tools}</section>`
}

function saveDraft() {
  const { draft, baseline, id } = active
  const target = tripById(id)
  if (id && (!target || identity(target) !== baseline))
    return toast('原行程有变化，请从行程详情重新打开导游。')
  const plan = clone(draft)
  plan.title = title(plan)
  stampDays(plan)
  plan.updatedAt = Date.now()
  const saved = target
    ? { ...target, ...plan }
    : { ...plan, id: uid(), source: 'chat', createdAt: Date.now() }
  const index = db.itineraries.indexOf(target)
  if (target) db.itineraries[index] = saved
  else db.itineraries.unshift(saved)
  try {
    save()
  } catch (err) {
    if (target) db.itineraries[index] = target
    else db.itineraries.shift()
    throw err
  }
  active.id = saved.id
  active.baseline = identity(saved)
  active.draft = route(saved)
  active.changed = false
  active.protected = true
  active.unadjusted = null
  active.previous = null
  active.render()
  toast(target ? '已更新这份行程' : '已存入行程，可以接着聊')
}

function customize() {
  const draft = clone(active.draft)
  let day = active.day
  view(() => {
    const d = draft.days[day]
    const paint = () => {
      $('#editStops').innerHTML = d.stops
        .map(
          (s, i) =>
            `<div class="stop-input">
          <input aria-label="第 ${i + 1} 站时间" type="time" value="${esc(s.time)}" ${s.done ? 'disabled' : ''}>
          <input aria-label="第 ${i + 1} 站地点" maxlength="90" required value="${esc(s.name)}" placeholder="地点名称" ${s.done ? 'disabled' : ''}>
          ${i ? tool('chatEarlier', '提前一站', 'bring-to-front', i) : '<span></span>'}
          ${s.done ? icon('check', 19) : tool('chatRemove', '移除该站', 'x', i)}
        </div>`,
        )
        .join('')
      document.querySelectorAll('#editStops .stop-input').forEach((line, i) => {
        const [time, name] = line.querySelectorAll('input')
        time.oninput = () => {
          d.stops[i].time = time.value
        }
        name.oninput = () => {
          d.stops[i] = { name: name.value, time: time.value }
        }
      })
    }
    show(
      '自定义行程',
      form(
        'chatApply',
        `<div class="fields">${field('city', '目的地', draft.city, 'text', 'required maxlength="40"')}${field('startDate', '出发日期', draft.startDate, 'date')}</div>
      <details><summary>名称、出发地与预算</summary>
      ${field('title', '行程名称', draft.title, 'text', 'maxlength="54"')}
      ${field('origin', '出发地', draft.origin, 'text', 'maxlength="40"')}
      <div class="fields">${field('budget', '总预算（元）', draft.budget, 'number', 'min="0" step="any"')}
      ${field('maxPrice', '酒店每晚（元）', draft.maxPrice, 'number', 'min="0" step="any"')}</div></details>
      <b>第 ${day + 1} 天</b><div id="editStops"></div>
      <div class="buttons">${btn('chatAdd', '加一站', 'plus')}${btn('chatAddDay', '增加一天', 'plus')}
      ${draft.days.length > 1 && !d.stops.some((s) => s.done) ? btn('chatRemoveDay', '删除这天', 'trash-2', 'danger') : ''}</div>`,
        '应用到草稿',
      ),
      'chat-editor',
    )
    paint()
    actions.chatAdd = () => {
      d.stops.push({ name: '', time: '' })
      paint()
      $('#editStops .stop-input:last-child input:last-of-type').focus()
    }
    actions.chatRemove = (i) => {
      d.stops.splice(+i, 1)
      paint()
    }
    actions.chatEarlier = (i) => {
      d.stops.splice(i - 1, 0, d.stops.splice(+i, 1)[0])
      paint()
    }
    const readFields = () => {
      const el = $('form[data-do=chatApply]')
      Object.assign(draft, Object.fromEntries(new FormData(el)))
      return el
    }
    actions.chatAddDay = () => {
      if (!readFields().reportValidity()) return
      if (draft.days.length >= 31) return toast('导游每次可规划最多 31 天')
      day = draft.days.push(emptyDay()) - 1
      redraw()
    }
    actions.chatRemoveDay = () => {
      readFields()
      draft.days.splice(day, 1)
      day = Math.min(day, draft.days.length - 1)
      redraw()
    }
    actions.chatApply = () => {
      readFields()
      if (!draft.city.trim() || draft.days.some((x) => x.stops.some((s) => !s.name.trim())))
        return toast('请填写目的地与地点名称')
      active.change(draft, day)
      back()
    }
  })
}
function tools() {
  const p = active.draft
  view(() =>
    show(
      '导游工具',
      row('guideLibrary', '听照片和地点讲解', 'sound', '拍照、选照片或翻看历史讲解') +
        row('chatBookings', '查车次、机票和酒店', 'ticket', '用当前行程查询，或自己调整条件') +
        (p ? row('chatNote', '把路线贴进绘本', 'book-open') : '') +
        row('inspire', '找目的地灵感', 'compass') +
        row('compare', '比较目的地', 'globe') +
        row('guideMemory', '导游记忆', 'sparkles', '管理常用出发地、选票与住宿偏好') +
        row('preferences', '旅行偏好', 'sliders-horizontal') +
        row('editTrip', '手动新建行程', 'pencil') +
        row('demoPlan', '杭州行程示例', 'map') +
        db.itineraries
          .map((t) => row('chatTrip', '调整 · ' + title(t), 'ticket', t.city, t.id))
          .join(''),
    ),
  )
}
Object.assign(actions, {
  guide: () => {
    if (active?.id && (!tripById(active.id) || active.baseline !== identity(tripById(active.id))))
      active = null
    active ? openChat(active) : start()
  },
  explore: () => start(),
  exploreAt: (city) => start({ prompt: '我想去' + city + '，帮我安排行程' }),
  inspirePlan: (id) => {
    const [city, place] = JSON.parse(id)
    start({ prompt: '想去' + city + '，把' + place + '排进行程' })
  },
  chatOuting: (t) => {
    const open = () =>
      start({ plan: route(t), prompt: t.notes + ' 请按我的时间和预算调整这份计划，保留主景点。' })
    if (hasGuideDraft())
      return confirmAction(
        '切换到周末路线？',
        '未保存的导游对话将被替换，请先保存想保留的路线。',
        '切换路线',
        open,
      )
    open()
  },
  chatTrip: (id) => {
    const trip = tripById(id)
    if (!trip) return toast('未找到这份行程')
    if (active?.id === id && active.baseline === identity(trip)) openChat(active)
    else start({ trip })
  },
  chatPlace: (data) => {
    const [city, name] = JSON.parse(data)
    start({ prompt: '给我讲讲' + (city && city !== name ? city : '') + name + '的故事' })
  },
  chatRoute: (data) => {
    const [id, city, day] = JSON.parse(data)
    if (id) return start({ trip: tripById(id), day })
    const stops = db.settings.routeDraft
    if (stops?.length)
      start({ plan: route({ city, days: [{ stops }] }), prompt: '帮我把这些地点排得更顺路' })
    else run('exploreAt', city)
  },
  chatNew: () => {
    const reset = () => {
      active.cancel()
      Object.assign(active, {
        id: undefined,
        draft: null,
        baseline: null,
        day: 0,
        input: '',
        messages: [],
        changed: false,
        previous: null,
        shopping: null,
        advice: null,
        unadjusted: null,
        protected: false,
        retryQuery: null,
        error: '',
        retry: '',
        local: false,
        model: null,
      })
    }
    if (active.changed)
      confirmAction(
        '开始新对话？',
        '当前未保存的草稿会丢失，已保存的行程会保留。',
        '开始新对话',
        () => {
          reset()
          back()
        },
      )
    else {
      reset()
      active.render()
    }
  },
  chatExample: (q) => active.send(q),
  chatRead: (i, button) => {
    const state = active
    const same = state.reading === button
    window.speechSynthesis.cancel()
    state.reading?.setAttribute('aria-pressed', 'false')
    state.reading = null
    if (same) return
    const voice = new SpeechSynthesisUtterance(state.messages[i].content)
    voice.lang = 'zh-CN'
    state.reading = button
    button.setAttribute('aria-pressed', 'true')
    voice.onend = voice.onerror = () => {
      if (state.reading === button) state.reading = null
      button.setAttribute('aria-pressed', 'false')
    }
    window.speechSynthesis.speak(voice)
  },
  chatSend: (id, el, v) => active.send(v.message),
  chatRetry: () =>
    active.send(
      active.input || active.retry,
      active.input === active.retry ? active.retryQuery : null,
    ),
  offerOpen: () =>
    editOffers(
      active,
      active.shopping?.query || active.advice?.query || fromPlan(active.draft, prefs().from),
    ),
  chatBookings: () => {
    back()
    run('offerOpen')
  },
  quoteTrip: (id) => {
    const trip = tripById(id)
    if (!trip) return toast('未找到这份行程')
    run('chatTrip', id)
    return run('quotePlan')
  },
  quotePlan: () => active.send('按这份行程推荐一套交通和住宿'),
  askAdvisor: (msg) => active.send(msg),
  showChoices: () => showChoices(active),
  chatCancel: () => {
    active.cancel()
    active.render()
  },
  chatDay: (i) => {
    active.day = +i
    active.render()
    if (active.advice) $('#chatLog').scrollTop = $('.route-paper').offsetTop - 8
  },
  chatEdit: customize,
  chatNote: () => {
    const p = active.draft
    run('noteFrom', p.days.map((d) => d.stops.map((s) => s.name).join(' → ')).join('\n'), {
      city: p.city,
    })
  },
  chatSave: saveDraft,
  chatUndo: () => {
    Object.assign(active, active.previous)
    active.previous = null
    active.shopping = null
    active.render()
  },
  compareQuotes: () => {
    const input = $('#chatForm textarea')
    if (!input.value.startsWith(comparePrefix)) input.value = comparePrefix + '\n' + input.value
    input.oninput()
    input.focus()
    toast('粘贴价格、时间和房型即可，请去掉证件与订单信息。')
  },
  copyCriteria: async () => {
    if (!active.advice) return
    const text = criteriaText(active.advice)
    try {
      await navigator.clipboard.writeText(text)
      toast('已复制出行条件')
    } catch {
      view(() => show('出行条件', field('criteria', '长按选择并复制', text, 'area', 'readonly')))
    }
  },
  chatTools: tools,
})
