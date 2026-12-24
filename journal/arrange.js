import {
  db,
  memories,
  journeys,
  cleanDate,
  source,
  provinces,
  save,
  addPhotos,
  request,
} from './state.js'
import {
  $,
  btn,
  tool,
  view,
  show,
  actions,
  run,
  toast,
  esc,
  field,
  select,
  empty,
  form,
  current,
  confirmAction,
  back,
  redraw,
  close,
} from './ui.js'
import { proofSheet } from './reader.js'
import { placeFields, keptPoint } from './places.js'

// Keep previous pages and drawings intact. New spreads own unique page numbers.
export function arrange(items, capacity) {
  let page = Math.max(
    -1,
    ...db.stickers.filter((s) => s.placed).map((s) => Number(s.page) || 0),
    ...[...Object.keys(db.strokes), ...Object.keys(db.decors)].map(
      (n) => Number(n.split('@').pop()) || 0,
    ),
  )
  const groups = new Map()
  for (const item of items) {
    const p = item.province || ''
    if (!groups.has(p)) groups.set(p, [])
    groups.get(p).push(item)
  }
  for (const a of groups.values())
    for (let i = 0; i < a.length; i += capacity) {
      const batch = a.slice(i, i + capacity)
      page++
      batch.forEach((s, j) => {
        const [x, y, scale, rot] = (
          batch.length === 1
            ? [[0.5, 0.52, 1.41, -3]]
            : batch.length === 2
              ? [
                  [0.395, 0.365, 0.91, -5],
                  [0.605, 0.74, 0.91, 4],
                ]
              : [
                  [0.42, 0.355, 0.84, -5],
                  [0.273, 0.71, 0.78, 3],
                  [0.716, 0.677, 0.8, 5],
                ]
        )[j]
        Object.assign(s, { placed: true, x, y, scale, rot, page })
      })
    }
}
const layouts = ['双图拼贴', '一页一张', '三图拼贴']
export function compose(items, fresh = false, replace = false) {
  const chosen = items.slice()
  if (!items.length) return toast('还没有待整理的照片')
  let values
  view(() => {
    const start = items[0]
    show(
      fresh ? '整理这组照片' : '整理进绘本',
      form(
        'makePages',
        `<div class="inline"><b id="selTotal"></b>${btn('selectAll', '全选 / 清空', '', 'link')}</div>
     <div class="selection" id="composition"></div>
     <p>轻点照片勾选，按选择顺序排版。用箭头调整先后。</p>` +
          (fresh
            ? placeFields(start, start.date) +
              (new Set(items.map((s) => s.date)).size > 1
                ? '<label><input name="eachDate" type="checkbox" checked>保留每张照片各自的日期</label>'
                : '') +
              field(
                'title',
                '这组照片的标题',
                '',
                'text',
                'maxlength="48" placeholder="可选，如 山城的清晨"',
              ) +
              `<label><input type="checkbox" name="privateOnly" ${db.settings.privateNew ? 'checked' : ''}>仅自己可见，不上传或分享</label>`
            : '<p>按各自省份分章，保留原来的日期和隐私设置。</p>' +
              (items.some((s) => !s.province)
                ? '<details class="companions"><summary>为缺少地点的照片补记省市</summary><div class="fields">' +
                  select('fillProvince', '省份', ['', ...provinces], '') +
                  field('fillCity', '城市', '', 'text', 'maxlength="30"') +
                  '</div></details>'
                : '')) +
          `<div class="layout-choice">${layouts.map((name, i) => `<label><input type="radio" name="layout" value="${[2, 1, 3][i]}" ${i ? '' : 'checked'}><span>${name}</span></label>`).join('')}</div>` +
          (fresh
            ? '<label><input name="placeNow" type="checkbox" checked>保存后直接贴进绘本</label>'
            : '') +
          btn('chosenStory', '用所选照片生成 AI 绘本', 'sparkles', 'preview-layout') +
          btn('proofLayout', '预览书页 · 逐页调整', 'book-open', 'preview-layout'),
        fresh ? '保存所选照片' : '生成新书页',
      ),
      'wide curator',
    )
    actions.chosenStory = () => {
      const input = chosen.filter((s) => !s.privateOnly && source(s))
      if (!input.length) return toast('请先选择非私密照片')
      run('storySelection', input)
    }
    const paint = () => {
      const all = [...chosen, ...items.filter((s) => !chosen.includes(s))]
      $('#composition').innerHTML = all
        .map((s, i) => {
          const active = i < chosen.length
          return `<div class="select-item ${active ? 'active' : ''}">${btn('choosePic', `<img alt="${esc(s.title || '照片 ' + (i + 1))}" src="${esc(source(s))}"><b>${active ? i + 1 : '+'}</b>`, '', '', s.id, `aria-pressed="${active}"`)}
       ${active ? `<div>${i ? tool('earlier', '往前移', 'chevron-left', s.id) : ''}<small>${esc(cleanDate(s).slice(5))}</small>${i + 1 < chosen.length ? tool('later', '往后移', 'chevron-right', s.id) : ''}</div>` : ''}</div>`
        })
        .join('')
      $('#selTotal').textContent = '已选 ' + chosen.length + ' / ' + items.length + ' 张'
      $('form[data-do=makePages] [type=submit]').disabled = !chosen.length
    }
    actions.choosePic = (id) => {
      const s = items.find((t) => t.id === id)
      if (chosen.includes(s)) chosen.splice(chosen.indexOf(s), 1)
      else chosen.push(s)
      paint()
    }
    actions.selectAll = () => {
      chosen.splice(0, chosen.length, ...(chosen.length === items.length ? [] : items))
      paint()
    }
    const shift = (id, d) => {
      const i = chosen.findIndex((t) => t.id === id)
      chosen.splice(i + d, 0, ...chosen.splice(i, 1))
      paint()
    }
    actions.earlier = (id) => shift(id, -1)
    actions.later = (id) => shift(id, 1)
    const editor = $('form[data-do=makePages]')
    if (values)
      for (const entry of editor.elements) {
        if (!entry.name) continue
        if (entry.type === 'checkbox') entry.checked = !!values[entry.name]
        else if (entry.type === 'radio') entry.checked = entry.value === values[entry.name]
        else entry.value = values[entry.name] || ''
      }
    actions.proofLayout = () => {
      if (!editor.reportValidity()) return
      values = Object.fromEntries(new FormData(editor))
      return prepare(editor, values, true)
    }
    actions.makePages = (id, el, v) => prepare(el, v, false)
    async function prepare(el, v, preview) {
      if (!chosen.length) return
      const batch = chosen.map((s, i) => {
        if (!fresh)
          return !s.province && v.fillProvince
            ? { ...s, province: v.fillProvince, city: s.city || v.fillCity.trim() }
            : { ...s }
        const date = v.eachDate ? s.date : v.date
        const dt = new Date(s.takenAt)
        const [y, m, d] = date.split('-').map(Number)
        dt.setFullYear(y, m - 1, d)
        return {
          ...s,
          date,
          takenAt: +dt,
          province: v.province,
          mapPoint: keptPoint(s, v),
          city: v.city.trim(),
          place: v.place.trim(),
          privateOnly: !!v.privateOnly,
          title:
            (v.title.trim() || v.place.trim() || v.city.trim() || '旅途一刻') +
            (chosen.length > 1 ? ' · ' + (i + 1) : ''),
        }
      })
      if (preview) {
        arrange(batch, +v.layout)
        return bookProof(batch, fresh)
      }
      const stick = !fresh || v.placeNow
      if (stick) arrange(batch, +v.layout)
      const previous = db.settings.lastLayout
      if (stick) db.settings.lastLayout = batch.map((s) => ({ id: s.id, page: s.page }))
      try {
        if (fresh) await addPhotos(batch)
        else {
          const prev = db.stickers
          const replacements = new Map(batch.map((s) => [s.id, s]))
          db.stickers = prev.map((s) => replacements.get(s.id) || s)
          try {
            save()
          } catch (e) {
            db.stickers = prev
            throw e
          }
        }
      } catch (e) {
        db.settings.lastLayout = previous
        throw e
      }
      if (!el.isConnected) return
      close()
      run(stick ? 'book' : 'album', batch[0].id)
      toast(stick ? '已排好 ' + batch.length + ' 张照片，轻点照片可微调' : '已保存到相册')
    }
    paint()
  }, replace)
}
actions.organize = () =>
  compose(
    memories()
      .filter((s) => !s.placed && !s.text && source(s))
      .reverse(),
  )

async function bookProof(batch, fresh) {
  const planned = new Map()
  for (const s of batch) {
    if (!planned.has(s.page)) planned.set(s.page, [])
    planned.get(s.page).push(s)
  }
  const pages = [...planned.values()]
  let i = 0
  const kept = new Set(pages)
  function preview() {
    const page = pages[i],
      head = page[0]
    const ready = kept.has(page)
    show(
      '绘本草稿',
      `<div class="inline"><b>${esc(head.province || '旅途随笔')}　·　${i + 1} / ${pages.length}</b>${btn('takePage', ready ? '已选用' : '选用此页', ready ? 'check' : 'plus', 'link')}</div>
     <div id="proofBook"><p>正在排版…</p></div>
     <div class="buttons">${btn('proofPrev', '上一页', 'chevron-left', '', '', i === 0 ? 'disabled' : '') + btn('shuffle', '换个排版', 'refresh-cw') + btn('proofNext', '下一页', 'chevron-right', '', '', i === pages.length - 1 ? 'disabled' : '')}</div>
     ${field('message', '本页寄语', head.message || '', 'text', 'maxlength="100" placeholder="写在日期印章下方"')}
     ${page.some((p) => p.privateOnly) ? '<p>此页含私密内容，仅在本机排版。</p>' : btn('captionPage', 'AI 帮写一句寄语', 'sparkles', 'link')}
     <div class="buttons">${btn('adoptBook', '采用所选 ' + kept.size + ' 页', 'book-open', 'primary', '', '' + (kept.size ? '' : 'disabled'))}</div>`,
      'wide draft-book',
    )
    const container = $('#proofBook')
    let sequence = 0
    async function paint() {
      const rev = ++sequence
      try {
        const src = await proofSheet(page, i + 1)
        if (container.isConnected && rev === sequence)
          container.innerHTML = `<img src="${src}" alt="双页排版预览" class="preview">`
      } catch {
        container.textContent = '图片加载失败，返回后重新选择照片。'
      }
    }
    const fieldEl = $('[name=message]')
    fieldEl.oninput = () => {
      head.message = fieldEl.value
    }
    fieldEl.onchange = paint
    actions.takePage = () => {
      if (ready) kept.delete(page)
      else kept.add(page)
      preview()
    }
    actions.proofPrev = () => {
      i--
      preview()
    }
    actions.proofNext = () => {
      i++
      preview()
    }
    actions.shuffle = () => {
      for (const s of page) {
        s.x = 1 - s.x
        s.rot *= -1
      }
      return paint()
    }
    actions.captionPage = () => {
      if (page.some((p) => p.privateOnly)) return
      const context = [
        ...new Set(
          page
            .flatMap((s) => [s.city || s.province, s.title === s.place ? '' : s.title])
            .filter(Boolean),
        ),
      ]
        .join('、')
        .slice(0, 144)
      if (!context) return toast('先填写城市或照片标题')
      confirmAction(
        '生成一条寄语？',
        '只将以下城市和照片标题发送给 AI，照片留在本机。请先核对文字。\n' + context,
        '发送并生成',
        async () => {
          const token = current()
          const result = await request('/api/ai/guide/followup', {
            guide: { title: context, place: { city: head.city || '' } },
            question:
              '根据给定城市和标题，为旅行绘本写一句不超过 24 个字的中文寄语。只给出这句话，不能添加未提及的地点、人物或事件。',
            history: [],
          })
          if (current() !== token) return
          head.message = String(result.answer || '')
            .trim()
            .slice(0, 100)
          back()
        },
      )
    }
    actions.adoptBook = () =>
      confirmAction(
        '采用这些书页？',
        '将新增 ' + kept.size + ' 页，已有书页保持原样。未选用的照片保留在相册。',
        '采用',
        async () => {
          const token = current()
          const subset = pages.filter((a) => kept.has(a)).flat()
          const before = db.settings.lastLayout
          const prev = db.stickers
          const selected = new Set(subset.map((s) => s.id))
          const output = batch.map((s) => (selected.has(s.id) ? s : { ...s, placed: false }))
          db.settings.lastLayout = subset.map(({ id, page }) => ({ id, page }))
          try {
            if (fresh) await addPhotos(output)
            else {
              const replacements = new Map(subset.map((s) => [s.id, s]))
              db.stickers = prev.map((s) => replacements.get(s.id) || s)
              save()
            }
          } catch (err) {
            db.stickers = prev
            db.settings.lastLayout = before
            throw err
          }
          if (token !== current()) return
          close()
          run('book', subset[0].id)
          toast('书页已加入绘本，可从目录撤销排版')
        },
      )
    return paint()
  }
  return view(preview)
}
actions.bookDraft = () => {
  const unplaced = memories().filter((s) => source(s) && !s.placed && !s.text)
  if (!unplaced.length)
    return view(() =>
      show(
        '生成一版绘本',
        empty(
          'book-open',
          '暂无待整理的照片',
          '多选照片导入后，可以预览排版再采用。',
          btn('import', '从相册导入', 'image', 'primary'),
        ),
      ),
    )
  view(() => {
    const names = [...new Set(unplaced.map((s) => s.province).filter(Boolean))]
    show(
      '生成一版绘本',
      form(
        'scopeDraft',
        select('scope', '从哪里选照片？', ['全部待整理', '最近一趟旅行', ...names]) +
          `<div class="fields">${field('start', '起始日期', '', 'date') + field('end', '结束日期', '', 'date')}</div>` +
          '<label><input type="checkbox" name="private">包括私密照片，仅在本机排版</label><p>不会改动已有的书页。可在下一步更改排列顺序、预览和逐页选用。</p>',
        '选择照片',
      ),
    )
    actions.scopeDraft = (i, el, v) => {
      if (v.start && v.end && v.start > v.end) return toast('请检查起止日期')
      const latest = journeys()[0]?.items || []
      const batch = unplaced.filter(
        (s) =>
          (v.private || !s.privateOnly) &&
          (!v.start || cleanDate(s) >= v.start) &&
          (!v.end || cleanDate(s) <= v.end) &&
          (v.scope === '全部待整理' ||
            (v.scope === '最近一趟旅行' ? latest.includes(s) : v.scope === s.province)),
      )
      if (!batch.length) return toast('当前范围没有合适的照片')
      compose(batch.reverse())
    }
  })
}
actions.undoLayout = () =>
  confirmAction(
    '撤销最近一次排版？',
    '只把上次排版中仍在原页的照片取下，照片与寄语留在相册。',
    '撤销排版',
    () => {
      const layout = db.settings.lastLayout || []
      const pageById = new Map(layout.map((s) => [s.id, s.page]))
      const before = db.stickers
      db.stickers = db.stickers.map((s) =>
        s.placed && pageById.has(s.id) && pageById.get(s.id) === s.page
          ? { ...s, placed: false }
          : s,
      )
      delete db.settings.lastLayout
      try {
        save()
      } catch (err) {
        db.stickers = before
        db.settings.lastLayout = layout
        throw err
      }
      close()
      run('album')
      toast('已取下上次排版的照片')
    },
  )
