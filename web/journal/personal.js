import {
  db,
  save,
  merge,
  backup,
  sync,
  photos,
  memories,
  place,
  provinces,
  source,
  today,
} from './state.js'
import {
  $,
  btn,
  tool,
  view,
  show,
  back,
  current,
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
  download,
  confirmAction,
} from './ui.js'
import { grid } from './library.js'

const st = () => db.settings
document.addEventListener('sheet-close', () => {
  fromCamera = false
})
function profile() {
  show(
    '个人空间',
    `<div class="travel-art profile-art"><h3>${esc(st().name || '旅行者')}</h3><p>${esc(st().bio || st().motto || '给走过的地方留一页。')}</p></div>
    <div class="counts">${[
      [memories().length, '回忆'],
      [
        new Set(
          memories()
            .map((s) => s.city)
            .filter(Boolean),
        ).size,
        '城市',
      ],
      [db.stickers.filter((s) => s.favorite).length, '收藏'],
    ]
      .map(([n, t]) => `<div><b>${n}</b><small>${t}</small></div>`)
      .join('')}</div>
    ${row('editMe', '编辑名片', 'pencil') + row('preferences', '旅行偏好', 'sliders-horizontal') + row('assist', '随身工具与紧急联系', 'globe') + row('showcase', '收藏展示柜', 'heart') + row('album', '我的相册', 'image') + row('myPosts', '我的游记', 'pencil') + row('mySaves', '收藏的游记', 'bookmark') + row('footprints', '旅行足迹', 'map') + row('trips', '我的行程', 'ticket') + row('gz', '我的贵州', 'map-pin') + row('export', '成册与打印', 'printer') + row('settings', '设置与备份', 'settings')}`,
  )
}
function settings() {
  show(
    '设置',
    row('account', '账号与同步', 'user', '手动上传或恢复非私密回忆') +
      row('editMe', '我的名片', 'pencil', st().name) +
      row('privacy', '隐私设置', 'lock', '新照片的默认可见范围') +
      row(
        'location',
        '记录地点',
        'map-pin',
        [st().lastProvince, st().lastCity, st().lastPlace].filter(Boolean).join(' · ') ||
          '尚未设置',
      ) +
      row('backup', '导出本地备份', 'download', '含私密回忆和回收站，文件未加密') +
      row('restore', '合并备份', 'folder-open', '保留本机同名标识的内容') +
      row('storage', '存储用量', 'image', '查看本机照片和视频占用') +
      row('trash', '回收站', 'trash-2', db.trash.length + ' 条记录') +
      row('tutorial', '重看引导', 'book-open') +
      row('reset', '清空本机内容', 'refresh-cw', '需要再次确认') +
      '<p>照片和日记保存在此浏览器中。清除浏览器数据或切换访问地址后可能无法访问，请定期备份。</p>',
  )
}
function showcase() {
  const fav = photos().filter((s) => s.favorite)
  show(
    '收藏展示柜',
    `<div class="lead"><p>${esc(st().motto || '把舍不得忘记的瞬间放在这里。')}</p></div>` +
      (fav.length
        ? `<div id="case">${fav
            .slice(0, 12)
            .map((s, i) =>
              btn(
                'memory',
                `<img src="${esc(source(s))}" alt="${esc(s.title)}">`,
                '',
                '',
                s.id,
                `style="left:${Number(s.caseX ?? 14 + (i % 4) * 24)}%;top:${Number(s.caseY ?? 18 + Math.floor(i / 4) * 32)}%;rotate:${i % 2 ? 4 : -4}deg"`,
              ),
            )
            .join('')}</div><p>拖动调整位置，轻触查看。这里展示最近收藏的 12 张照片。</p>`
        : empty(
            'heart',
            '还没有收藏',
            '在照片详情中点收藏，回忆就会出现在这里。',
            btn('album', '查看相册', 'image', 'primary'),
          )) +
      row('editMe', '编辑柜主格言', 'pencil') +
      (fav.length > 12 ? grid(fav.slice(12)) : ''),
  )
  document.querySelectorAll('#case button').forEach((el) => {
    let start,
      moved = false
    const s = fav.find((s) => s.id === el.dataset.id)
    el.onpointerdown = (e) => {
      start = [e.clientX, e.clientY]
      moved = false
      el.setPointerCapture(e.pointerId)
    }
    el.onpointermove = (e) => {
      if (!start || Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 7) return
      moved = true
      const r = $('#case').getBoundingClientRect()
      s.caseX = Math.max(12, Math.min(88, ((e.clientX - r.left) / r.width) * 100))
      s.caseY = Math.max(16, Math.min(84, ((e.clientY - r.top) / r.height) * 100))
      el.style.left = s.caseX + '%'
      el.style.top = s.caseY + '%'
    }
    el.onpointerup = el.onpointercancel = () => {
      start = null
      if (moved) save()
    }
    el.onclick = (e) => {
      if (moved) {
        e.stopPropagation()
        moved = false
      }
    }
  })
}
import { here } from './places.js'
const locations = (province, city, point) =>
  form(
    'locSave',
    select('lastProvince', '省份', ['', ...provinces], province) +
      field('lastCity', '城市', city) +
      field('lastPlace', '地点', point || ''),
  )
let fromCamera = false
async function locate() {
  const intent = current()
  let province, city
  try {
    ;({ province, city } = await here())
  } catch {
    if (current() === intent) {
      if (!panel.open) run('location')
      toast('定位不可用，请手动选择')
    }
    return
  }
  if (current() !== intent) return
  view(() =>
    show(
      '确认地点',
      '<p>根据坐标估算，请确认或修正。</p>' + locations(province, city, ''),
      'compact',
    ),
  )
}
let user,
  revision,
  autoUser,
  timer,
  sending = false
function stopSync() {
  autoUser = null
  clearTimeout(timer)
}
function queueSync() {
  if (!autoUser) return
  clearTimeout(timer)
  timer = setTimeout(async () => {
    if (!autoUser) return
    if (sending) {
      queueSync()
      return
    }
    try {
      await upload(false, true)
    } catch (e) {
      stopSync()
      toast('自动同步已暂停，' + e.message)
    }
  }, 2500)
}
document.addEventListener('journal-change', queueSync)
async function account(first = false) {
  show('账号与同步', '<p>正在读取账号…</p>', 'compact')
  const intent = current()
  try {
    const r = await sync('session')
    if (intent !== current()) return
    if (autoUser && autoUser !== r.user.id) stopSync()
    user = r.user
    const cloud = await sync('snapshot')
    if (intent !== current()) return
    if (autoUser && revision !== cloud.revision) {
      stopSync()
      toast('云端有更新，自动同步已暂停。')
    }
    revision = cloud.revision
    if (
      first &&
      cloud.snapshot &&
      (memories().length || db.guides.length || db.itineraries.length)
    ) {
      show(
        '选择同步方向',
        '<p>本机和云端都有记录。私密贴纸始终留在本机。</p>' +
          row('cloudFirst', '用云端更新本机', 'download', '补充本机缺少的贴纸，替换行程和讲解') +
          row('push', '用本机覆盖云端', 'send-to-back', '上传非私密回忆、行程和讲解') +
          row('close', '先不动', 'x'),
        'compact',
      )
      return
    }
    show(
      '账号与同步',
      `<div class="lead"><h3>${esc(user.name)}</h3><p>${cloud.snapshot ? `云端版本 ${revision} · ${cloud.snapshot.stickers.length} 张贴纸` : '云端暂无备份'}</p></div>
      <p>同步非私密照片、文字贴纸、行程和讲解。涂鸦、设置、回收站和私密贴纸只保存在本机。</p>
      ${row('automatic', autoUser ? '关闭自动同步' : '开启自动同步', 'refresh-cw', '本次打开期间有效') + row('push', '上传到云端', 'send-to-back') + (cloud.snapshot ? row('pull', '合并到本机', 'download') + row('clearCloud', '删除云端快照', 'trash-2') : '') + row('logout', '退出登录', 'user')}`,
      'compact',
    )
  } catch (e) {
    if (intent !== current()) return
    if (e.status === 401) auth(false)
    else
      show(
        '账号与同步',
        empty('user', '暂时无法连接', e.message, btn('retryAccount', '重试', 'refresh-cw')),
        'compact',
      )
  }
}
const communityAuth = () => auth(false)
function auth(signup) {
  show(
    signup ? '创建账号' : '登录素旅记',
    form(
      signup ? 'register' : 'login',
      field(
        'name',
        '用户名（3–32 位字母、数字或下划线）',
        '',
        'text',
        'required minlength="3" maxlength="32" autocomplete="username"',
      ) +
        field(
          'password',
          '密码（至少 10 位）',
          '',
          'password',
          `required minlength="10" autocomplete="${signup ? 'new-password' : 'current-password'}"`,
        ),
      signup ? '注册' : '登录',
    ) +
      row(signup ? 'showLogin' : 'showRegister', signup ? '使用已有账号' : '创建账号', 'user-plus'),
    'compact',
  )
}
function login(url) {
  return async (id, el, v) => {
    await sync(url, v)
    if (el.isConnected) {
      if (current() === communityAuth) return back()
      await account(true)
    }
  }
}
const allowed =
  'id title note message province city place style cutout placed page x y rot scale favorite takenAt date muted persons frame photo video frames privateOnly text'.split(
    ' ',
  )
async function upload(remove, automatic = false) {
  if (sending) throw Error('同步正在进行中，请稍后再试。')
  if (!automatic) stopSync()
  const owner = user?.id,
    expected = revision,
    intent = current()
  if (!owner) throw Error('请先登录')
  sending = true
  try {
    const session = await sync('session')
    if (session.user?.id !== owner) throw Error('账号已切换，请重新登录')
    if (automatic && autoUser !== owner) return
    if (!automatic && current() !== intent) return
    const stickers = memories()
      .filter((s) => !s.privateOnly)
      .map((s) => Object.fromEntries(allowed.filter((k) => s[k] != null).map((k) => [k, s[k]])))
    const ai = {
      guides: db.guides.filter((g) => !g.stickerId || stickers.some((s) => s.id === g.stickerId)),
      itineraries: db.itineraries,
    }
    const snapshot = remove ? null : { format: 2, stickers, ai }
    if (new Blob([JSON.stringify(snapshot)]).size > 32 * 1024 ** 2)
      throw Error('快照超过 32 MB，请使用本地备份')
    const result = await sync('snapshot', { revision: expected, snapshot })
    revision = result.revision
    if (automatic || intent !== current()) return
    await back()
    toast(remove ? '云端快照已删除' : '已完成上传')
  } catch (e) {
    if (e.status === 409) throw Error('云端已有更新，请重新打开账号与同步，选择同步方向。')
    throw e
  } finally {
    sending = false
  }
}
function trash() {
  show(
    '回收站',
    db.trash.length
      ? '<p>可恢复这些回忆。超过 30 天的记录可以在这里清理。</p>' +
          grid(db.trash, 'revive') +
          row('expire', '清理超过 30 天的记录', 'trash-2')
      : empty('trash-2', '回收站为空', '删除的回忆可以在这里找回。'),
  )
}
Object.assign(actions, {
  profile: () => view(profile),
  settings: () => view(settings),
  showcase: () => view(showcase),
  editMe: () =>
    view(() =>
      show(
        '编辑名片',
        form(
          'saveMe',
          field('name', '昵称', st().name, 'text', 'maxlength="20"') +
            field('bio', '简介', st().bio, 'area', 'maxlength="100"') +
            field('motto', '柜主格言', st().motto, 'text', 'maxlength="68"'),
        ),
      ),
    ),
  saveMe(i, el, v) {
    Object.assign(st(), v)
    save()
    back()
  },
  privacy: () =>
    view(() =>
      show(
        '隐私设置',
        form(
          'privacySave',
          `<label><input type="checkbox" name="private" ${st().privateNew ? 'checked' : ''}>新照片默认仅自己可见</label><p>私密回忆不进入云端快照、分享卡和公开导出。所有照片默认只在本机保存。</p>`,
        ),
        'compact',
      ),
    ),
  privacySave(i, el, v) {
    st().privateNew = !!v.private
    save()
    back()
  },
  location: (point) => {
    fromCamera = !!$('#capture')
    view(() =>
      show(
        '记录地点',
        (point && typeof point === 'object'
          ? locations(point.province, point.city, point.place)
          : locations(st().lastProvince, st().lastCity, st().lastPlace)) +
          row('locate', '使用当前位置', 'map-pin'),
        'compact',
      ),
    )
  },
  locate,
  locSave(i, el, v) {
    Object.assign(st(), v, { onboarded: true })
    save()
    const resume = fromCamera
    close()
    if (resume) run('camera')
    toast('已更新记录地点')
  },
  backup() {
    const blob = new Blob([JSON.stringify(backup())], { type: 'application/json' })
    confirmAction(
      '导出本地备份',
      `文件约 ${(blob.size / 1048576).toFixed(2)} MB，含私密回忆且未加密。请妥善保管。`,
      '导出',
      () => {
        download(blob, '素旅记-' + today() + '.json')
        back()
      },
    )
  },
  restore() {
    const f = document.createElement('input')
    f.type = 'file'
    f.accept = '.json'
    f.onchange = async () => {
      if (!f.files[0]) return
      try {
        const data = JSON.parse(await f.files[0].text())
        confirmAction('合并本地备份', '仅补充缺少的记录，已有回忆保持不变。', '合并', async () => {
          const n = await merge(data)
          back()
          toast('已合并 ' + n + ' 条回忆')
        })
      } catch {
        toast('文件读取失败，请选择 JSON 备份')
      }
    }
    f.click()
  },
  trash: () => view(trash),
  revive(id) {
    confirmAction('恢复回忆', '回忆会回到原先的相册或书页。', '恢复', () => {
      const s = db.trash.find((s) => s.id === id)
      delete s.deletedAt
      db.trash.splice(db.trash.indexOf(s), 1)
      db.stickers.push(s)
      save()
      back()
    })
  },
  expire() {
    confirmAction(
      '永久清理',
      '仅清理在回收站中已满 30 天的回忆。此操作无法撤销。',
      '清理',
      async () => {
        const expired = db.trash.filter((s) => s.deletedAt < Date.now() - 30 * 86400000)
        db.trash = db.trash.filter((s) => !expired.includes(s))
        save()
        await Promise.all(expired.map((s) => MediaDB.del(s.id)))
        back()
      },
    )
  },
  storage: () =>
    view(async function stats() {
      show('存储用量', '<p>正在统计…</p>', 'compact')
      const sizes = await MediaDB.usage()
      if (current() !== stats) return
      const mb = (n) => (n / 1048576).toFixed(2) + ' MB'
      const size = (items) => items.reduce((sum, s) => sum + (sizes[s.id]?.bytes || 0), 0)
      show(
        '存储用量',
        '<h3>本机媒体 · ' +
          mb(size([...db.stickers, ...db.trash, ...db.storybooks])) +
          '</h3><p>相册 ' +
          mb(size(db.stickers)) +
          '<br>AI 绘本 ' +
          mb(size(db.storybooks)) +
          '<br>回收站 ' +
          mb(size(db.trash)) +
          '</p>' +
          row('backup', '导出本机备份', 'download') +
          row('trash', '管理回收站', 'trash-2'),
        'compact',
      )
    }),
  automatic() {
    if (autoUser) {
      stopSync()
      return redraw()
    }
    confirmAction(
      '本次自动同步',
      '每次修改后会延迟上传本机非私密照片、文字、行程与讲解，替换当前云端快照。建议先合并云端数据。',
      '开启',
      async () => {
        autoUser = user.id
        await back()
      },
    )
  },
  cloudFirst: () =>
    confirmAction(
      '用云端更新本机',
      '保留本机所有贴纸，行程和讲解将以云端为准。',
      '更新',
      async () => {
        stopSync()
        const intent = current(),
          data = await sync('snapshot')
        if (intent !== current()) return
        if (data.snapshot) await merge(data.snapshot, true, true)
        if (current() === intent) await back()
      },
    ),
  reset() {
    view(() =>
      show(
        '清空本机内容',
        form(
          'wipe',
          '<p>所有本机回忆、行程和设置都会被移除。请先备份。此操作会停止自动同步，会保留账号登录和云端快照。</p>' +
            field('check', '请填写「清空回忆」以确认', '', 'text', 'required pattern="清空回忆"'),
          '永久清空',
        ),
        'compact',
      ),
    )
  },
  async wipe(i, el, v) {
    if (v.check !== '清空回忆') return
    stopSync()
    await MediaDB.clear()
    for (const key of Object.keys(localStorage))
      if (key.startsWith('sulvji.draft.') || key.startsWith('sulvji.reading.')) localStorage.removeItem(key)
    localStorage.removeItem('guikesong_web_v2')
    location.reload()
  },
  communityLogin: () => view(communityAuth),
  account: () => view(account),
  showRegister: () => auth(true),
  showLogin: () => auth(false),
  retryAccount: account,
  login: login('login'),
  register: login('register'),
  async logout() {
    stopSync()
    await sync('logout', {})
    user = null
    if (panel.open) auth(false)
  },
  push: () =>
    confirmAction('上传快照', '会替换此账号现有的云端快照。', '上传', () => upload(false)),
  pull: () =>
    confirmAction('合并回忆', '同一标识的记录保留本机版本。', '合并', async () => {
      stopSync()
      const intent = current(),
        data = await sync('snapshot')
      if (current() !== intent) return
      if (data.snapshot) await merge(data.snapshot, true)
      if (current() === intent) await back()
      toast('已完成合并')
    }),
  clearCloud: () =>
    confirmAction('删除云端快照', '此操作无法撤销，本机资料会保留。', '删除', () => upload(true)),
})
