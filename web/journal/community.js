import { servicePath } from './online.js'
import { db, photos, source, sync, uid } from './state.js'
import {
  $,
  btn,
  tool,
  icon,
  view,
  show,
  actions,
  run,
  esc,
  toast,
  form,
  field,
  select,
  row,
  current,
  back,
  close,
  confirmAction,
  empty,
  image,
  cleanup,
} from './ui.js'

const api = (path, data) => sync('journal-community/' + path, data)
const categories = ['旅行手记', '自然风光', '城市漫步', '当地美食', '路线攻略']
const tabs = { '': '发现', following: '关注', saved: '收藏', mine: '我的' }
const portrait = {
  山野来信: 'miaozhai_day-sm',
  慢游日记: 'viewfinder-sm',
  阿禾漫游: 'avatar_ahe',
  老王寻味: 'avatar_laowang',
}
let supportsEditions
const isPick = (id) => id.startsWith('note-')
let catalogue
async function editions() {
  if (!catalogue)
    catalogue = fetch('journal/editions.json')
      .then((r) => r.json())
      .catch(() => {
        catalogue = null
        return []
      })
  return catalogue
}
const asset = (src, small = false) =>
  src.startsWith('assets/') ? src : 'journal/notes/' + src + (small ? '-sm' : '') + '.webp'
const picture = (id, i, thumb = false) =>
  servicePath('/api/sync/journal-community/') +
  encodeURIComponent(id) +
  '/' +
  (thumb ? 'thumb' : 'photo') +
  '/' +
  i
const pictureList = (p) =>
  p.pics
    ? p.pics.map((src) => asset(src))
    : Array.from({ length: p.images }, (_, i) => picture(p.id, i))
const draftKey = (name) => 'sulvji.draft.' + (name ? 'user.' + name : 'guest')
function stored(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}
const recall = (name) => stored(draftKey(name))
const safeMemory = (id) => db.stickers.find((s) => s.id === id && !s.builtin && !s.privateOnly)

// Guests can keep editorial bookmarks locally. On older sync services,
// reader posts still use the real, authenticated reaction endpoints.
function social(data) {
  const viewer = data.viewer || ''
  const localKey = 'sulvji.reading.' + (viewer ? 'user.' + viewer : 'guest')
  const local = stored(localKey) || { follows: [], liked: [], saved: [] }
  const linked = !!(data.social && viewer)
  const following = new Set([...(data.following || []), ...local.follows])
  const remember = (key, id, on) => {
    local[key] = local[key].filter((n) => n !== id)
    if (on) local[key].push(id)
    localStorage.setItem(localKey, JSON.stringify(local))
  }
  const decorate = (p) => {
    const stats = data.editions?.find((r) => r.id === p.id) || data.post || {}
    return {
      ...p,
      ...stats,
      comments: stats.comments || 0,
      likes: (stats.likes || 0) + Number(!stats.liked && local.liked.includes(p.id)),
      liked: !!stats.liked || local.liked.includes(p.id),
      saved: !!stats.saved || local.saved.includes(p.id),
    }
  }
  async function follow(author) {
    const on = !following.has(author)
    if (linked) await api('follow', { author, following: on })
    if (!linked || local.follows.includes(author)) remember('follows', author, !linked && on)
    if (on) following.add(author)
    else following.delete(author)
    if (!linked && on) toast('关注已保存在本机')
  }
  async function react(p, key) {
    const next = !p[key]
    if (isPick(p.id) && !linked) {
      remember(key, p.id, next)
      p[key] = next
      if (key === 'liked') p.likes += next ? 1 : -1
      if (next) toast(key === 'liked' ? '喜欢已记在本机' : '已加入本机收藏')
    } else {
      if (!viewer) return run('communityLogin')
      const path = key === 'liked' ? 'like' : 'save'
      const r = await api(p.id + '/' + path, { [key]: next })
      if (local[key].includes(p.id)) remember(key, p.id, false)
      Object.assign(p, r.post)
    }
  }
  return { viewer, linked, following, follow, react, decorate, local }
}
function avatar(name) {
  const path = Object.hasOwn(portrait, name) && portrait[name]
  if (path) return `<img class="note-avatar" alt="" src="journal/notes/${path}.webp">`
  const hue = Array.from(name).reduce((n, c) => n + c.codePointAt(0), 0) % 360
  return `<span aria-hidden="true" class="note-avatar" style="--h:${hue}">${esc(Array.from(name)[0]?.toUpperCase())}</span>`
}
const byline = (name, badge = false) =>
  btn(
    'noteProfile',
    avatar(name) +
      `<span>${esc(name)}</span>` +
      (badge === true ? '<small class="editor-mark">精选</small>' : ''),
    '',
    'byline',
    name,
  )
const followBtn = (social, author) => {
  const on = social.following.has(author)
  return author === social.viewer
    ? ''
    : btn(
        'noteFollow',
        on ? '已关注' : '关注',
        on ? '' : 'plus',
        'note-follow ' + (on ? 'active' : ''),
        author,
        `aria-pressed="${on}"`,
      )
}
function bindFollow(net) {
  actions.noteFollow = async (name, el) => {
    await net.follow(name)
    if (el.isConnected) el.outerHTML = followBtn(net, name)
  }
}
const loveBtn = (p) =>
  btn(
    'heartNote',
    icon('heart', 18) + (p.likes || '赞'),
    '',
    'love-note' + (p.liked ? ' on' : ''),
    p.id,
    `aria-label="${p.liked ? '取消点赞' : '点赞'} ${p.likes}" aria-pressed="${!!p.liked}"`,
  )
function storyCard(p, index) {
  const cover = p.pics ? asset(p.pics[0], true) : p.images ? picture(p.id, 0, true) : ''
  const count = p.pics?.length || p.images
  const ratio = p.ratio || (p.pics ? 0.75 : [0.8, 1, 0.88, 1.12][parseInt(p.id[0], 16) % 4])
  return `<article class="note-card">
    ${btn(
      'readStory',
      `<div class="note-cover" style="aspect-ratio:${ratio}">
      ${cover ? `<img src="${esc(cover)}" ${index > 7 ? 'loading="lazy"' : ''} decoding="async" alt="">` : `<div class="note-quote"><span>${esc(p.text.slice(0, 44))}</span></div>`}
      ${count > 1 ? `<span class="multi">${icon('image', 14)}${count}</span>` : ''}
      <small>${icon('map-pin', 14)}<span>${esc(p.place)}</span></small></div>
      <b>${esc(p.title)}</b>`,
      '',
      'open-note',
      p.id,
    )}
    <div class="note-bottom">${byline(p.author, !!p.pics)}${loveBtn(p)}</div>
  </article>`
}
// Preserve DOM reading order. The image ratios reserve space before decoding.
function waterfall(grid) {
  let frame
  function layout() {
    const width = grid.clientWidth
    const cols = width >= 1120 ? 5 : width >= 850 ? 4 : width >= 595 ? 3 : 2
    const gap = width < 595 ? 10 : 20
    grid.style.setProperty('--tile', (width - gap * (cols - 1)) / cols + 'px')
    const heights = Array(cols).fill(0)
    const cards = Array.from(grid.children)
    const sizes = cards.map((el) => el.offsetHeight)
    cards.forEach((card, i) => {
      const col = heights.indexOf(Math.min(...heights))
      card.style.translate = `${col * ((width + gap) / cols)}px ${heights[col]}px`
      heights[col] += sizes[i] + (cols === 2 ? 12 : 21)
    })
    grid.style.height = Math.max(...heights) + 'px'
  }
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(layout)
  })
  observer.observe(grid)
  for (const card of grid.children) observer.observe(card)
  layout()
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
  }
}
function feed(tab = '', author = '', initial = '') {
  let q = initial,
    category = '',
    version = 0,
    limit = 18,
    dispose,
    draftSearch = q
  const draw = async () => {
    const token = ++version
    const live = () => current() === draw && token === version
    const profile = !!author
    show(
      profile ? '旅行者主页' : '旅行社区',
      `<div class="community-head">
      ${
        profile
          ? ''
          : `<nav aria-label="社区栏目">${Object.entries(tabs)
              .map(([id, t]) =>
                btn(
                  'feedTab',
                  t,
                  '',
                  tab === id ? 'active' : '',
                  id,
                  `aria-pressed="${tab === id}"`,
                ),
              )
              .join('')}</nav>`
      }
      <form data-do="searchFeed"><input type="search" aria-label="搜索笔记" name="q" maxlength="64" placeholder="搜索目的地、作者或 #话题" value="${esc(draftSearch)}"><button type="submit" aria-label="搜索">${icon('search', 20)}</button></form>
      ${btn('publish', '<span>发笔记</span>', 'plus', 'post-btn', '', 'aria-label="发笔记"')}
      </div>
      <div id="authorIntro"></div>
      <div class="note-genres">${['', ...categories].map((k) => btn('genre', k || (profile ? '全部笔记' : '全部'), '', category === k ? 'active' : '', k, `aria-pressed="${category === k}"`)).join('')}${tool('reloadFeed', '刷新', 'refresh-cw')}</div>
      <div id="feed" aria-busy="true"><div class="note-skeleton"></div></div>`,
      'wide community',
    )
    const header = $('.community header')
    header.insertBefore($('.community-head'), header.lastElementChild)
    cleanup(() => {
      dispose?.()
      dispose = null
    })
    const search = $('form[data-do=searchFeed] input')
    search.oninput = () => {
      draftSearch = search.value
      if (!draftSearch && q) {
        q = ''
        limit = 18
        draw()
      }
    }
    const refresh = () => {
      limit = 18
      return draw()
    }
    actions.feedTab = (k) => {
      tab = k
      q = draftSearch = category = ''
      return refresh()
    }
    actions.genre = (k) => {
      category = k
      return refresh()
    }
    actions.searchFeed = (id, el, v) => {
      q = draftSearch = v.q.trim()
      return refresh()
    }
    actions.clearFeed = () => {
      q = draftSearch = category = ''
      return refresh()
    }
    actions.reloadFeed = refresh
    const picksTask = editions()
    const result = $('#feed')
    const posts = []
    const seen = new Set()
    let offset = 0,
      more = true,
      net,
      problem
    async function load() {
      // Filtering author/following in the browser also works with v2 servers.
      do {
        const searchTab =
          tab === 'following' && (!net?.linked || net.local.follows.length) ? '' : tab
        const params = new URLSearchParams({ tab: searchTab, category, q, author, start: offset })
        const batch = await api('feed?' + params)
        if (!live()) return
        if (!net) {
          supportsEditions = !!batch.social
          net = social(batch)
          if (tab === 'following' && net.linked && !net.local.follows.length) continue
        }
        if (batch.viewer !== net.viewer) return draw()
        for (const p of batch.posts) {
          if (
            (author && p.author !== author) ||
            (tab === 'following' && !net.following.has(p.author)) ||
            seen.has(p.id)
          )
            continue
          seen.add(p.id)
          posts.push(p)
        }
        offset += batch.posts.length
        more = batch.more && !!batch.posts.length
      } while (more && posts.length < limit && offset < limit + 90)
    }
    try {
      await load()
    } catch (e) {
      problem = e
      more = false
    }
    const picks = await picksTask
    if (!live()) return
    net ||= social({})
    bindFollow(net)
    const saved = recall(net.viewer)
    const suggested =
      tab === 'mine'
        ? []
        : picks
            .map(net.decorate)
            .filter(
              (p) =>
                (!author || author === p.author) &&
                (!category || category === p.category) &&
                (tab !== 'saved' || p.saved) &&
                (tab !== 'following' || net.following.has(p.author)) &&
                [p.place, p.text, p.title, p.author, p.category]
                  .join(' ')
                  .toLowerCase()
                  .includes(q.toLowerCase()),
            )
    const profileName = author || (tab === 'mine' ? net.viewer : '')
    if (profileName)
      $('#authorIntro').innerHTML =
        `<div class="note-profile">${avatar(profileName)}<div><strong>${esc(profileName)}</strong><small>${Object.hasOwn(portrait, profileName) ? '素旅记 · 编辑精选' : '公开旅行笔记'}</small></div>${profileName === net.viewer ? btn('account', '账号', 'user') : followBtn(net, profileName)}</div>`
    if (tab === 'following' && net.following.size)
      $('#authorIntro').innerHTML = `<div class="note-people">${Array.from(net.following)
        .map((name) => byline(name))
        .join('')}</div>`
    const login = problem?.status === 401
    const filtered = q || category
    if (category) {
      const ribbon = $('.note-genres'),
        chip = ribbon.querySelector('.active')
      ribbon.scrollLeft = chip.offsetLeft - ribbon.clientWidth / 2 + chip.clientWidth / 2
    }
    function renderFeed() {
      const all = [...posts.slice(0, 18), ...suggested, ...posts.slice(18)]
      const noMatch = filtered
        ? '没有找到相关笔记'
        : tab === 'saved'
          ? '还没有收藏'
          : tab === 'following'
            ? '关注喜欢的旅行者'
            : tab === 'mine'
              ? '还没有发布笔记'
              : '暂时没有公开笔记'
      const tip = filtered
        ? '换一个目的地，或清除筛选试试。'
        : tab === 'following'
          ? '点开笔记，关注作者后就能在这里看他们的更新。'
          : tab === 'saved'
            ? '在笔记里点收藏，随时回来查看。'
            : '写下第一篇旅行笔记吧。'
      const action = filtered
        ? btn('clearFeed', '清除筛选', '', 'primary')
        : tab === 'mine'
          ? btn('publish', '发笔记', 'plus', 'primary')
          : author
            ? ''
            : btn('feedTab', '去发现', '', 'primary')
      const msg = login
        ? row(
            'communityLogin',
            '登录或注册',
            'user',
            tab === 'saved' ? '游客收藏仅在本机可见，登录后切换到账号收藏' : '登录后查看你的发布',
          )
        : problem
          ? `<div class="notice">网络暂时不可用，显示本机内容。${btn('reloadFeed', '重试', 'refresh-cw', 'link')}</div>`
          : ''
      result.innerHTML =
        (saved && !profile && !category && !q && (!tab || tab === 'mine')
          ? row('publish', '继续编辑草稿', 'pencil', saved.title || '未发布笔记')
          : '') +
        (q
          ? `<div class="search-tag">搜索「${esc(q)}」${btn('clearFeed', '清除', 'x', 'link')}</div>`
          : '') +
        msg +
        (all.length
          ? `<section class="note-grid">${all.map(storyCard).join('')}</section>`
          : !login && !more
            ? empty('book-open', noMatch, tip, action)
            : '') +
        (more
          ? btn('feedMore', '加载更多', 'plus', 'more-notes')
          : all.length
            ? '<p class="note-end">已经翻到底了</p>'
            : '') +
        (!net.viewer && !login && !profile
          ? row('communityLogin', '登录或注册', 'user', '发布旅行笔记，参与讨论')
          : '')
      result.setAttribute('aria-busy', 'false')
      dispose?.()
      const grid = $('.note-grid')
      const stop = grid ? waterfall(grid) : null
      const next = $('.more-notes')
      let observer
      if (next && grid && 'IntersectionObserver' in window) {
        observer = new IntersectionObserver(
          (entries) => {
            if (!entries[0].isIntersecting || !live() || !next.isConnected) return
            observer.disconnect()
            next.click()
          },
          { root: $('.community .scroll'), rootMargin: '0px 0px 220px 0px' },
        )
        observer.observe(next)
      }
      dispose = () => {
        stop?.()
        observer?.disconnect()
      }
      actions.heartNote = async (id, el) => {
        const p = all.find((t) => t.id === id)
        await net.react(p, 'liked')
        if (el.isConnected) el.outerHTML = loveBtn(p)
      }
    }
    actions.feedMore = async () => {
      limit = Math.max(offset, limit) + 18
      await load()
      if (live()) renderFeed()
    }
    renderFeed()
  }
  return view(draw)
}

function carousel(pics, index, full = false) {
  if (!pics.length) return ''
  return `<div class="note-gallery">
      <div class="strip" tabindex="0" aria-label="笔记配图">${pics.map((pic, i) => btn(full ? 'back' : 'enlargeNote', `<img src="${esc(pic)}" draggable="false" alt="查看第 ${i + 1} 张照片">`, '', '', i)).join('')}</div>
      ${pics.length > 1 ? `<div class="gallery-count"></div>${tool('photoStep', '上一张', 'chevron-left', '-1') + tool('photoStep', '下一张', 'chevron-right', '1')}<div class="note-dots">${pics.map((_, i) => `<i class="${i === index ? 'active' : ''}"></i>`).join('')}</div>` : ''}
    </div>`
}
function bindGallery(pics, start, onChange) {
  const strip = $('.note-gallery .strip')
  if (!strip) return
  let index = start
  function update() {
    if (!strip.isConnected || pics.length < 2 || !strip.clientWidth) return
    index = Math.max(0, Math.min(pics.length - 1, Math.round(strip.scrollLeft / strip.clientWidth)))
    onChange(index)
    $('.gallery-count').textContent = index + 1 + ' / ' + pics.length
    document
      .querySelectorAll('.note-dots i')
      .forEach((dot, i) => dot.classList.toggle('active', i === index))
    for (const btn of document.querySelectorAll('[data-do=photoStep]'))
      btn.hidden = !pics[index + Number(btn.dataset.id)]
  }
  strip.scrollLeft = strip.clientWidth * start
  strip.onscroll = update
  update()
  actions.photoStep = (d) =>
    strip.scrollTo({
      left: strip.clientWidth * (index + Number(d)),
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
    })
  actions.enlargeNote = (i) =>
    view(() => {
      show('查看照片', carousel(pics, +i, true), 'note-lightbox')
      bindGallery(pics, +i, onChange)
    })
}
const tagText = (text) =>
  text
    .split(/(#[\p{L}\p{N}_]+)/gu)
    .map((part) =>
      /^#[\p{L}\p{N}_]/u.test(part) ? btn('noteTag', esc(part), '', 'note-tag', part) : esc(part),
    )
    .join('')
const heading = (p, pics, owner, step) => `${carousel(pics, step)}<div class="note-words">
  <div class="note-author">${owner}</div>
  <h3>${esc(p.title)}</h3>
  <p>${tagText(p.text)}</p>
  <div class="note-place">${icon('map-pin', 16)}${esc(p.place)} <span>${esc(p.category)}</span></div>
  </div>`
function readStory(id, replace = false) {
  let note = '',
    slide = 0
  const editorial = isPick(id)
  async function draw() {
    show('笔记详情', '<div class="note-skeleton"></div>', 'note-detail')
    const placeholder = $('.note-detail .note-skeleton')
    const live = () => current() === draw && placeholder.isConnected
    let data, p
    try {
      if (editorial) {
        const picked = (await editions()).find((item) => item.id === id)
        if (!picked) throw Error('未找到这篇笔记')
        if (supportsEditions === undefined)
          supportsEditions = !!(await api('feed').catch(() => ({}))).social
        if (supportsEditions) {
          try {
            data = await api(id)
          } catch (e) {
            if (e.status) throw e
            data = { viewer: '', comments: [] }
          }
        } else data = { viewer: await viewerName().catch(() => ''), comments: [] }
        p = social(data).decorate(picked)
      } else {
        data = await api(id)
        p = data.post
      }
    } catch (e) {
      if (live())
        show('笔记详情', empty('book-open', '暂时无法打开笔记', e.message, btn('back', '返回')))
      return
    }
    if (!live()) return
    const net = social(data)
    let comments = data.comments
    const pics = pictureList(p)
    const localOnly = editorial && !data.social
    const author = `<div>${byline(p.author)}<small>${editorial ? '素旅记编辑精选 · AI 配图' : esc(p.date)}</small></div>${followBtn(net, p.author)}`
    function thread() {
      if (localOnly)
        return `<p class="note-local">这篇精选暂未开放评论。点赞、收藏和关注保存在本机。</p>${row('publish', '我也来写一篇', 'pencil', '分享你的旅行见闻')}`
      return `<h4>评论 ${p.comments}</h4>${net.viewer ? form('comment', field('text', '公开留言', note, 'area', 'required maxlength="360" placeholder="说说你的想法…"'), '发送') : row('communityLogin', '登录后参与讨论', 'chat')}
      ${comments.map((c) => `<div class="comment"><div>${byline(c.author)}<small>${esc(c.date)}</small>${c.owned || p.owned ? tool('dropComment', '删除留言', 'trash-2', c.id) : ''}</div><p>${esc(c.text)}</p>${!c.owned ? btn('replyNote', '回复', '', 'link', c.author) : ''}</div>`).join('') || '<p class="no-comments">还没有评论，来聊聊这趟旅行吧。</p>'}`
    }
    const reactions = () =>
      btn(
        'like',
        p.likes || '赞',
        'heart',
        p.liked ? 'on' : '',
        '',
        `aria-label="${p.liked ? '取消点赞' : '点赞'}" aria-pressed="${!!p.liked}"`,
      ) +
      btn(
        'saveNotePost',
        p.saved ? '已收藏' : '收藏',
        'bookmark',
        p.saved ? 'on' : '',
        '',
        `aria-pressed="${!!p.saved}"`,
      ) +
      (localOnly
        ? ''
        : btn('focusReply', p.comments || '评论', 'chat', '', '', 'aria-label="评论"')) +
      btn('planPlace', '加入行程', 'plus', 'add-trip', p.place)
    show(
      '笔记详情',
      `<div class="note-layout ${pics.length ? '' : 'text-only'}">
      ${heading(p, pics, author, slide)}
      <div class="note-comments"><section id="thread">${thread()}</section>
      ${editorial ? '' : p.owned ? btn('withdraw', '撤回笔记', 'trash-2', 'link danger') : btn('report', '举报并隐藏', 'flag', 'link')}</div></div>`,
      'note-detail',
    )
    const header = $('.note-detail header')
    header
      .querySelector('[data-do=close]')
      .insertAdjacentHTML('beforebegin', tool('shareNote', '分享笔记', 'share'))
    $('.note-detail .scroll').insertAdjacentHTML(
      'afterend',
      `<div id="reactions">${reactions()}</div>`,
    )
    bindGallery(pics, slide, (i) => (slide = i))
    bindFollow(net)
    const react = async (key) => {
      const container = $('#reactions')
      if (container.inert) return
      container.inert = true
      try {
        await net.react(p, key)
        if (container.isConnected) container.innerHTML = reactions()
      } finally {
        container.inert = false
      }
    }
    actions.like = () => react('liked')
    actions.saveNotePost = () => react('saved')
    const bindText = () => {
      const input = $('#thread textarea')
      if (input) input.oninput = () => (note = input.value)
    }
    bindText()
    actions.focusReply = () => {
      if (!net.viewer) return run('communityLogin')
      const input = $('#thread textarea')
      input.focus({ preventScroll: true })
      input.scrollIntoView({ block: 'center' })
    }
    actions.replyNote = (name) => {
      const input = $('#thread textarea')
      note = ('@' + name + ' ' + note.replace(/^@[\w]+ /, '')).slice(0, 360)
      if (input) input.value = note
      actions.focusReply()
    }
    actions.comment = async (i, el, v) => {
      if (!v.text.trim()) return toast('写点内容再发送')
      await api(id + '/comment', v)
      note = ''
      if (!el.isConnected) return
      el.reset()
      const fresh = await api(id)
      if (!el.isConnected) return
      comments = fresh.comments
      p.comments = fresh.post.comments
      $('#thread').innerHTML = thread()
      $('#reactions').innerHTML = reactions()
      bindText()
      toast('评论已发表')
    }
    actions.dropComment = (cid) =>
      confirmAction('删除这条留言？', '删除后无法恢复。', '删除', async () => {
        const page = current()
        await api(id + '/remove-comment', { id: cid })
        if (current() === page) await back()
      })
    actions.shareNote = async () => {
      const url = new URL(location.pathname, location.origin)
      url.hash = 'note/' + id
      if (navigator.share) {
        try {
          return await navigator.share({ title: p.title, url: url.href })
        } catch (e) {
          if (e.name === 'AbortError') return
        }
      }
      try {
        await navigator.clipboard.writeText(url.href)
        toast('已复制笔记链接')
      } catch {
        view(() => show('分享笔记', field('url', '复制公开笔记链接', url.href, 'text', 'readonly')))
      }
    }
    function remove(flag) {
      if (!net.viewer) return run('communityLogin')
      confirmAction(
        flag ? '举报并隐藏？' : '撤回这篇笔记？',
        flag
          ? '举报后这篇笔记会从你的列表中隐藏。'
          : '公开笔记、配图和互动将被删除。本机回忆会保留。',
        flag ? '举报并隐藏' : '确认撤回',
        async () => {
          const page = current()
          await api(id + (flag ? '/flag' : '/withdraw'), {})
          if (current() !== page) return
          close()
          await feed()
          toast(flag ? '已举报并隐藏' : '笔记已撤回')
        },
      )
    }
    actions.report = () => remove(true)
    actions.withdraw = () => remove(false)
  }
  return view(draw, replace)
}

async function jpeg(s) {
  const img = await image(source(s)),
    c = document.createElement('canvas')
  const k = Math.min(1, 1280 / Math.max(img.width, img.height))
  c.width = Math.max(1, Math.round(img.width * k))
  c.height = Math.max(1, Math.round(img.height * k))
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fffaf0'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.84)
}
async function viewerName() {
  try {
    return (await sync('session')).user.name
  } catch (e) {
    if (e.status === 401) return ''
    throw e
  }
}
async function write(memoryId) {
  const intent = current()
  let owner = ''
  try {
    owner = await viewerName()
  } catch {
    if (current() === intent) toast('网络暂不可用，可以先写本机草稿')
  }
  const src = memoryId && safeMemory(memoryId)
  if (memoryId && !src) return toast('这条回忆无法分享')
  const existing = recall(owner)
  const key = draftKey(owner)
  const blank = () => ({ title: '', place: '', category: categories[0], text: '', ids: [] })
  const fromSource = src
    ? {
        ...blank(),
        sourceId: src.id,
        title: src.title === src.place ? '' : src.title || '',
        place: String(src.city || src.province || '').slice(0, 40),
        text: src.text || src.message || src.note || '',
        ids: source(src) ? [src.id] : [],
      }
    : null
  let draft = fromSource || existing || blank()
  const uploads = new Map()
  const attached = (id) => uploads.get(id) || safeMemory(id)
  if (existing?.ids.some(isUpload)) {
    const media = await MediaDB.getMany(existing.ids.filter(isUpload))
    for (const id of existing.ids.filter(isUpload)) if (media[id]?.frame) uploads.set(id, media[id])
  }
  if (current() !== intent) return
  function persist() {
    try {
      if (!draft.title && !draft.place && !draft.text && !draft.ids.length)
        localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(draft))
    } catch {
      toast('无法暂存草稿，请检查设备存储空间')
    }
  }
  function discard() {
    localStorage.removeItem(key)
    for (const id of uploads.keys()) MediaDB.del(id)
    uploads.clear()
  }
  function editor() {
    if (draft.sourceId && !safeMemory(draft.sourceId)) {
      discard()
      draft = blank()
    }
    draft.ids = draft.ids.filter((id) => attached(id) && source(attached(id)))
    show(
      '发布笔记',
      form(
        'previewStory',
        `<div class="inline"><small>${icon('lock', 14)} 草稿仅存在这台设备</small>${btn('discard', '清空草稿', '', 'link')}</div>
        <input id="noteFiles" type="file" multiple hidden accept="image/*">
        <section id="storyPhotos"></section>` +
          field(
            'title',
            '标题',
            draft.title,
            'text',
            'required maxlength="54" placeholder="给这趟旅程起个名字"',
          ) +
          field(
            'text',
            '正文',
            draft.text,
            'area',
            'required maxlength="2400" placeholder="写下沿途的故事，输入 # 添加话题…"',
          ) +
          `<div class="editor-tags">${['周末去哪儿', '旅行手记', '城市漫步', '贵州旅行'].map((t) => btn('insertTag', '#' + t, '', '', t)).join('')}</div>
      <div class="fields">${field('place', '公开地点', draft.place, 'text', 'required maxlength="40" placeholder="写城市或景点即可"') + select('category', '主题', categories, draft.category)}</div>
      <p class="map-note">配图可选。私密回忆已隐藏，Live 仅分享静态封面。发布前请核对照片和个人信息。</p>`,
        '预览笔记',
      ),
      'story-editor',
    )
    const f = $('form[data-do=previewStory]')
    f.oninput = () => {
      Object.assign(draft, Object.fromEntries(new FormData(f)))
      persist()
    }
    actions.insertTag = (t) => {
      const input = f.elements.text
      if (input.value.length + t.length + 2 > 2400) return toast('已到正文字数上限')
      input.value += (input.value ? ' ' : '') + '#' + t
      f.oninput()
      input.focus()
    }
    let adding = false
    function renderPhotos() {
      const available = photos().filter((s) => !s.privateOnly)
      $('#storyPhotos').innerHTML =
        `<div class="inline"><b>笔记配图</b><small>${draft.ids.length} / 4　点图片设为封面</small></div>
      <div class="note-order">${draft.ids.map((id, i) => `<div>${btn('coverNote', `<img alt="设为封面" src="${esc(source(attached(id)))}"><small>${i ? i + 1 : '封面'}</small>`, '', '', id) + tool('removePic', '移除照片', 'x', id)}</div>`).join('')}
      ${draft.ids.length < 4 ? btn('chooseNotePics', adding ? '处理中…' : '选照片', 'plus', '', '', adding ? 'disabled' : '') : ''}</div>
      ${
        available.length
          ? `<small>从旅行相册选择</small><div class="selection">${available
              .map((s) => {
                const i = draft.ids.indexOf(s.id)
                return `<div class="select-item ${i >= 0 ? 'active' : ''}">${btn('addPic', `<img loading="lazy" alt="${esc(s.title || '旅行照片')}" src="${esc(source(s))}"><b>${i >= 0 ? i + 1 : '+'}</b>`, '', '', s.id, `aria-pressed="${i >= 0}"`)}</div>`
              })
              .join('')}</div>`
          : ''
      }`
    }
    function update() {
      persist()
      const top = $('#storyPhotos .selection')?.scrollTop
      renderPhotos()
      if (top) $('#storyPhotos .selection').scrollTop = top
    }
    actions.chooseNotePics = () => $('#noteFiles').click()
    $('#noteFiles').onchange = async (e) => {
      const files = [...e.target.files]
      e.target.value = ''
      if (!files.length || adding) return
      adding = true
      renderPhotos()
      const submit = f.querySelector('[type=submit]')
      submit.disabled = true
      try {
        for (const file of files) {
          if (draft.ids.length >= 4) {
            toast('每篇最多选择四张配图')
            break
          }
          const url = URL.createObjectURL(file)
          try {
            const item = { id: 'note-image-' + uid(), frame: await jpeg({ frame: url }) }
            if (!f.isConnected) return
            await MediaDB.put(item)
            if (!f.isConnected || draft.ids.length >= 4) {
              await MediaDB.del(item.id)
              return
            }
            uploads.set(item.id, item)
            draft.ids.push(item.id)
            persist()
          } finally {
            URL.revokeObjectURL(url)
          }
        }
      } catch (e) {
        if (f.isConnected) toast(e.message || '照片读取失败')
      } finally {
        adding = false
        submit.disabled = false
        if (f.isConnected) renderPhotos()
      }
    }
    actions.coverNote = (id) => {
      draft.ids = [id, ...draft.ids.filter((n) => n !== id)]
      update()
    }
    actions.removePic = (id) => {
      draft.ids = draft.ids.filter((n) => n !== id)
      if (uploads.delete(id)) MediaDB.del(id)
      update()
    }
    actions.addPic = (id) => {
      if (!safeMemory(id)) return
      if (draft.ids.includes(id)) return actions.removePic(id)
      if (draft.ids.length >= 4) return toast('一篇最多选择四张配图')
      draft.ids.push(id)
      update()
    }
    actions.discard = () =>
      confirmAction('清空草稿？', '只会删除这篇本机草稿，原始回忆会保留。', '清空', () => {
        discard()
        draft = blank()
        back()
      })
    actions.previewStory = (id, el, v) => {
      if (adding) return toast('请等待照片处理完成')
      Object.assign(draft, v)
      if (!v.title.trim() || !v.text.trim() || !v.place.trim())
        return toast('请填写标题、地点和正文')
      persist()
      return view(preview)
    }
    renderPhotos()
    if (fromSource) persist()
  }
  async function preview() {
    show('发布前预览', '<p>正在确认账号…</p>')
    let author = ''
    try {
      author = await viewerName()
    } catch {}
    if (current() !== preview) return
    if (owner && owner !== author) {
      show(
        '确认账号',
        empty(
          'lock',
          '请登录原账号',
          '草稿仍保存在本机。',
          btn('communityLogin', '登录账号', 'user', 'primary'),
        ),
      )
      return
    }
    const pics = draft.ids.map(attached)
    const valid = () =>
      pics.every((s) => s && source(s) && attached(s.id) === s) &&
      (!draft.sourceId || safeMemory(draft.sourceId))
    if (!valid()) return back()
    const frames = pics.map(source)
    show(
      '发布前预览',
      heading(draft, frames, esc(author || '尚未登录'), 0) +
        `<div class="notice">${icon('globe', 19)}<span>确认发布后，所有访问社区的人都能看到账号名、地点、正文和所选照片。可在「我的」中撤回。</span></div>
       <div class="buttons">${btn('back', '继续修改', 'pencil') + (author ? btn('publishNote', '确认公开发布', 'users', 'primary') : btn('communityLogin', '登录后发布', 'user', 'primary'))}</div>`,
      'note-preview',
    )
    bindGallery(frames, 0, () => {})
    actions.publishNote = async (i, el) => {
      if (!author) return
      const images = await Promise.all(pics.map((s) => (isUpload(s.id) ? s.frame : jpeg(s))))
      if (!el.isConnected) return
      if (!valid()) return toast('回忆状态有变，请返回编辑')
      const { title, text, place, category } = draft
      const result = await api('publish', { title, text, place, category, images, author })
      discard()
      if (!el.isConnected) return
      close()
      await readStory(result.id)
      toast('已发布到旅行社区')
    }
  }
  if (fromSource && existing && existing.sourceId !== src.id)
    confirmAction(
      '替换原有草稿？',
      '这台设备上还有一篇草稿。继续会用当前回忆替换它。',
      '替换草稿',
      () => {
        discard()
        view(editor, true)
      },
    )
  else {
    if (src && existing?.sourceId === src.id) draft = existing
    view(editor)
  }
}
const isUpload = (id) => id.startsWith('note-image-')
document.addEventListener('journal-change', (e) => {
  if (e.detail?.layoutOnly) return
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('sulvji.draft.')) continue
    const d = stored(k)
    if (
      d &&
      ((d.sourceId && !safeMemory(d.sourceId)) ||
        d.ids.some((id) => !isUpload(id) && !safeMemory(id)))
    ) {
      localStorage.removeItem(k)
      for (const id of d.ids.filter(isUpload)) MediaDB.del(id)
    }
  }
})
Object.assign(actions, {
  community: () => feed(),
  myPosts: () => feed('mine'),
  mySaves: () => feed('saved'),
  publish: write,
  readStory: (id) => readStory(id),
  noteProfile: (author) => feed('', author),
  noteTag: (t) => feed('', '', t),
})
