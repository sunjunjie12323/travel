export const $ = (s) => document.querySelector(s)
export const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const icon = (name, size = 21) =>
  name
    ? `<svg aria-hidden="true" width="${size}" height="${size}"><use href="journal/icons.svg#i-${name}"></use></svg>`
    : ''
export const btn = (a, text, sym = '', cls = '', id = '', attrs = '') =>
  `<button type="button" class="${cls}" data-do="${a}" data-id="${esc(id)}" ${attrs}>${icon(sym)}${text}</button>`
export const tool = (a, label, sym, id = '') =>
  btn(a, '', sym, 'tool', id, `title="${label}" aria-label="${label}"`)
export const row = (a, text, sym, note = '', id = '') =>
  btn(
    a,
    `<span>${esc(text)}${note ? `<small>${esc(note)}</small>` : ''}</span>${icon('chevron-right', 17)}`,
    sym,
    'row',
    id,
  )
export const field = (key, label, value = '', type = 'text', extra = '') =>
  `<label>${label}${type === 'area' ? `<textarea rows="3" name="${key}" ${extra}>${esc(value)}</textarea>` : `<input name="${key}" type="${type}" value="${esc(value)}" ${extra}>`}</label>`
export const select = (key, label, values, value) =>
  `<label>${label}<select name="${key}">${values.map((item) => `<option ${item === value ? 'selected' : ''}>${esc(item)}</option>`).join('')}</select></label>`
export const form = (name, html, submit = '保存', id = '') =>
  `<form data-do="${name}" data-id="${esc(id)}">${html}<button class="primary" type="submit">${submit}${icon('arrow', 17)}</button></form>`
export const panel = $('#panel')
export const actions = {}
export const run = (name, id, el, values) => actions[name]?.(id, el, values)
let notifyTimer,
  stack = [],
  positions = [],
  unmount
export function toast(message) {
  const el = panel.open ? $('#feedback') : $('#toast')
  clearTimeout(notifyTimer)
  document.querySelectorAll('.shown').forEach((t) => t.classList.remove('shown'))
  el.textContent = message
  el.classList.add('shown')
  notifyTimer = setTimeout(() => el.classList.remove('shown'), 3200)
}
export function cleanup(fn) {
  unmount = fn
}
export function show(title, body, cls = '') {
  unmount?.()
  unmount = null
  panel.className = cls
  panel.innerHTML = `<header>${stack.length > 1 ? tool('back', '返回', 'chevron-left') : ''}<h2 id="panel-title">${esc(title)}</h2>${tool('close', '关闭', 'x')}</header><div class="scroll" tabindex="-1">${body}</div><div role="status" id="feedback"></div>`
  if (!panel.open) {
    panel.showModal()
    document.dispatchEvent(new Event('sheet-open'))
  }
  document.dispatchEvent(new Event('page-render'))
  panel.querySelector('.scroll').focus({ preventScroll: true })
}
export function view(render, replace = false) {
  if (replace) {
    stack.pop()
    positions.pop()
  } else if (stack.length) positions[stack.length - 1] = panel.querySelector('.scroll')?.scrollTop || 0
  stack.push(render)
  positions.push(0)
  return render()
}
export const redraw = () => stack.at(-1)?.()
export function close() {
  stack = []
  positions = []
  unmount?.()
  unmount = null
  if (panel.open) {
    panel.close()
    panel.replaceChildren()
    document.dispatchEvent(new Event('sheet-close'))
  }
}
export function back() {
  stack.pop()
  positions.pop()
  const page = current(),
    offset = positions.at(-1)
  if (!page) return close()
  const result = redraw()
  const restore = () => {
    if (offset && page === current() && panel.open) panel.querySelector('.scroll').scrollTop = offset
  }
  if (result instanceof Promise) return result.then(restore)
  restore()
}
export const current = () => stack.at(-1)
export function confirmAction(title, note, submit, fn) {
  const page = () => {
    show(
      title,
      `<p>${esc(note)}</p><div class="buttons">${btn('back', '取消') + btn('accept', submit, '', 'primary')}</div>`,
      'compact',
    )
    actions.accept = fn
  }
  view(page)
}
export const empty = (sym, title, note, action = '') =>
  `<div class="empty">${icon(sym, 37)}<h3>${esc(title)}</h3><p>${esc(note)}</p>${action}</div>`
export function download(file, name) {
  const obj = typeof file !== 'string'
  const a = document.createElement('a')
  a.href = obj ? URL.createObjectURL(file) : file
  a.download = name
  a.click()
  if (obj) setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export const image = (src) =>
  new Promise((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = () => reject(Error('无法读取图片'))
    i.src = src
  })
export function crop(ctx, img, x, y, w, h) {
  const sw = img.videoWidth || img.width,
    sh = img.videoHeight || img.height,
    k = Math.max(w / sw, h / sh)
  ctx.drawImage(img, (sw - w / k) / 2, (sh - h / k) / 2, w / k, h / k, x, y, w, h)
}
Object.assign(actions, { back, close })
panel.addEventListener('cancel', (e) => {
  e.preventDefault()
  back()
})
panel.addEventListener('click', (e) => {
  if (e.target !== panel) return
  const r = panel.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) back()
})
let drag
panel.addEventListener('pointerdown', (e) => {
  if (e.target.closest('header') && !e.target.closest('button') && e.pointerType === 'touch')
    drag = e.clientY
})
panel.addEventListener('pointermove', (e) => {
  if (drag != null) panel.style.translate = '0 ' + Math.max(0, e.clientY - drag) + 'px'
})
for (const name of ['pointercancel', 'pointerup'])
  panel.addEventListener(name, (e) => {
    if (drag != null && name === 'pointerup' && e.clientY - drag > 90) back()
    panel.style.translate = ''
    drag = null
  })
async function dispatch(el, values) {
  const button = values ? el.querySelector('button[type=submit]') : el
  if (!button || button.disabled) return
  try {
    const out = run(el.dataset.do, el.dataset.id, el, values)
    if (out instanceof Promise) {
      button.disabled = true
      button.setAttribute('aria-busy', 'true')
      await out
    }
  } catch (e) {
    toast(e.message || '暂时无法完成，请重试。')
  } finally {
    button.disabled = false
    button.removeAttribute('aria-busy')
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('button[data-do]')
  if (el) dispatch(el)
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  dispatch(e.target, Object.fromEntries(new FormData(e.target)))
})
