import { dateAt, dateLabel, today } from './calendar.js'
import { minutes } from './outings.js'
import { btn, esc, icon } from './ui.js'

// Use only times entered into the itinerary and the user's tickets. Never imply live travel times.
const timed = (v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v || '')
export function inspectTrip(trip, tickets, now = today()) {
  const issues = []
  const days = trip.days || []
  const end = dateAt(trip.startDate, days.length - 1)
  const add = (type, message) => issues.push({ type, message })
  if (!end) add('editTrip', '还没有出发日期，无法匹配沿途照片和票夹。')
  else if (trip.endDate && trip.endDate !== end)
    add('editTrip', `行程有 ${days.length} 天，日期应到 ${end}。请核对返回日期。`)
  const expense = (trip.expenses || []).reduce(
    (sum, e) => sum + Math.round(+e.amount * (+e.rate || 1) * 100),
    0,
  )
  if (+trip.budget > 0 && expense > Math.round(trip.budget * 100))
    add(
      'expenses',
      `含待付账单，已超预算 ¥${((expense - Math.round(trip.budget * 100)) / 100).toFixed(2)}。`,
    )
  const dateFor = (i) => dateAt(trip.startDate, i)
  days.forEach((d, i) => {
    const date = dateFor(i)
    if (date && date < now) return
    const stops = d.stops || []
    let prev
    for (const s of stops) {
      if (!timed(s.time)) continue
      if (prev && minutes(s.time) <= minutes(prev.time)) {
        add(
          'tripMap',
          `第 ${i + 1} 天，${prev.name} ${prev.time} 后排了 ${s.name} ${s.time}，需核对顺序。`,
        )
        break
      }
      prev = s
    }
  })
  for (const ticket of tickets) {
    if (!end || !dateAt(ticket.date)) continue
    if (ticket.date < trip.startDate || ticket.date > end) {
      add(
        'wallet',
        `${ticket.date} 的${ticket.type || '票据'}不在行程日期内，改期不会自动修改票夹。`,
      )
      continue
    }
    if (ticket.date < now || !timed(ticket.time) || !['机票', '火车票'].includes(ticket.type))
      continue
    const day = days.find((d, i) => dateFor(i) === ticket.date)
    const tight = day?.stops?.find(
      (s) =>
        s.name !== ticket.name &&
        !s.done &&
        timed(s.time) &&
        Math.abs(minutes(s.time) - minutes(ticket.time)) < 30,
    )
    if (tight)
      add(
        'wallet',
        `${dateLabel(ticket.date)}，${ticket.time} 的${ticket.type}与「${tight.name}」${tight.time} 相隔不到 30 分钟，请核对接驳。`,
      )
  }
  return issues
}
export function checks(trip, tickets) {
  const found = inspectTrip(trip, tickets)
  if (!found.length) return ''
  const labels = { editTrip: '改日期', expenses: '看明细', tripMap: '看路线', wallet: '核对票夹' }
  return `<details class="road-check" open><summary>${icon('clock', 17)}出发前核对 · ${found.length} 项</summary>${found.map(({ type, message }) => `<div><span>${esc(message)}</span>${btn(type, labels[type], '', 'link', trip.id)}</div>`).join('')}</details>`
}
