import {
  db,
  save,
  chapters,
  cleanDate,
  source,
  place,
  memories,
  photos,
  today,
  journeys,
  anniversaries,
} from './state.js'
import {
  $,
  btn,
  tool,
  show,
  view,
  back,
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
  image,
  crop,
  download,
  confirmAction,
} from './ui.js'

import { compose } from './arrange.js'
import { placeFields, keptPoint } from './places.js'
export function grid(items, action = 'memory') {
  return `<div class="gallery">${items
    .map((s) =>
      btn(
        action,
        `${source(s) ? `<img loading="lazy" alt="" src="${esc(source(s))}">` : `<span class="writing">${esc(s.text)}</span>`}
    <b>${esc(s.title || s.city || s.text || '旅行照片')}</b><small>${esc(cleanDate(s))} ${esc(s.city || s.province)}</small>${s.privateOnly || s.video || s.favorite ? `<i>${[s.privateOnly ? '私密' : '', s.video ? 'Live' : '', s.favorite ? '收藏' : ''].filter(Boolean).join(' · ')}</i>` : ''}`,
        '',
        'photo',
        s.id,
      ),
    )
    .join('')}</div>`
}
const filters = ['全部', '待整理', '收藏', 'Live', '文字']
let filter = '全部',
  query = ''
const pick = (id) => db.stickers.find((s) => s.id === id)
function journeyDetail(index) {
  const trip = journeys()[index]
  if (!trip) return back()
  const { ongoing, items, date, cities } = trip
  const count = items.filter((s) => !s.placed).length
  show(
    ongoing ? '旅行中' : cities.slice(0, 2).join(' · ') || '旅行回顾',
    '<div class="lead"><h3>' +
      esc(date) +
      '</h3><p>' +
      esc(cities.join(' · ')) +
      '</p><p>' +
      items.length +
      ' 段回忆　·　' +
      count +
      ' 段待整理</p></div>' +
      '<div class="buttons">' +
      btn('camera', '继续拍摄', 'camera', 'primary') +
      btn('book', '翻到这一页', 'book-open', '', items.find((s) => s.placed)?.id || '') +
      btn('tripExport', '旅行长图', 'download', '', index) +
      '</div>' +
      (items.some((s) => !s.placed && source(s))
        ? row(
            'tripArrange',
            '把这趟照片整理成书',
            'book-open',
            '只整理待贴的照片，保留原有书页',
            index,
          )
        : '') +
      (items.some((s) => !s.privateOnly && source(s))
        ? row('storyTrip', 'AI 生成旅行绘本', 'sparkles', '用这趟旅程的照片写故事、画插图', index)
        : '') +
      row('memoir', '按日回看 · 旅行回忆录', 'pencil', '生成可编辑的本机文稿', index) +
      grid(items),
    'wide',
  )
}
function timeline() {
  const years = anniversaries()
  show(
    '旅行回顾',
    (years.length ? '<h3>往年今日</h3>' + grid(years) : '') +
      '<h3>按旅程回看</h3>' +
      journeys()
        .map(({ date, cities, ongoing, items }, i) =>
          row(
            'journey',
            (ongoing ? '旅行中 · ' : '') + (cities.join('、') || '旅途随笔'),
            'map-pin',
            date + ' · ' + items.length + ' 段回忆',
            i,
          ),
        )
        .join('') +
      '<p>相邻记录间隔超过 72 小时，自动分为下一段旅程。</p>',
  )
}
function album() {
  const content = () => {
    const items = memories().filter(
      (s) =>
        (filter === '全部' ||
          (filter === '待整理' && !s.placed) ||
          (filter === '收藏' && s.favorite) ||
          (filter === 'Live' && s.video) ||
          (filter === '文字' && s.text)) &&
        [place(s), s.date, s.title, s.note, s.message, s.text, ...(s.persons || [])]
          .join(' ')
          .includes(query),
    )
    if (!items.length)
      return empty(
        'search',
        query ? '没有匹配的回忆' : '这一栏还没有回忆',
        query ? '换个地点、日期或关键词试试。' : '试试切换到全部，或继续记录旅途。',
        btn('clearFilter', '全部回忆', '', 'primary'),
      )
    const months = new Map()
    for (const item of items) {
      const key = cleanDate(item).slice(0, 7)
      if (!months.has(key)) months.set(key, [])
      months.get(key).push(item)
    }
    return [...months]
      .map(
        ([key, group]) =>
          `<div class="inline month"><h3>${key ? esc(key.replace('-', ' 年 ') + ' 月') : '未注明日期'}</h3><small>${group.length} 段回忆</small></div>${grid(group)}`,
      )
      .join('')
  }
  const all = memories(),
    pending = photos().filter((s) => !s.placed).length
  const entry = `<div class="buttons album-tools">${btn('camera', '拍照', 'camera', 'primary') + btn('import', '导入照片', 'image') + btn('write', '写一段', 'type')}</div>`
  const hero = `<div class="travel-art album-art"><span>MY JOURNAL</span><h3>${all.length ? '路上的时光' : '从第一张照片开始'}</h3><p>${all.length ? journeys().length + ' 段旅程 · ' + all.length + ' 段回忆 · ' + chapters().length + ' 个章节' : '拍照或多选照片，记下地点，自动排成书页。'}</p></div>`
  show(
    '回忆相册',
    hero +
      entry +
      '<div class="story-entry">' +
      row('makeStory', 'AI 生成绘本', 'sparkles', '选照片，自动绘制插画、写下旅途故事') +
      (db.storybooks.length
        ? btn('storyShelf', '书架 · ' + db.storybooks.length, 'book-open', 'link')
        : '') +
      '</div>' +
      (all.length
        ? (pending
            ? row(
                'organize',
                '整理进绘本',
                'book-open',
                pending + ' 张待整理 · 选照片、调顺序、自动排版',
              )
            : '') +
          `<div class="album-search"><input id="query" aria-label="搜索回忆" type="search" placeholder="地点、人物、日期或文字" value="${esc(query)}">${btn('timeline', anniversaries().length ? '往年今日' : '旅行回顾', 'clock', 'link')}</div>
    <div class="chips ribbon">${filters.map((f) => btn('filter', f, '', filter === f ? 'on' : '', f)).join('')}</div><div id="results">${content()}</div>`
        : row('book', '翻开我的绘本', 'book-open', '贴入的回忆会按省份分章') +
          row('footprints', '看看足迹地图', 'map', '从地图选一处，补记去过的地方')),
    'wide journal-album',
  )
  if ($('#query'))
    $('#query').oninput = (e) => {
      query = e.target.value.trim()
      $('#results').innerHTML = content()
    }
}
export const fields = (s) =>
  field('title', '标题', s.title, 'text', 'maxlength="54" placeholder="给这一刻起个名字"') +
  (s.text ? field('text', '文字贴纸', s.text, 'area', 'required maxlength="80"') : '') +
  placeFields(s, cleanDate(s) || today()) +
  field(
    'message',
    '寄语',
    s.message || s.note,
    'area',
    'maxlength="200" placeholder="今天最想留住的细节…"',
  ) +
  '<details class="companions" ' +
  (s.persons?.length ? 'open' : '') +
  '><summary>同行的人</summary>' +
  field(
    'persons',
    '同行的人',
    (s.persons || []).join('、'),
    'text',
    'maxlength="90" placeholder="最多三人，用顿号分隔"',
  ) +
  `</details><label><input type="checkbox" name="privateOnly" ${s.privateOnly ? 'checked' : ''}>仅自己可见，不上传或分享</label>`
export function details(v, original) {
  if (v.persons.split(/[、，,]/).filter((s) => s.trim()).length > 3)
    throw Error('最多记录三位同行人。')
  const date = original?.takenAt ? new Date(original.takenAt) : new Date()
  const [year, month, day] = v.date.split('-').map(Number)
  date.setFullYear(year, month - 1, day)
  return {
    ...v,
    mapPoint: keptPoint(original, v),
    city: v.city.trim(),
    place: v.place.trim(),
    takenAt: date.getTime(),
    privateOnly: !!v.privateOnly,
    persons: v.persons
      .split(/[、，,]/)
      .map((s) => s.trim())
      .filter(Boolean),
  }
}
function detail(id) {
  const s = pick(id)
  if (!s) return back()
  show(
    s.title || '旅途随笔',
    `${s.video ? `<video class="preview" src="${esc(s.video)}" poster="${esc(s.photo || s.frame)}" playsinline controls></video>` : s.text ? `<div class="preview note">${esc(s.text)}</div>` : `<img class="preview" src="${esc(s.frame || s.photo)}" alt="旅行照片">`}
  <p>${esc([cleanDate(s), place(s), ...(s.persons || []), s.privateOnly ? '私密' : ''].filter(Boolean).join(' · '))}</p>
  <h3>${esc(s.message || s.note)}</h3><div class="buttons">
  ${btn('stick', s.placed ? '在绘本中查看' : '贴进绘本', 'book-open', 'primary', id) + btn('fav', s.favorite ? '已收藏' : '收藏', 'heart', s.favorite ? 'on' : '', id) + btn('edit', '编辑', 'pencil', '', id)}</div>
  ${!s.text && !s.privateOnly ? row('storyOne', '用这张照片做 AI 绘本', 'sparkles', '可继续添加照片', id) : ''}
  ${!s.text ? row('style', '画风与抠图', 'shapes', '', id) + row('guidePhoto', '听 AI 讲这一景', 'sparkles', '', id) : ''}
  ${s.video ? row('frame', '重新选取 Live 封面', 'play', '', id) : ''}
  ${s.placed && !s.privateOnly ? row('spreadPreview', '保存绘本双页', 'book-open', '保留照片排版与笔迹', id) : ''}
  ${!s.privateOnly ? row('publish', '写成社区游记', 'users', '先预览，再决定是否公开', id) + row('shareCard', '保存分享卡', 'download', '', id) : ''}
  ${!s.text && !s.privateOnly ? row('photoRoute', '在照片地图中查看', 'map', s.city || '补标拍摄地', id) : ''}
  ${s.placed && s.province ? row('mapAt', '查看省份足迹', 'map', s.province, s.province) : ''}
  ${s.photo ? row('original', '保存原片', 'image', '', id) : ''}
  ${row('remove', '移到回收站', 'trash-2', '', id)}`,
  )
}
async function output(items, kind) {
  const list = items.filter(
    (s) => !s.privateOnly && !s.builtin && (!s.text || kind === '分享卡' || kind === '旅行回忆录'),
  )
  if (!list.length) return toast('没有可导出的非私密回忆')
  const collage = kind === '贴纸打印页',
    card = kind === '分享卡'
  const cap = collage ? 30 : 10
  for (let start = 0; start < list.length; start += cap) {
    const part = list.slice(start, start + cap),
      canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = collage
      ? Math.ceil(part.length / 3) * 384 + 64
      : card
        ? 1350
        : 150 + part.length * 869
    const c = canvas.getContext('2d')
    c.fillStyle = collage ? '#fff' : '#faf4e6'
    c.fillRect(0, 0, 1080, canvas.height)
    c.fillStyle = '#1b473b'
    c.font = '44px LX'
    if (!collage) c.fillText('素旅记   /   ' + (card ? '旅途寄语' : '旅行回忆录'), 67, 91)
    for (const [i, s] of part.entries()) {
      const x = collage ? 35 + (i % 3) * 354 : 68,
        y = collage ? 32 + Math.floor(i / 3) * 384 : 140 + i * 869
      if (source(s)) {
        const img = await image((collage ? s.frame : s.photo) || source(s))
        if (collage) c.drawImage(img, x, y, 300, 300)
        else crop(c, img, x, y, 944, card ? 868 : 578)
      }
      c.font = '34px LX'
      c.fillStyle = '#6a604d'
      const pos = collage ? y + 340 : y + (card ? 940 : 639)
      c.fillText([cleanDate(s), place(s)].join('   '), x, pos, collage ? 300 : 944)
      if (!collage) {
        c.fillStyle = '#163f36'
        c.font = '45px LX'
        const lines =
          Array.from(s.text || s.message || s.title || '')
            .join('')
            .match(/.{1,20}/gu) || []
        lines.slice(0, 3).forEach((t, j) => c.fillText(t, x, pos + 66 + 61 * j, 930))
      }
    }
    download(canvas.toDataURL('image/jpeg', 0.94), `素旅记-${kind}-${start + 1}.jpg`)
  }
}
Object.assign(actions, {
  timeline: () => view(timeline),
  journey: (i) => view(() => journeyDetail(i)),
  tripArrange: (i) =>
    compose(
      journeys()
        [i].items.filter((s) => !s.placed && source(s))
        .reverse(),
    ),
  memoir: (i) => {
    const all = journeys()
      [i].items.filter((s) => !s.privateOnly)
      .reverse()
    if (!all.length) return toast('这一趟还没有可以导出的非私密回忆')
    const log = new Map()
    for (const s of all) {
      const day = cleanDate(s) || '旅途随笔'
      if (!log.has(day)) log.set(day, [])
      const title = s.place || s.city || s.province || ''
      log
        .get(day)
        .push(
          [title, s.text || s.message || s.note || s.title]
            .filter((v, j, a) => v && a.indexOf(v) === j)
            .join('　'),
        )
    }
    const key = all[0].id
    const summary = [...new Set(all.map((s) => s.city || s.province).filter(Boolean))].join(' → ')
    const result = [
      summary,
      ...[...log].map(
        ([date, entries], j) => '第 ' + (j + 1) + ' 天　' + date + '\n' + entries.join('\n'),
      ),
    ]
      .filter(Boolean)
      .join('\n\n')
    let draft = result
    view(() => {
      show(
        '旅行回忆录',
        form(
          'saveMemoir',
          '<p>按有记录的日期整理，仅使用非私密回忆。编辑后可保存文字文件，原始回忆不变。</p>' +
            field('copy', '回忆录正文', draft, 'area', 'required style="height:42dvh"'),
          '保存回忆录',
        ) + row('inspire', '下一次可以去', 'compass', '根据本机足迹推荐', all.at(-1).city),
      )
      const copy = $('[name=copy]')
      copy.oninput = () => {
        draft = copy.value
      }
      actions.saveMemoir = (i, el, v) =>
        download(
          new Blob([v.copy], { type: 'text/plain;charset=utf-8' }),
          '素旅记-' + (cleanDate(all[0]) || key) + '-回忆录.txt',
        )
    })
  },
  tripExport: (i) => output(journeys()[i].items, '旅行回忆录'),
  album() {
    filter = '全部'
    query = ''
    view(album)
  },
  clearFilter() {
    query = ''
    filter = '全部'
    album()
  },
  filter(f) {
    filter = f
    album()
  },
  memory: (id) => view(() => detail(id)),
  fav(id) {
    const s = pick(id)
    s.favorite = !s.favorite
    save()
    redraw()
  },
  edit: (id) =>
    view(() => {
      show('编辑回忆', form('update', fields(pick(id)), '保存修改', id))
    }),
  update(id, el, v) {
    Object.assign(pick(id), details(v, pick(id)))
    save()
    back()
  },
  remove(id) {
    confirmAction('移到回收站', '可在设置的回收站中恢复这段回忆。', '移入', () => {
      const s = pick(id)
      if (!s) return
      db.stickers.splice(db.stickers.indexOf(s), 1)
      db.trash.push({ ...s, deletedAt: Date.now() })
      save()
      close()
      toast('已移入回收站')
    })
  },
  shareCard: (id) => output([pick(id)], '分享卡'),
  original: (id) => download(pick(id).photo, '素旅记-原片.jpg'),
  export: () =>
    view(() =>
      show(
        '导出绘本',
        `<p>只导出已贴入绘本的非私密内容。超过 10 条的长图会分卷保存。</p>${document.body.dataset.station === 'book' ? row('spreadPreview', '保存当前双页', 'book-open', '保留排版与手写笔迹') : ''}${row('output', '旅行长图', 'image', '', '长图') + row('output', '贴纸打印页', 'printer', '', '贴纸打印页') + row('print', '成册打印 / 保存 PDF', 'book-open')}`,
        'compact',
      ),
    ),
  output: (kind) =>
    output(
      memories().filter((s) => s.placed),
      kind,
    ),
  print() {
    const items = memories().filter((s) => s.placed && !s.privateOnly && !s.text)
    if (!items.length) return toast('还没有可打印的非私密回忆')
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;left:-200vw;width:800px;height:1000px'
    document.body.append(frame)
    const doc = frame.contentDocument
    doc.open()
    doc.write(
      `<!doctype html><meta charset="utf-8"><title>素旅记 · 回忆录</title><style>body{font:20px/1.8 serif;color:#194439}article{break-after:page;padding:5%}img{width:100%;height:55vh;object-fit:contain}p{white-space:pre-wrap;overflow-wrap:anywhere}</style>` +
        items
          .map(
            (s) =>
              `<article><h1>${esc(s.title || '旅行随笔')}</h1>${source(s) ? `<img src="${esc(source(s))}">` : ''}<p>${esc(place(s) + ' · ' + cleanDate(s))}</p><p>${esc(s.text || s.message || s.note)}</p></article>`,
          )
          .join(''),
    )
    doc.close()
    frame.contentWindow.onafterprint = () => frame.remove()
    Promise.all([...doc.images].map((i) => i.decode()))
      .then(() => frame.contentWindow.print())
      .catch(() => {
        frame.remove()
        toast('图片读取失败')
      })
  },
})
