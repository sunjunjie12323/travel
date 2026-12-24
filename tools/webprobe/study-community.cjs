// Run only against an isolated sync database. Uses disposable browser profiles.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium, EXE } = require('./browser-runtime.cjs')
assert.equal(process.env.ISOLATED_PORT, '4194')
const base = 'http://127.0.0.1:4194/'
const unique = Date.now().toString()
fs.mkdirSync('tmp/upgrade', { recursive: true })
;(async () => {
  const browser = await chromium.launch({
    executablePath: EXE,
    args: ['--enable-unsafe-swiftshader'],
  })
  const errors = []
  let p
  const click = async (a, n = 0) => {
    console.log(a)
    const prefix = (await p.locator('dialog').isVisible()) ? 'dialog ' : ''
    await p
      .locator(prefix + 'button[data-do="' + a + '"]:visible')
      .nth(n)
      .click()
  }
  const fill = (key, value) => p.fill('dialog [name="' + key + '"]', value)
  const submit = () => p.locator('dialog form button[type=submit]').click()
  const page = async (mobile = false) => {
    p = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1360, height: 900 },
      reducedMotion: 'reduce',
      isMobile: mobile,
      hasTouch: mobile,
      geolocation: { latitude: 26.58, longitude: 106.71 },
      permissions: ['geolocation'],
    })
    p.setDefaultTimeout(9000)
    p.on('pageerror', (e) => {
      console.log(e)
      errors.push(e.message)
    })
    p.on('response', (r) => {
      if (r.status() > 399 && r.status() !== 401) console.log(r.status(), r.url().slice(0, 110))
    })
    await p.goto(base)
    await click('skipIntro')
    return p
  }
  const register = async (label) => {
    await click('showRegister')
    await fill('name', label + unique)
    await fill('password', 'qa-' + unique)
    await submit()
  }
  const state = () => p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2))
  const shot = async (n) => {
    await p.waitForTimeout(500)
    await p.screenshot({ path: 'tmp/upgrade/' + n + '.jpg', quality: 94 })
  }
  try {
    const author = await page(true)
    await click('album')
    await click('import')
    await p.setInputFiles('#files', [
      'web/assets/mem_01.jpg',
      'web/assets/mem_02.jpg',
      'web/assets/mem_03.jpg',
    ])
    await click('later')
    await click('useLocation')
    await p.waitForFunction(() => document.querySelector('[name=city]').value === '贵阳')
    await fill('city', '黔东南')
    await fill('place', '仅作者知道的详细门牌')
    await fill('title', '清晨')
    await submit()
    await p.waitForSelector('.book-nav')
    assert.equal(new Set((await state()).stickers.map((s) => s.page)).size, 2)
    await shot('spread')
    await click('desk')
    await click('map')
    await click('national')
    await p.waitForSelector('#map')
    assert.ok((await p.innerText('#mapInfo')).includes('3 段'))
    const [poster] = await Promise.all([p.waitForEvent('download'), click('poster')])
    await poster.saveAs('tmp/upgrade/poster.jpg')
    await click('gz')
    await click('cityAlbum')
    assert.equal(await p.locator('.gallery .photo').count(), 3)
    await click('memory')
    await click('edit')
    await p.check('input[name=privateOnly]')
    await submit()
    assert.equal(await p.locator('[data-do=publish]').count(), 0)
    await click('back')
    await click('memory', 1)
    await click('publish')
    await p.waitForSelector('[data-do=addPic]')
    assert.equal(await p.locator('[data-do=addPic]').count(), 2)
    assert.equal(await p.inputValue('input[name=place]'), '黔东南')
    await click('addPic', 1)
    await fill('title', '屋檐下的晨雾' + unique)
    await fill('text', '山谷里的第一缕阳光，刚好落在屋檐上。')
    await click('close')
    await click('community')
    await click('publish')
    await p.waitForSelector('[data-do=addPic]')
    assert.equal(await p.inputValue('[name=title]'), '屋檐下的晨雾' + unique)
    await submit()
    await click('communityLogin')
    await register('author')
    await p.waitForSelector('[data-do=publishNote]')
    await shot('preview')
    await click('publishNote')
    await p.waitForSelector('button[data-do=withdraw]')
    const src = await p.locator('.strip img').first().getAttribute('src')
    const post = src.split('/').at(-3)
    const reader = await page()
    await click('community')
    await fill('q', unique)
    await submit()
    await p.waitForSelector('[data-do=readStory]')
    await click('readStory')
    await p.waitForSelector('#reactions')
    assert.equal(await p.locator('.strip img').count(), 2)
    assert.equal((await p.innerText('dialog')).includes('详细门牌'), false)
    await click('like')
    await register('reader')
    await click('like')
    await p.waitForSelector('[data-do=like].on')
    await click('noteFollow')
    await p.waitForSelector('[data-do=noteFollow].active')
    await click('saveNotePost')
    await p.waitForSelector('[data-do=saveNotePost].on')
    await fill('text', '这组照片拍得很美')
    await submit()
    await p.waitForSelector('.comment')
    await shot('social')
    assert.equal(await p.locator('button[data-do=withdraw]').count(), 0)
    await click('planPlace')
    await click('newAt')
    await submit()
    await p.waitForSelector('[data-do=stop]')
    assert.equal((await state()).itineraries[0].city, '黔东南')
    await click('close')
    await click('community')
    await p.locator('[data-do=feedTab][data-id=following]').click()
    await p.waitForSelector('.note-card')
    assert.equal(await p.locator('.note-card').count(), 1)
    assert.ok((await p.innerText('.note-card')).includes(unique))
    await p.locator('[data-do=feedTab][data-id=saved]').click()
    await click('readStory')
    await click('dropComment')
    await click('accept')
    await p.waitForSelector('#thread')
    assert.equal(await p.locator('.comment').count(), 0)
    await click('report')
    await click('accept')
    await p.waitForSelector('.community-head')
    const query = base + 'api/sync/journal-community/'
    assert.equal(
      (await (await reader.request.get(query + 'feed?q=' + unique)).json()).posts.length,
      0,
    )
    await p.locator('[data-do=readStory][data-id=note-miao]').click()
    await click('like')
    await click('saveNotePost')
    await click('noteFollow')
    await fill('text', '清晨的光真好')
    await submit()
    await p.waitForSelector('.comment')
    const saved = await (await reader.request.get(query + 'feed')).json()
    assert.ok(saved.following.includes('山野来信'))
    assert.ok(saved.editions.find((e) => e.id === 'note-miao').saved)
    p = author
    await click('withdraw')
    await click('accept')
    await p.waitForSelector('.community-head')
    assert.equal((await p.request.get(query + post)).status(), 404)
    assert.equal((await p.request.get(base + src.slice(1))).status(), 404)
    assert.equal((await state()).stickers.length, 3)
    await p.locator('[data-do=readStory][data-id=note-miao]').click()
    await p.waitForSelector('.comment')
    assert.ok((await p.innerText('.comment')).includes('清晨的光真好'))
    await click('replyNote')
    assert.equal(await p.inputValue('#thread textarea'), '@reader' + unique + ' ')
    assert.equal(await p.locator('[data-do=dropComment]').count(), 0)
    await p.locator('#thread textarea').press('End')
    await p.locator('#thread textarea').pressSequentially(' Hello!')
    await submit()
    await p.waitForSelector('.comment:nth-last-child(2)')
    assert.equal(await p.locator('.comment').count(), 2)
    assert.deepEqual(errors, [])
    console.log('PASS')
  } catch (err) {
    console.error((await p.locator('body').innerText()).slice(-700))
    await shot('community-error')
    throw err
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
