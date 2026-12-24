import { sync, request } from './state.js'
import { actions, back, btn, confirmAction, field, form, select, show, toast, view } from './ui.js'

const prefix = 'sulvji.guide.memory.v1.'
const cities = request('journal/cities.json').catch(() => ({}))
const choices = {
  pace: ['轻松慢游', '适中', '紧凑'],
  mode: ['高铁动车', '火车', '飞机'],
  fare: ['省钱', '均衡', '舒适', '用时短'],
  room: ['省钱', '均衡', '舒适', '口碑与价格'],
  topic: [
    '自然风光',
    '美食',
    '博物馆',
    '历史古迹',
    '地标建筑',
    '夜游',
    '非遗',
    '亲子',
    '摄影',
    '徒步',
    '艺术展览',
  ],
}
const names = {
  from: '出发地',
  price: '酒店每晚上限',
  after: '最早出发',
  pace: '节奏',
  mode: '交通',
  fare: '选票',
  room: '选房',
  topic: '兴趣',
}
const styles = {
  省钱: 'cheap',
  均衡: 'balanced',
  舒适: 'comfortable',
  口碑与价格: 'rated',
  用时短: 'fast',
}
function valid(raw) {
  const data = {}
  if (/^[一-鿿]{2,12}$/.test(raw?.from || '')) data.from = raw.from
  if (/^[1-9]\d{0,4}$/.test(raw?.price)) data.price = Number(raw.price)
  if (/^(?:[1-9]|1\d|2[0-3])$/.test(raw?.after)) data.after = Number(raw.after)
  for (const [k, vals] of Object.entries(choices)) if (vals.includes(raw?.[k])) data[k] = raw[k]
  return data
}
export async function readMemory() {
  let id
  try {
    id = (await sync('session')).user?.id || 'guest'
  } catch (e) {
    if (e.status !== 401 && e.status !== 403) return { disabled: true, values: {} }
    id = e.status === 403 ? 'offline-guest' : 'guest'
  }
  try {
    const key = prefix + id
    const record = JSON.parse(localStorage.getItem(key) || '{}')
    return { key, disabled: record?.disabled === true, values: valid(record?.values) }
  } catch {
    return { disabled: true, values: {} }
  }
}
function write(mem, values, disabled = false) {
  if (!mem.key) throw Error('暂时无法核对本机账号，未保存偏好。')
  const clean = valid(values)
  if (!disabled && !Object.keys(clean).length) localStorage.removeItem(mem.key)
  else localStorage.setItem(mem.key, JSON.stringify({ disabled, values: clean }))
  mem.values = clean
  mem.disabled = disabled
}
export function defaultsFor(mem) {
  const v = mem.values
  if (mem.disabled) return {}
  return {
    ...v,
    travelStyle: styles[v.fare],
    stayStyle: styles[v.room],
    kinds: v.mode ? [v.mode === '飞机' ? 'flight' : 'train', 'hotel'] : undefined,
    fast: v.mode === '高铁动车',
  }
}
const describe = (v) =>
  Object.entries(v)
    .map(([k, s]) => names[k] + ' ' + s + (k === 'price' ? ' 元' : k === 'after' ? ' 点' : ''))
    .join('，')
export async function remember(message, mem) {
  if (/^(?:你还|你)?记得我|^我的(?:导游记忆|旅行偏好)|^你记住了什么/.test(message))
    return {
      answer: mem.disabled
        ? '导游记忆未启用。'
        : describe(mem.values) ||
          '还没有单独记下偏好。可以说“记住我从贵阳出发，酒店每晚不超过 400 元”。',
    }
  if (
    /^(?:请|帮我)?(?:清空|忘掉|删除|忘记)(?:所有|我的|全部)?(?:导游记忆|旅行偏好|记忆)/.test(
      message,
    )
  )
    return { answer: '请在「更多 → 导游记忆」里确认清空，或单独删掉某一项。' }
  if (
    !/记住|记一下|以后都|每次都|平时喜欢|我通常从|我一般从|我常从/.test(message) ||
    /别记|不要记|不用记|不必记/.test(message)
  )
    return null
  if (
    /密码|身份证|护照|卡号|手机号|密钥|验证码|sk-|https?:|订单号|电话|账号|证件|1[3-9]\d{9}|\d{17}[\dXx]/i.test(
      message,
    )
  )
    return {
      answer: '请去掉证件、联系方式或其他敏感信息后再告诉我旅行偏好。这条消息没有保存或转发。',
    }
  const trip = /明天|后天|周末|规划|安排|想去|去.{2,7}玩|这次|这趟|本次/.test(message)
  const only = message.split(/(?:[，,。； ]*)(?:这次|这趟|本次|明天|后天|周末|帮我规划|我想去)/)[0]
  const data = {}
  const origin = only.match(
    /(?:从|出发地[是为]?|常住在?)([一-鿿]{2,8}?)(?:市?出发|市?去|市?走|市?[，,。； ]|市?$)/,
  )?.[1]
  if (origin && Object.hasOwn(await cities, origin)) data.from = origin
  const price = only.match(/(?:每晚|一晚|酒店|住宿|房费)[^，,。；\d]{0,9}(\d{2,5})(?!\d)/)
  if (price) data.price = price[1]
  const time = only.match(/(\d{1,2}|[七八九十])点(?:钟)?(?:以|之)?后/)
  if (time) data.after = Number(time[1]) || '零一二三四五六七八九十'.indexOf(time[1])
  else if (/不想早起|不早起|不赶早/.test(only)) data.after = 9
  if (/不坐高铁|不坐火车|不想坐火车/.test(only)) {
    if (/坐飞机|航班/.test(only)) data.mode = '飞机'
  } else if (/不坐飞机|不爱坐飞机|不想坐飞机/.test(only)) data.mode = '火车'
  else if (/高铁|动车/.test(only)) data.mode = '高铁动车'
  else if (/火车|列车/.test(only)) data.mode = '火车'
  else if (/飞机|航班|机票/.test(only)) data.mode = '飞机'
  if (/慢游|慢慢|轻松|慢节奏|别太赶|慢一点/.test(only)) data.pace = '轻松慢游'
  else if (/紧凑/.test(only)) data.pace = '紧凑'
  for (const theme of choices.topic)
    if (only.includes(theme) && !new RegExp('(不喜欢|不爱|不想|讨厌).{0,4}' + theme).test(only))
      data.topic = theme
  for (const part of only.split(/[，,。；]/)) {
    const style = /舒适|舒服/.test(part)
      ? '舒适'
      : /省钱|便宜|实惠/.test(part)
        ? '省钱'
        : /适中|均衡/.test(part)
          ? '均衡'
          : null
    if (/酒店|住宿|住得|住房|房价|订房|每晚/.test(part)) {
      if (/口碑|评分|好评/.test(part)) data.room = '口碑与价格'
      else if (style) data.room = style
    } else if (style) data.fare = style
  }
  const values = valid(data)
  let answer = ''
  if (mem.disabled) answer = '导游记忆未启用，这次不会保存。'
  else if (!Object.keys(values).length)
    answer = '没有记下新内容。可在「更多 → 导游记忆」选择要保存的旅行偏好。'
  else {
    write(mem, { ...mem.values, ...values })
    answer = '已在本机记住' + describe(values) + '。'
  }
  return { answer, trip }
}
function memoryPanel(mem) {
  const v = mem.values
  const picker = (k) => select(k, names[k], ['不限', ...choices[k]], v[k])
  show(
    '导游记忆',
    '<p class="memory-intro">试着说“记住我常从贵阳出发，喜欢博物馆”。本次对话另有要求时，优先听你的。</p>' +
      form(
        'guideMemorySave',
        select('status', '规划时使用导游记忆', ['开启', '关闭'], mem.disabled ? '关闭' : '开启') +
          '<div class="fields">' +
          field('from', '常用出发地', v.from, 'text', 'maxlength="12"') +
          field('after', '最早出发（时）', v.after, 'number', 'min="1" max="23"') +
          '</div>' +
          '<div class="fields">' +
          picker('mode') +
          picker('fare') +
          '</div>' +
          '<div class="fields">' +
          field('price', '酒店每晚（元）', v.price, 'number', 'min="1" max="99999"') +
          picker('room') +
          '</div>' +
          '<div class="fields">' +
          picker('topic') +
          picker('pace') +
          '</div>' +
          '<p>留空或选“不限”可删除单项。启用时偏好随对话发给 724codes。仅在当前浏览器保存，按账号区分，访客共用一份。关闭后仍会使用单独设置的「旅行偏好」和当前行程。</p>',
        '保存设置',
      ) +
      btn('guideMemoryClear', '清空导游记忆', 'trash-2', 'danger'),
  )
}
async function update(mem, values, disabled) {
  const current = await readMemory()
  if (!current.key || current.key !== mem.key) return toast('账号状态变更，请重新打开导游记忆。')
  try {
    write(mem, values, disabled)
  } catch {
    return toast('本机无法保存，请检查浏览器存储设置。')
  }
  back()
  toast('已更新导游记忆')
}
actions.guideMemory = async () => {
  const mem = await readMemory()
  if (!mem.key) return toast('暂时无法读取本机记忆，请稍后再试。')
  view(() => memoryPanel(mem))
  actions.guideMemorySave = (id, el, values) => {
    if (values.from && !valid(values).from) return toast('请填写中文城市名，或留空删除')
    return update(mem, values, values.status === '关闭')
  }
  actions.guideMemoryClear = () =>
    confirmAction(
      '清空导游记忆？',
      '只清除这份本机记忆。已保存的行程和本次对话会保留。',
      '清空',
      () => update(mem, {}, mem.disabled),
    )
}
