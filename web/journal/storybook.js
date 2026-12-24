import {
  db,
  photos,
  cleanDate,
  place,
  source,
  journeys,
  uid,
  request,
  storeStory,
  removeStory,
} from './state.js'
import {
  $,
  actions,
  back,
  btn,
  cleanup,
  confirmAction,
  current,
  download,
  esc,
  field,
  icon,
  image,
  row,
  run,
  show,
  toast,
  tool,
  view,
} from './ui.js'
import { shotDate } from './capture.js'
import { paintFrame, scaled, styles } from './story-art.js'
import { completeDesign, newLayout } from './story-design.js'
import { storySpread, storyPdf } from './story-paper.js'

const bookById = (id) => db.storybooks.find((b) => b.id === id)
const permitted = (s) => s && !s.privateOnly && !s.builtin && !s.text && source(s)
const locked = (book) =>
  book.pages.some(
    (p) =>
      p.sourceId && [...db.stickers, ...db.trash].some((s) => s.id === p.sourceId && s.privateOnly),
  )
const thumb = (src, alt = '') => `<img loading="lazy" src="${esc(src)}" alt="${esc(alt)}">`
const first = (book) => book.frames[0]
const limit = 24
// Some small models concatenate the first and last chapter headings.
function coverTitle(value) {
  const raw = value
    .replace(/[《》]/g, '')
    .split(/[：:]/)[0]
    .trim()
  const pair = raw.match(/^([^与\s]+)与\S+\s+([^与\s]+)与\S+$/)
  return (pair ? pair[1] + '与' + pair[2] : raw).slice(0, 18)
}
function sentence(value, limit) {
  const s = value
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(^|[。！？])我注意到/g, '$1')
    .replace(/，这是一段(?:美丽的旅程|美好的时光)/g, '')
    .replace(/，(?:仿佛在诉说|形成了一幅美丽的画面)[^。！？]*([。！？])/g, '$1')
  if (s.length <= limit) return s
  return (
    s.slice(0, limit).replace(/[^。！？]*$/, '') ||
    s.slice(0, limit - 1).replace(/[，、]$/, '') + '…'
  )
}

// A browser-only path from selected photos and real notes to an editable spread.
// It never opens a model connection and never invents an event for a photo.
async function paperDraft(items, options = {}) {
  if (!items.length || items.length > limit || !items.every(permitted))
    return toast('请先选择 1 至 24 张非私密照片')
  const style = options.style || 'wash'
  const sample = !!options.sample
  const first = items[0]
  const local = [...new Set(items.map((s) => s.city || s.place || s.province).filter(Boolean))]
  const dates = [...new Set(items.map(cleanDate).filter(Boolean))].sort()
  const period = [...new Set([dates[0], dates.at(-1)].filter(Boolean))].join(' — ')
  const book = {
    id: 'story_' + uid(),
    style,
    created: Date.now(),
    pages: [],
    frames: [],
    title: (options.title || (local.length ? local[0] + '手记' : first.title || '沿途拾光')).slice(
      0,
      18,
    ),
    preface: (
      options.preface ||
      [period, local.join(' · ')].filter(Boolean).join('\n') ||
      '把相册里舍不得删的几张，放在了一起。'
    ).slice(0, 80),
    sample,
  }
  const render = async () => {
    show(
      '本机成书',
      `<div class="story-progress"><h3 id="ink-progress" role="status">正在准备画纸…</h3><progress max="${items.length}" value="0"></progress><p>在这台设备上绘制，不上传照片。${sample ? '这是样书，保存后才会加入书架。' : '保留你的文字，成书后仍可逐页修改。'}</p>${btn('back', '取消')}</div>`,
      'compact',
    )
    const label = $('#ink-progress')
    const bar = $('.story-progress progress')
    try {
      for (const [i, s] of items.entries()) {
        if (!label.isConnected) return
        if (!permitted(s)) throw Error('有照片已设为私密，请重新选择。')
        label.textContent = `正在画第 ${i + 1} / ${items.length} 页`
        await new Promise((r) => requestAnimationFrame(r))
        const canvas = await scaled(s.photo || source(s), 880)
        if (!label.isConnected) return
        const day = cleanDate(s)
        const title = String(s.title || s.place || s.city || '第 ' + (i + 1) + ' 页')
          .trim()
          .slice(0, 15)
        const note = String(s.message || s.note || '').trim()
        const page = {
          date: day,
          place: place(s),
          sourceId: db.stickers.includes(s) ? s.id : '',
          heading: title,
          ratio: canvas.width / canvas.height,
          story: (
            note ||
            [day, s.place || s.city || s.province || '写下照片之外，还记得的那一刻。']
              .filter(Boolean)
              .join(' · ')
          ).slice(0, 110),
          aside: String(
            s.aside || s.place || s.city || (day ? day.replaceAll('-', ' · ') : '沿途手记'),
          ).slice(0, 20),
          detail: [s.title, place(s)].filter(Boolean).join(' · ').slice(0, 65),
          palette: s.palette || '日光',
          brush: s.brush || '静物',
          focus: '中',
          cloud: false,
        }
        book.frames.push(paintFrame(canvas, style, page))
        book.pages.push(page)
        canvas.width = 1
        bar.value = i + 1
      }
      if (!label.isConnected) return
      if (!items.every(permitted) || locked(book)) throw Error('照片隐私状态有变化，请重新选择。')
      editor(completeDesign(book), true, 0, true)
    } catch (e) {
      if (!label.isConnected) return
      back()
      toast('这次未能完成绘制，请检查选中的照片。')
    }
  }
  view(render, !!options.replace)
}

function start(initial = [], onlyTrip = false, initialNote = '') {
  let items = [...new Set([...initial, ...(onlyTrip ? [] : photos())].filter(permitted))]
  const chosen = initial.filter(permitted).slice(0, limit)
  let style = 'wash',
    note = initialNote,
    cloud = false,
    gpt = true,
    direct = false,
    query = '',
    busy = false
  const render = () => {
    show(
      'AI 生成绘本',
      `<div class="story-maker">
      <section><div class="story-line"><h3>选择照片</h3>
        ${btn('storyFiles', '从设备选择', 'image', 'link')}</div>
        <input type="file" hidden multiple id="story-files" accept="image/*">
        <div class="story-line story-search"><input id="story-search" type="search" aria-label="查找照片" placeholder="搜索地点、日期或标题" value="${esc(query)}">
        ${btn('storyAll', '选中本组', '', 'link')}</div>
        <div id="story-grid"></div>
        <p class="story-hint">按你选的顺序讲故事，最多 24 张。私密照片已排除。</p>
      </section>
      <section class="story-choices">
        <div class="story-line"><h3>绘本顺序 <small id="story-count"></small></h3>${btn('storyClear', '清空', '', 'link')}</div>
        <div id="story-order"></div>
        <h3>插画风格</h3>
        <div class="story-styles">${Object.entries(styles)
          .map(([key, label]) =>
            btn(
              'storyStyle',
              `<canvas width="136" height="94"></canvas><span>${label}</span>`,
              '',
              '',
              key,
              'aria-pressed="' + (key === style) + '"',
            ),
          )
          .join('')}</div>
        ${field('story-note', '给 AI 的提示（选填）', note, 'area', 'maxlength="160" placeholder="例如，写成一封给未来自己的信"')}
        <label class="edition-switch"><input type="checkbox" id="story-gpt" ${gpt ? 'checked' : ''}><span><strong>GPT 6.3 整本创作</strong><small>让不同画面串成一个故事，按内容设计每一页</small></span></label>
        <label id="story-vision-option"><input type="checkbox" id="story-vision" ${direct ? 'checked' : ''}>GPT 直接识图 <small>需发送所选缩略图</small></label>
        <details ${cloud ? 'open' : ''}><summary>插画生成方式</summary>
        <p>默认由设备根据照片和所选画风绘制插画，识图方式不影响画笔选择。</p>
        <label><input type="checkbox" id="story-cloud" ${cloud ? 'checked' : ''}>使用云端 AI 重绘</label>
        <p>需配置豆包绘图服务，可能计费。勾选后会将选中照片的缩略图发给该服务。失败时可改用本地画笔。</p></details>
        <div class="story-submit">
          <p id="edition-info"></p>
          ${btn('generateStory', '生成绘本', 'sparkles', 'primary')}
          ${btn('paperNow', '本机快速成书 · 不上传', 'book-open', 'local-paper')}</div>
      </section></div>`,
      'wide story-dialog',
    )
    const info = () => {
      $('#story-vision-option').hidden = !gpt
      $('#edition-info').textContent =
        (direct
          ? '所选缩略图、备注、地点、日期和提示将发给 724codes，供 GPT 识图、写作并排版。'
          : '所选缩略图交给书屋识图。') +
        (direct
          ? ''
          : gpt
            ? '画面描述、备注、地点、日期和提示将发往 724codes 编排，GPT 不接收照片。'
            : '文字和排版使用书屋本地创作。') +
        (cloud ? '另将缩略图交给豆包重绘。' : '')
    }
    info()
    $('#story-gpt').onchange = (e) => {
      gpt = e.target.checked
      if (!gpt) direct = $('#story-vision').checked = false
      info()
    }
    $('#story-vision').onchange = (e) => {
      direct = gpt && e.target.checked
      info()
    }
    const files = $('#story-files')
    const updateThumbnails = async (src) => {
      const canvas = await scaled(src, 170)
      if (!files.isConnected || example !== src) return
      for (const el of document.querySelectorAll('.story-styles button')) {
        const art = paintFrame(canvas, el.dataset.id, { palette: '日光', focus: '中' })
        const im = await image(art)
        if (!files.isConnected || example !== src) return
        const c = el.querySelector('canvas')
        const scale = Math.max(c.width / im.width, c.height / im.height)
        c.getContext('2d').drawImage(
          im,
          (c.width - im.width * scale) / 2,
          (c.height - im.height * scale) / 2,
          im.width * scale,
          im.height * scale,
        )
      }
    }
    let example
    const visible = () =>
      items.filter((s) =>
        [place(s), cleanDate(s), s.title, s.note].join(' ').includes(query.trim()),
      )
    const draw = () => {
      const group = visible()
      const preview = source(chosen[0] || items[0] || {}) || 'assets/room/art-b.jpg'
      if (example !== preview) {
        example = preview
        updateThumbnails(preview).catch(() => {})
      }
      $('#story-grid').innerHTML = group.length
        ? group
            .map((s) => {
              const i = chosen.indexOf(s)
              return btn(
                'pickStory',
                thumb(source(s), s.title || place(s) || '旅行照片') +
                  `<span>${i < 0 ? '+' : i + 1}</span><small>${esc(s.place || s.city || cleanDate(s) || '照片')}</small>`,
                '',
                '',
                s.id,
                'aria-pressed="' + (i >= 0) + '"',
              )
            })
            .join('')
        : `<div class="story-empty">${icon('image', 35)}<h3>${items.length ? '没有找到匹配的照片' : '从一张照片开始'}</h3>
      <p>${items.length ? '换一个关键词试试。' : '可以直接多选设备里的照片，也可以先去相册拍照、记录地点。'}</p>${btn('storyFiles', '选择照片', 'image', 'primary')}</div>`
      $('#story-count').textContent = chosen.length + ' / ' + limit
      $('#story-order').innerHTML =
        chosen
          .map(
            (s, i) => `<div>${thumb(source(s))}<b>${i + 1}</b>
        ${tool('unpickStory', '移除第 ' + (i + 1) + ' 张', 'x', i)}
        <div>${i ? tool('storyEarlier', '往前移', 'chevron-left', i) : ''}${i < chosen.length - 1 ? tool('storyLater', '往后移', 'chevron-right', i) : ''}</div></div>`,
          )
          .join('') || '<p>按选择顺序成书，第一张用作封面。</p>'
      $('[data-do=paperNow]').disabled = !chosen.length || busy
      $('[data-do=generateStory]').disabled = !chosen.length || busy
      $('[data-do=storyClear]').disabled = !chosen.length
      $('[data-do=storyAll]').disabled = !group.length
    }
    draw()
    $('#story-search').oninput = (e) => {
      query = e.target.value
      draw()
    }
    $('[name=story-note]').oninput = (e) => {
      note = e.target.value
    }
    $('#story-cloud').onchange = (e) => {
      cloud = e.target.checked
      info()
    }
    actions.storyFiles = () => {
      files.value = ''
      files.click()
    }
    files.onchange = async () => {
      const list = [...files.files]
      if (!list.length) return
      if (list.length + chosen.length > limit)
        return toast('本次还可以选择 ' + (limit - chosen.length) + ' 张')
      if (list.some((f) => f.size > 32 * 1024 * 1024 || !f.type.startsWith('image/')))
        return toast('请选择每张不超过 32 MB 的图片')
      busy = true
      draw()
      try {
        const additions = []
        for (const f of list) {
          const url = URL.createObjectURL(f)
          try {
            const photo = (await scaled(url, 1280)).toDataURL('image/jpeg', 0.92)
            if (!files.isConnected) return
            additions.push({ id: uid(), photo, ...(await shotDate(f)) })
          } finally {
            URL.revokeObjectURL(url)
          }
        }
        if (!files.isConnected) return
        items = [...additions, ...items]
        chosen.push(...additions.slice(0, limit - chosen.length))
        query = ''
        $('#story-search').value = ''
      } catch {
        if (files.isConnected) toast('有图片无法读取，请换一组照片重试')
      } finally {
        busy = false
        if (files.isConnected) draw()
      }
    }
    actions.pickStory = (id) => {
      const s = items.find((p) => p.id === id)
      if (chosen.includes(s)) chosen.splice(chosen.indexOf(s), 1)
      else if (chosen.length < limit) chosen.push(s)
      else return toast('一本最多 24 张，先移除一张再选吧')
      draw()
    }
    actions.unpickStory = (i) => {
      chosen.splice(+i, 1)
      draw()
    }
    actions.storyAll = () => {
      const group = visible()
        .filter((s) => !chosen.includes(s))
        .reverse()
      const room = limit - chosen.length
      chosen.push(...group.slice(0, room))
      draw()
      if (group.length > room) toast('已选满 24 张，可以调整顺序或移除照片')
    }
    actions.storyClear = () => {
      chosen.length = 0
      draw()
    }
    const shift = (i, dir) => {
      chosen.splice(+i + dir, 0, ...chosen.splice(+i, 1))
      draw()
    }
    actions.storyEarlier = (i) => shift(i, -1)
    actions.storyLater = (i) => shift(i, 1)
    actions.storyStyle = (k, el) => {
      style = k
      for (const b of el.parentElement.children) b.setAttribute('aria-pressed', String(el === b))
    }
    const preface = () => (onlyTrip && note === initialNote ? initialNote : '')
    actions.paperNow = () => paperDraft([...chosen], { style, preface: preface() })
    actions.generateStory = () => {
      if (busy || !chosen.length) return
      if (chosen.some((s) => !permitted(s))) return toast('所选照片中有私密内容，请重新选择')
      const task = {
        photos: [...chosen],
        preface: preface(),
        note,
        cloud,
        gpt,
        direct,
        book: { id: 'story_' + uid(), style, created: Date.now(), pages: [], frames: [] },
      }
      if (cloud || direct)
        confirmAction(
          '确认发送所选缩略图？',
          '将向' +
            [direct && '724codes 的 GPT 6.3 识图服务', cloud && '豆包绘图服务']
              .filter(Boolean)
              .join('和') +
            '发送 ' +
            chosen.length +
            ' 张缩略图，可能产生费用。' +
            (direct ? '画面将和相关备注一起用于本次创作。' : ''),
          '发送并绘制',
          () => generate(task, true),
        )
      else generate(task)
    }
  }
  view(render)
  if (initial.length > limit) toast('已选前 24 张，可调整本册的照片')
}

// A journal opened directly on the host can use its already running Ollama.
// Other origins always use the same-origin service, never the visitor's localhost.
let useCpu = false
async function writePages(payload, signal) {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname))
    return request('/api/ai/storybook', payload, signal)
  const spec = await request('journal/story-model.json', null, signal)
  if (useCpu) spec.options.num_gpu = 0
  async function ask(content, properties, photo, retry = false) {
    const message = { role: 'user', content }
    if (photo) message.images = [photo.split(',')[1]]
    const response = await fetch('http://127.0.0.1:11434/api/chat', {
      method: 'POST',
      signal: AbortSignal.any([signal, AbortSignal.timeout(105000)]),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: spec.model,
        stream: false,
        messages: [message],
        format: { type: 'object', properties, required: Object.keys(properties) },
        options: retry ? { ...spec.options, seed: 4173, temperature: 0.13 } : spec.options,
        keep_alive: '5m',
      }),
    })
    if (!response.ok) {
      if (response.status >= 500 && spec.options.num_gpu !== 0) {
        useCpu = true
        spec.options.num_gpu = 0
        return ask(content, properties, photo, retry)
      }
      throw Error('本机看图模型未就绪，请检查 Ollama 和 ' + spec.model)
    }
    let result
    try {
      result = JSON.parse((await response.json()).message.content)
    } catch {
      if (signal.aborted) throw Error('已停止')
    }
    if (
      !Object.keys(properties).every((k) => typeof result?.[k] === 'string' && result[k].trim())
    ) {
      if (!retry) return ask(content + ' 每个字段只写一句短句。', properties, photo, true)
      throw Error('AI 返回的文字不完整，可以继续生成。')
    }
    return result
  }
  const prior = payload.previous.slice()
  const pages = []
  try {
    for (const photo of payload.photos) {
      const text =
        spec.pagePrompt +
        JSON.stringify({
          我的补充: payload.note,
          照片备注: photo.caption,
          此前章节: prior.slice(-3),
        })
      const p = await ask(text, spec.page, photo.image)
      const heading = p.heading.trim().slice(0, 15)
      const story = sentence(p.story, 85)
      pages.push({
        heading,
        story,
        detail: String(p.detail || '').slice(0, 65),
        palette: spec.page.palette.enum.includes(p.palette) ? p.palette : '日光',
        focus: p.focus,
        brush: p.brush,
      })
      prior.push(heading + ' ' + story.slice(0, 30))
    }
    if (!payload.last) return { pages }
    const outline = { 开篇: prior[0], 中间章节: prior.slice(1, -1), 末页: prior.at(-1) }
    const cover = await ask(spec.coverPrompt + JSON.stringify(outline), spec.cover)
    return {
      pages,
      title: coverTitle(cover.title),
      preface: sentence(cover.preface, 80),
    }
  } catch (error) {
    if (signal.aborted) throw error
    if (error instanceof TypeError) {
      try {
        return await request('/api/ai/storybook', payload, signal)
      } catch (e) {
        if (e.status === 404)
          throw Error('请先在书屋电脑启动 Ollama 和 qwen2.5vl:3b 模型，再继续生成。')
        throw e
      }
    }
    if (error.name === 'TimeoutError') throw Error('本机模型响应较慢，可稍后继续生成')
    throw error
  }
}
async function composeEdition(book, note, signal, rewrite = false, thumbnails) {
  const scenes = book.pages.map(
    ({ heading, story, detail, ratio, caption, focus, palette, brush, place, date }) => ({
      heading,
      story,
      detail,
      ratio,
      caption,
      focus,
      palette,
      brush,
      place,
      date,
    }),
  )
  const edition = await request(
    '/api/ai/storybook',
    {
      stage: 'edition',
      scenes,
      style: styles[book.style],
      note,
      rewrite,
      ...(thumbnails ? { thumbnails, shareThumbnails: true } : {}),
    },
    signal,
  )
  if (
    !edition.title ||
    !edition.preface ||
    !edition.cover ||
    edition.model !== 'gpt-6.3-astra' ||
    edition.effort !== 'low' ||
    edition.pages?.length !== scenes.length ||
    !edition.pages.every((page) => page.layout && page.heading && page.story)
  )
    throw Error('这版绘本没有排完，请重新编排。')
  const { title, preface, ink, mark, cover, model, effort } = edition
  const pages = book.pages.map((page, i) => {
    const { heading, story, layout, aside } = edition.pages[i]
    const { detail, brush, palette, focus } = edition.pages[i]
    return {
      ...page,
      heading,
      story,
      layout,
      aside,
      ...(thumbnails ? { detail, brush, palette, focus } : {}),
    }
  })
  return completeDesign({ ...book, title, preface, ink, mark, cover, model, effort, pages })
}
function generate(task, replace = false) {
  const { photos: items, book } = task
  const count = items.length
  const progress = async () => {
    show(
      '正在创作绘本',
      `<div class="story-progress"><div>${items
        .slice(0, 3)
        .map((s) => thumb(source(s)))
        .join('')}</div>
      <h3 role="status" id="story-status">正在准备照片…</h3>
      <progress max="${2 * count + 1}" value="0"></progress>
      <p>${task.direct ? 'GPT 6.3 正在阅读所选照片并编排整本绘本。' : task.gpt ? '书屋逐张识图，GPT 6.3 统筹文字与版面，最后绘制插画。' : '书屋逐张识图并排版。'}请保持页面打开。</p>
      ${btn('back', '停止生成')}</div>`,
      'compact story-dialog',
    )
    const controller = new AbortController(),
      signal = controller.signal
    cleanup(() => controller.abort())
    const status = $('#story-status'),
      bar = $('.story-progress progress')
    const check = () => {
      if (signal.aborted || !status.isConnected) throw Error('已停止')
    }
    const update = (label, n) => {
      check()
      status.textContent = label
      bar.value = n
    }
    try {
      if (task.direct && !task.designed) {
        const scenes = [],
          thumbnails = []
        for (const s of items) {
          check()
          if (!permitted(s)) throw Error('所选照片隐私状态已变更，请重新选图。')
          const canvas = await scaled(s.photo || source(s), count > 12 ? 364 : 468)
          const src = canvas.toDataURL('image/jpeg', 0.8)
          thumbnails.push(src.length > 160000 ? canvas.toDataURL('image/jpeg', 0.58) : src)
          scenes.push({
            ratio: canvas.width / canvas.height,
            sourceId: db.stickers.includes(s) ? s.id : '',
            date: cleanDate(s),
            place: place(s),
            caption: [s.title, s.message || s.note].filter(Boolean).join(' · ').slice(0, 130),
          })
          update('正在准备第 ' + scenes.length + ' 张插画…', scenes.length)
        }
        check()
        if (items.some((s) => !permitted(s))) throw Error('请重新核对照片隐私设置。')
        update('GPT 6.3 正在读图、写作并设计页面…', count)
        const draft = await composeEdition(
          { ...book, pages: scenes },
          task.note,
          signal,
          false,
          thumbnails,
        )
        check()
        for (const page of draft.pages) delete page.caption
        Object.assign(book, draft)
        task.designed = true
      }
      while (book.pages.length < count) {
        const offset = book.pages.length
        const chunk = items.slice(offset, offset + 3)
        const last = offset + chunk.length === count
        update(
          '正在读图，寻找细节 · ' +
            (offset + 1) +
            (chunk.length > 1 ? ' – ' + (offset + chunk.length) : '') +
            ' / ' +
            count,
          offset,
        )
        const photos = []
        for (const s of chunk) {
          if (!permitted(s)) throw Error('这张照片已设为私密，无法生成')
          const canvas = await scaled(s.photo || source(s), 420)
          photos.push({
            image: canvas.toDataURL('image/jpeg', 0.84),
            ratio: canvas.width / canvas.height,
            caption: [place(s), s.title, s.message || s.note]
              .filter(Boolean)
              .join(' · ')
              .slice(0, 130),
          })
        }
        check()
        const result = await writePages(
          {
            photos,
            previous: book.pages.map((p) => p.heading + ' ' + p.story.slice(0, 30)),
            note: task.note,
            last: last && !task.gpt,
          },
          signal,
        )
        check()
        if (
          result.pages?.length !== chunk.length ||
          !result.pages.every((p) => p?.heading && p.story) ||
          (last && !task.gpt && (!result.title || !result.preface))
        )
          throw Error('AI 没有写完这几页，请重试')
        chunk.forEach((s, i) =>
          book.pages.push({
            ...result.pages[i],
            ratio: photos[i].ratio,
            caption: photos[i].caption,
            sourceId: db.stickers.includes(s) ? s.id : '',
            date: cleanDate(s),
            place: place(s),
          }),
        )
        if (last) {
          book.title = result.title || book.pages[0].heading
          book.preface =
            result.preface ||
            task.note.slice(0, 80) ||
            book.pages[0].detail ||
            book.pages[0].story.slice(0, 80)
        }
      }
      if (!task.designed) {
        if (items.some((s) => !permitted(s))) throw Error('所选照片的隐私状态已变更，请返回选图。')
        if (task.gpt) {
          update('GPT 6.3 正在写整本故事、安排图文和留白…', count)
          const draft = await composeEdition(book, task.note, signal)
          check()
          Object.assign(book, draft)
        } else completeDesign(book)
        for (const page of book.pages) delete page.caption
        task.designed = true
      }
      while (book.frames.length < count) {
        const i = book.frames.length,
          page = book.pages[i],
          s = items[i]
        update(
          (task.cloud ? '云端重绘' : '绘制' + styles[book.style]) + ' · ' + (i + 1) + ' / ' + count,
          count + 1 + i,
        )
        if (!permitted(s)) throw Error('所选照片的隐私状态已变更，请返回选图。')
        await new Promise((r) => requestAnimationFrame(r))
        const canvas = await scaled(s.photo || source(s), 1000)
        check()
        let art
        if (task.cloud) {
          const res = await request(
            '/api/images',
            {
              image: canvas.toDataURL('image/jpeg', 0.87),
              size: '2K',
              prompt:
                '把参考照片画成一本旅行绘本中的一页' +
                styles[book.style] +
                '插画。温润纸张质感，自然光，统一克制的颜色，以' +
                page.palette +
                '为主。保留原画面的场景、主体数量和构图，不添加人物、文字、边框或水印。',
            },
            signal,
          )
          check()
          if (!/^data:image\/(jpeg|png|webp);base64,/.test(res.image))
            throw Error('重绘服务未返回插画')
          art = (await scaled(res.image, 1200)).toDataURL('image/jpeg', 0.92)
        } else art = paintFrame(canvas, book.style, page)
        check()
        book.frames.push(art)
        page.cloud = task.cloud
      }
      check()
      editor(book, true, 0, true)
    } catch (error) {
      if (signal.aborted || !status.isConnected) return
      const artFailure = task.cloud && task.designed
      const editFailure = task.gpt && !task.designed && book.pages.length === count
      const visionFailure = task.gpt && !task.designed && book.pages.length < count
      const reason = artFailure
        ? '云端重绘未完成。可改用本地画笔，整本书将统一画风，已写好的文字会保留。'
        : error.status === 404
          ? '书屋服务尚未加载绘本功能。'
          : error.message
      show(
        '创作暂停',
        `<h3>${artFailure ? '插画服务暂时不可用' : '这次没能完成绘本'}</h3><p>${esc(reason)}</p>
        <div class="buttons">${btn('back', '返回选图') + btn('storyRetry', '继续生成', 'refresh-cw') + (visionFailure ? btn('storyVisionRetry', task.direct ? '改用书屋识图' : '改用 GPT 识图', 'image', 'primary') : '') + (editFailure ? btn('storyLocalText', '用本地文稿成书', 'book-open', 'primary') : '') + (artFailure ? btn('storyLocal', '改用本地画笔', 'pencil', 'primary') : !editFailure ? btn('storyPaperRetry', '选图不变，改用本机成书', 'book-open') : '')}</div>`,
        'compact',
      )
      actions.storyPaperRetry = () =>
        paperDraft(items, { style: book.style, preface: task.preface, replace: true })
      actions.storyVisionRetry = () => {
        if (task.direct) {
          task.direct = false
          generate(task, true)
          return
        }
        const old = $('[data-do=storyVisionRetry]')
        old.disabled = true
        old
          .closest('.buttons')
          .insertAdjacentHTML(
            'afterend',
            `<p>将向 724codes 发送所选的 ${count} 张缩略图、相关备注、地点、日期和提示，可能计费。</p>${btn('storyVisionConfirm', '确认发送并创作', 'sparkles', 'primary')}`,
          )
      }
      actions.storyVisionConfirm = () => {
        task.direct = true
        generate(task, true)
      }
      actions.storyLocalText = () => {
        task.gpt = false
        generate(task, true)
      }
      actions.storyRetry = () => generate(task, true)
      actions.storyLocal = () => {
        task.cloud = false
        book.frames.length = 0
        generate(task, true)
      }
    }
  }
  view(progress, replace)
}

function editor(original, fresh = false, startAt = 0, replace = false) {
  let book = { ...original, pages: original.pages.map((p) => ({ ...p })) }
  let n = startAt,
    rev = 0,
    leftPage = false,
    other,
    variation = 0,
    requestNote = ''
  const alternate = () => {
    const prior = book
    book = other
    other = prior
    render()
  }
  const render = () => {
    const page = n ? book.pages[n - 1] : book
    const titleKey = n ? 'heading' : 'title',
      textKey = n ? 'story' : 'preface'
    show(
      fresh ? (book.sample ? '样书草稿' : '绘本草稿') : '编辑绘本',
      `<div class="picturebook-edit">
      <section><div id="story-proof" class="${leftPage ? 'verso' : ''}" role="img" aria-label="${leftPage ? '左页' : '右页'}预览"></div>
        <div class="story-line">${btn('storyPrev', '上一页', 'chevron-left', '', '', n ? '' : 'disabled')}
        <b>${n ? '第 ' + n + ' / ' + book.pages.length + ' 章' : leftPage ? '卷首语' : '封面'}</b>
        ${btn('storyNext', '下一页', 'chevron-right', '', '', n === book.pages.length ? 'disabled' : '')}</div>
       <div class="proof-tools">${btn('storySide', leftPage ? (n ? '看正文' : '看封面') : n ? '看左页' : '看卷首语', 'book-open', 'link')}${btn('storyPeek', '大图读', '', 'link')}${btn('storyArrange', '换个版式', 'refresh-cw', 'link')}</div>
      </section>
      <section><h3>${esc(styles[book.style])} · ${book.pages.length} 章 <small>${book.model === 'gpt-6.3-astra' ? 'GPT 6.3 编排' : '本地创作'}</small></h3>
        <div class="story-strip">${[null, ...book.pages].map((p, i) => btn('storyJump', i ? thumb(book.frames[i - 1], '第 ' + i + ' 章') : '封面', '', '', i, 'aria-pressed="' + (i === n) + '"')).join('')}</div>
        ${field('story-title', n ? '章节名' : '书名', page[titleKey], 'text', 'maxlength="' + (n ? 15 : 18) + '"')}
        ${field('story-text', n ? '这页的故事' : '卷首语', page[textKey], 'area', 'maxlength="' + (n ? 110 : 80) + '"')}
        ${n && book.design === 2 ? field('story-aside', '左页手记', page.aside || '', 'text', 'maxlength="20"') : ''}
        <div class="buttons">${btn('draftPdf', '下载整本 PDF', 'download') + (book.sample ? btn('makeStory', '换我的照片', 'image') : '')}</div>
        ${other ? btn('storyVersion', '对照另一版', 'book-open', 'link') : ''}
        <details class="new-edition"><summary>换一种讲法</summary>
        ${field('rewrite-note', '想要什么样的故事？', requestNote, 'area', 'maxlength="160" placeholder="例如，沿着水声写一封信，多留些空白"')}
        <p>把这本书的文字、画面描述和地点日期发给 724codes，重新写作与排版。插画保持原样，你可以对照两版再保存。</p>
        <div class="buttons">${btn('rewriteStory', '让 GPT 再创作一版', 'sparkles', 'primary')}</div></details>
        <div class="buttons">${btn('saveStory', fresh ? (book.sample ? '收藏样书' : '放入书架') : '保存修改', 'book-open', 'primary')}</div>
      </section></div>`,
      'wide story-dialog',
    )
    const proof = $('#story-proof'),
      id = ++rev
    const saveButton = $('[data-do=saveStory]')
    $('dialog header').insertBefore(saveButton, $('dialog header').lastElementChild)
    saveButton.classList.add('story-keep')
    const strip = $('.story-strip')
    strip.scrollLeft = Math.max(
      0,
      strip.querySelector('[aria-pressed=true]').offsetLeft - strip.clientWidth / 2,
    )
    let art
    let pendingPaint = 0
    const paint = () => {
      if (id !== rev || !proof.isConnected) return
      const [left, right] = storySpread(book, n, art)
      proof.replaceChildren(leftPage ? left : right)
      ;(leftPage ? right : left).width = 1
    }
    image(book.frames[Math.max(0, n - 1)])
      .then((img) => {
        art = img
        paint()
      })
      .catch(() => {
        proof.textContent = '无法打开插画'
      })
    for (const [key, selector] of [
      [titleKey, 'story-title'],
      [textKey, 'story-text'],
      ...(n && book.design === 2 ? [['aside', 'story-aside']] : []),
    ]) {
      $('[name=' + selector + ']').oninput = (e) => {
        page[key] = e.target.value
        leftPage = key === 'aside' || key === 'preface'
        proof.classList.toggle('verso', leftPage)
        proof.setAttribute('aria-label', leftPage ? '左页预览' : '右页预览')
        if (!n) $('.picturebook-edit .story-line b').textContent = leftPage ? '卷首语' : '封面'
        $('[data-do=storySide]').lastChild.textContent = leftPage
          ? n
            ? '看正文'
            : '看封面'
          : n
            ? '看左页'
            : '看卷首语'
        cancelAnimationFrame(pendingPaint)
        pendingPaint = requestAnimationFrame(paint)
      }
    }
    $('[name=rewrite-note]').oninput = (e) => {
      requestNote = e.target.value
    }
    actions.storyPeek = () => readEdition(book, n, leftPage)
    actions.draftPdf = async (key, el) => {
      if (locked(book)) return toast('这本书含有私密回忆，无法导出')
      const file = await storyPdf(book)
      if (el.isConnected && !locked(book)) download(file, file.name)
    }
    actions.storySide = () => {
      leftPage = !leftPage
      render()
    }
    actions.storyArrange = () => {
      if (!book.design) completeDesign(book)
      const currentLayout = n ? page.layout : book.cover
      const layout = newLayout(
        n ? page : book.pages[0],
        n,
        currentLayout,
        ++variation + book.created,
      )
      if (n) page.layout = layout
      else book.cover = layout
      leftPage = false
      render()
    }
    actions.storyVersion = alternate
    actions.rewriteStory = () => {
      if (locked(book)) return toast('这本绘本含私密照片，不能提交给 GPT。')
      const rewriting = async () => {
        show(
          '重新创作',
          '<div class="story-progress"><h3>GPT 6.3 正在换一个角度讲故事…</h3><p>保留这一版，等新稿写好后再比较。</p>' +
            btn('back', '停止创作') +
            '</div>',
          'compact',
        )
        const ctrl = new AbortController()
        cleanup(() => ctrl.abort())
        try {
          const next = await composeEdition(book, requestNote, ctrl.signal, true)
          if (ctrl.signal.aborted || current() !== rewriting) return
          other = book
          book = next
          leftPage = false
          back()
          toast('新稿已完成，可以对照另一版')
        } catch (e) {
          if (ctrl.signal.aborted || current() !== rewriting) return
          back()
          toast('本次编排未完成，原稿已保留。')
        }
      }
      view(rewriting)
    }
    actions.storyJump = (i) => {
      leftPage = false
      n = +i
      render()
    }
    actions.storyPrev = () => actions.storyJump(Math.max(0, n - 1))
    actions.storyNext = () => actions.storyJump(Math.min(book.pages.length, n + 1))
    actions.saveStory = async () => {
      if (!book.title.trim()) {
        actions.storyJump(0)
        return toast('请填写书名')
      }
      const empty = book.pages.findIndex((p) => !p.heading.trim() || !p.story.trim())
      if (empty >= 0) {
        actions.storyJump(empty + 1)
        return toast('请补全章节名和故事')
      }
      if (!fresh && !bookById(book.id)) return toast('这本绘本已移除')
      const token = current()
      await storeStory(book)
      if (current() !== token) return
      run('book', book.id)
      if (n && !fresh) run('jump', n)
      toast(fresh ? '已放入书架，左右滑动翻页' : '已保存修改')
    }
  }
  view(render, replace)
}
function shelf() {
  show(
    '绘本书架',
    `<div class="story-line"><h3>我的插画绘本 · ${db.storybooks.length} 本</h3>
      ${btn('makeStory', '新建绘本', 'sparkles', 'primary')}</div>
    <div class="story-shelf">${db.storybooks
      .map(
        (b) => `<article>
      ${btn('book', b.design === 2 ? `<canvas class="shelf-art" width="308" height="416" aria-label="${esc(b.title)}"></canvas>` : thumb(first(b)) + `<span>${esc(b.title)}</span>`, '', 'story-cover', b.id, 'aria-label="' + esc(b.title) + '"')}
      <p>${esc(styles[b.style])} · ${b.pages.length} 章</p>
      <div>${tool('editStory', '编辑绘本', 'pencil', b.id) + tool('sendStory', '分享绘本', 'download', b.id) + tool('removeStory', '移除绘本', 'trash-2', b.id)}</div></article>`,
      )
      .join('')}</div>
      ${!db.storybooks.length ? '<p>选几张照片，让 AI 把旅途画成一本书。</p>' : ''}
      ${row('book', '我的旅行绘本', 'book-open', '继续翻阅手工整理的照片和随笔')}`,
    'wide story-dialog',
  )
  for (const canvas of document.querySelectorAll('.shelf-art')) {
    const book = bookById(canvas.parentElement.dataset.id)
    image(first(book))
      .then((img) => {
        if (!canvas.isConnected) return
        const [left, right] = storySpread(book, 0, img)
        canvas.getContext('2d').drawImage(right, 0, 0, canvas.width, canvas.height)
        left.width = right.width = 1
      })
      .catch(() => {
        if (canvas.isConnected) canvas.replaceWith(book.title)
      })
  }
}
// Read both leaves even on phones where the physical book focuses on the right page.
function readEdition(book, chapter = 0, leftPage = false) {
  // 封面在卷首语之前，各章则先读左页手记，再读右页正文。
  let index = chapter ? chapter * 2 + Number(!leftPage) : Number(leftPage)
  const total = book.pages.length * 2 + 2
  const render = () => {
    const chapter = Math.floor(index / 2)
    const left = chapter ? index % 2 === 0 : index === 1
    const item = book.pages[Math.max(0, chapter - 1)]
    const label = chapter
      ? left
        ? item.aside || item.place || item.heading
        : item.heading + '。' + item.story
      : left
        ? book.preface
        : book.title
    show(
      book.title,
      `<div class="read-leaf" role="img" aria-label="${esc(label)}"></div>
   <nav class="read-controls">${btn('leafBack', '上一页', 'chevron-left', '', '', index ? '' : 'disabled')}<span>${index + 1} / ${total}</span>${btn('leafNext', '下一页', 'chevron-right', '', '', index === total - 1 ? 'disabled' : '')}</nav>`,
      'story-full',
    )
    const leaf = $('.read-leaf')
    image(book.frames[Math.max(0, chapter - 1)])
      .then((img) => {
        if (!leaf.isConnected) return
        const pair = storySpread(book, chapter, img)
        leaf.replaceChildren(pair[left ? 0 : 1])
        pair[left ? 1 : 0].width = 1
      })
      .catch(() => {
        if (leaf.isConnected) leaf.textContent = '插画无法加载'
      })
    const turn = (dir) => {
      if (index + dir < 0 || index + dir >= total || !leaf.isConnected) return
      index += dir
      render()
    }
    actions.leafBack = () => turn(-1)
    actions.leafNext = () => turn(1)
    let start
    leaf.onpointerdown = (e) => {
      if (e.isPrimary) {
        start = e.clientX
        leaf.setPointerCapture(e.pointerId)
      }
    }
    leaf.onpointerup = (e) => {
      if (!e.isPrimary || start == null) return
      const delta = e.clientX - start
      if (Math.abs(delta) > 35) turn(delta > 0 ? -1 : 1)
      else if (Math.abs(delta) < 6) turn(e.clientX < innerWidth / 2 ? -1 : 1)
      start = null
    }
    const keys = (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        turn(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    document.addEventListener('keydown', keys)
    cleanup(() => document.removeEventListener('keydown', keys))
  }
  view(render)
}
function share(id) {
  const book = bookById(id)
  if (locked(book)) return toast('这本书含有已设为私密的回忆，无法分享')
  return view(async () => {
    show('分享绘本', '<p id="story-export">正在准备整本 PDF…</p>', 'compact')
    const target = $('#story-export')
    try {
      const file = await storyPdf(book)
      if (!target.isConnected) return
      const native = navigator.canShare?.({ files: [file] })
      show(
        '分享绘本',
        `<h3>${esc(book.title)}</h3><p>包含封面、卷首语和 ${book.pages.length} 章图文。PDF 中保留书页显示的内容，不包含原始照片。</p>
        <div class="buttons">${btn('storyDownload', '下载 PDF', 'download', 'primary') + (native ? btn('storyShare', '分享文件', 'users') : '')}</div>`,
        'compact',
      )
      actions.storyDownload = () => download(file, file.name)
      actions.storyShare = async () => {
        try {
          await navigator.share({ files: [file], title: book.title })
        } catch (e) {
          if (e.name !== 'AbortError') toast('可以先下载 PDF 再分享')
        }
      }
      cleanup(() => {
        delete actions.storyDownload
        delete actions.storyShare
      })
    } catch (e) {
      if (target.isConnected) target.textContent = '无法制作 PDF，请检查本机插画是否完整。'
    }
  })
}
Object.assign(actions, {
  storyRead: (id, n) => readEdition(bookById(id), n),
  paperDraft,
  recapStory: (items, note) => start(items, true, note),
  makeStory: () => start(),
  storyOne: (id) => start(photos().filter((s) => s.id === id)),
  storyTrip: (i) => start((journeys()[i]?.items || []).filter(permitted).reverse(), true),
  storySelection: (items) => start(items),
  storyShelf: () => view(shelf),
  editStory: (id) => editor(bookById(id)),
  sendStory: share,
  storyChapters: (id) =>
    view(() => {
      const book = bookById(id)
      show(
        book.title,
        row('jump', '封面', 'book-open', book.preface, '0') +
          book.pages
            .map((p, i) =>
              row('jump', i + 1 + '　' + p.heading, 'image', p.place || p.date, String(i + 1)),
            )
            .join('') +
          row('storyShelf', '回到绘本书架', 'book-open'),
      )
    }),
  removeStory: (id) =>
    confirmAction(
      '移除这本绘本？',
      '会从本机删除《' + bookById(id).title + '》及其插画。相册原图和原有书页都会保留。',
      '移除',
      async () => {
        await removeStory(bookById(id))
        back()
      },
    ),
})
