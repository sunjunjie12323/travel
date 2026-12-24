// Treat dates in the diary as calendar days, independent of UTC offsets and DST.
export const today = (now = new Date()) =>
  new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const dayMs = 86400000
const number = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN
  const ms = Date.parse(date)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? ms / dayMs : NaN
}
export function dateAt(date, offset = 0) {
  const n = number(date) + offset
  if (!Number.isFinite(n)) return ''
  const value = new Date(n * dayMs).toISOString()
  return value.length === 24 ? value.slice(0, 10) : ''
}
export function weekend(from = today()) {
  const weekday = new Date(number(from) * dayMs).getUTCDay()
  return dateAt(from, (6 - weekday + 7) % 7)
}
export const gapDays = (last, first) => number(last) - number(first)
export function stampDays(t) {
  if (t.startDate) t.endDate = dateAt(t.startDate, t.days.length - 1)
  t.days.forEach((d, i) => {
    d.date = dateAt(t.startDate, i)
  })
  return t
}
export function resizeTrip(days, count) {
  // A shorter date range must never silently erase a day of plans or check-ins.
  if (days.slice(count).some((d) => d.stops?.length || d.theme?.trim() || d.note?.trim()))
    throw Error('缩短日期会移除已有安排，请先移动或清空多出的天数。')
  return Array.from({ length: count }, (_, i) => days[i] || { stops: [] })
}
export function dateLabel(date) {
  if (!dateAt(date)) return ''
  return (
    date.slice(5).replace('-', ' / ') +
    ' · 周' +
    '日一二三四五六'[new Date(date + 'T00:00:00Z').getUTCDay()]
  )
}
