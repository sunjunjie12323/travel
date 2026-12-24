const { chromium, EXE } = require('./browser-runtime.cjs')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const path = 'tmp/studio/'
fs.mkdirSync(path, { recursive: true })
;(async () => {
  const b = await chromium.launch({
    executablePath: EXE,
    args: [
      process.argv.includes('--webgl') ? '--enable-unsafe-swiftshader' : '--disable-webgl',
      '--use-fake-device-for-media-stream',
    ],
  })
  try {
    const p = await b.newPage({
      viewport: { width: 1280, height: 840 },
      reducedMotion: 'reduce',
      hasTouch: true,
    })
    const errors = []
    p.on('pageerror', (e) => {
      console.error(e)
      errors.push(e.message)
    })
    p.on('console', (e) => {
      if (e.type() === 'error' && !e.text().startsWith('THREE.WebGLRenderer'))
        console.log(e.text().slice(0, 170))
    })
    const art = fs.readFileSync('web/assets/room/art-b.jpg').toString('base64')
    const river = fs.readFileSync('web/assets/mem_04.jpg').toString('base64')
    await p.addInitScript(
      ({ art, river }) => {
        if (localStorage.guikesong_web_v2) return
        const photo = (id, title, data, day, other) => ({
          id,
          title,
          photo: 'data:image/jpeg;base64,' + data,
          date: '2026-07-0' + day,
          takenAt: Date.UTC(2026, 6, day),
          ...other,
        })
        localStorage.guikesong_web_v2 = JSON.stringify({
          settings: { onboarded: true },
          stickers: [
            photo('one', '第一天', river, 1, {
              placed: true,
              page: 1,
              x: 0.4,
              y: 0.5,
              rot: 0,
              scale: 1,
            }),
            photo('two', '第二天', art, 2, {}),
            photo('private', '绝密照片', art, 3, { privateOnly: true }),
          ],
        })
      },
      { art, river },
    )
    p.setDefaultTimeout(15000)
    const click = async (action, i = 0) => {
      const btn = p
        .locator(
          ((await p.locator('dialog').isVisible()) ? 'dialog ' : '') +
            '[data-do="' +
            action +
            '"]:visible',
        )
        .nth(i)
      await btn.click()
    }
    const shot = async (name) => {
      await p.waitForTimeout(360)
      await p.screenshot({ path: path + 'story-' + name + '.jpg', quality: 94 })
    }
    let calls = 0,
      editions = 0
    if (!process.argv.includes('--local-vision')) {
      // Isolate local vision in the editor tests. Only text may reach the GPT service.
      await p.route('http://127.0.0.1:11434/api/chat', async (r) => {
        const q = r.request().postDataJSON()
        const scene =
          calls === 1
            ? {
                heading: '青潭',
                story: '水流落进绿色的潭水里。',
                detail: '白色的瀑布像梳齿一样排开，下面是绿色的潭水。',
                focus: '中',
                palette: '青绿',
                brush: '水面',
              }
            : {
                heading: '屋顶',
                story: '白色房子挨着海。',
                detail: '白墙房屋铺满山坡，远处是一片蓝色的海。',
                focus: '左',
                palette: '日光',
                brush: '建筑',
              }
        await r.fulfill({
          json: {
            message: {
              content: JSON.stringify(
                q.messages[0].images ? scene : { title: '青潭', preface: '记在水边。' },
              ),
            },
          },
        })
      })
    }
    p.on('request', (req) => {
      if (req.url().endsWith('/api/ai/storybook') && req.method() === 'POST') {
        const data = req.postDataJSON()
        assert(!JSON.stringify(data).includes('绝密照片'))
        if (data.stage === 'edition') {
          assert(!JSON.stringify(data).includes('data:image'))
          editions++
        }
      }
      if (!req.url().endsWith('/api/chat') || req.method() !== 'POST') return
      const data = req.postDataJSON()
      assert.ok(!JSON.stringify(data).includes('绝密照片'))
      if (data.messages[0].images) calls++
    })
    if (!process.argv.includes('--live-edition')) {
      await p.route('**/api/ai/storybook', (r) => {
        const q = r.request().postDataJSON()
        if (q.stage !== 'edition') return r.continue()
        return r.fulfill({
          json: {
            ok: true,
            model: 'gpt-6.3-astra',
            effort: 'low',
            title: q.rewrite ? '夏天寄来的信' : '水往哪儿走',
            preface: '把眼睛借给水，看它往哪儿走。',
            mark: '水',
            ink: '#244942',
            cover: { text: 'top', span: 64, align: 'center', edge: 'bleed' },
            pages: q.scenes.map((s, i) => ({
              heading: i ? '山坡上' : '沿着白线',
              story: i
                ? '一间屋、一扇窗，海把天空的蓝分了一半。'
                : '白线一根根垂下来，落进水里，连个线头也找不到了。',
              aside: i ? '把蓝留给窗子' : '细细一根线',
              layout: {
                text: i ? 'top' : 'bottom',
                align: i ? 'right' : 'left',
                edge: i ? 'arch' : 'wash',
                span: 58,
              },
            })),
          },
        })
      })
    }
    const ready = async () => p.waitForSelector('#loading.off', { state: 'attached' })
    await p.goto(base)
    await ready()
    await shot('desk')
    // The scene is centered on a village, while the note points to the upper-right moon.
    const moon = await p.evaluate(async () => {
      const { storySpread } = await import('./journal/story-paper.js')
      const { image } = await import('./journal/ui.js')
      const photo = await image('./assets/sc_miao_night.jpg')
      const page = {
        heading: '天黑了',
        aside: '月亮圆得像碗口',
        story: '灯亮了。',
        focus: '中',
        brush: '建筑',
        palette: '夜色',
        layout: { text: 'bottom', edge: 'bleed', inset: 0 },
      }
      const [left] = storySpread({ title: '天黑了', design: 2, pages: [page] }, 1, photo)
      // Count pixels inside the illustration, away from the paper border.
      const pixels = left.getContext('2d').getImageData(304, 565, 255, 130).data
      let bright = 0
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 215 && pixels[i + 1] > 215 && pixels[i + 2] > 175) bright++
      return bright
    })
    assert(moon > 3000, 'The marginal crop lost the moon')

    await click('album')
    await shot('album')
    await click('makeStory')
    assert.equal(await p.locator('#story-grid button').count(), 2)
    await click('pickStory', 1)
    await click('pickStory', 0)
    await click('storyEarlier')
    await click('storyLater')
    await shot('choose')
    await p.setViewportSize({ width: 390, height: 844 })
    await shot('mobile')
    await click('generateStory')
    await shot('working')
    await p.waitForSelector('#story-proof canvas,dialog [data-do=storyRetry]', { timeout: 240000 })
    if (await p.locator('[data-do=storyRetry]').isVisible())
      throw Error(await p.locator('dialog').innerText())
    assert.ok(calls >= 2 && calls <= 4)
    assert.equal(editions, 1)
    await click('storySide')
    await shot('preface')
    await click('storyPeek')
    assert.equal(await p.locator('.read-controls span').textContent(), '2 / 6')
    await click('back')
    await click('storySide')
    console.log('cover', await p.locator('[name=story-title]').inputValue())
    await shot('cover')
    await click('storyNext')
    console.log('page 1', await p.locator('[name=story-text]').inputValue())
    await shot('page')
    await click('storySide')
    await shot('left')
    await click('storyPeek')
    await p.waitForSelector('.read-leaf canvas')
    assert.equal(await p.locator('.read-controls span').textContent(), '3 / 6')
    await p.keyboard.press('ArrowRight')
    assert.equal(await p.locator('.read-controls span').textContent(), '4 / 6')
    await click('back')
    assert.equal(await p.locator('#story-proof').getAttribute('aria-label'), '左页预览')
    await click('storySide')
    const before = await p.locator('[name=story-text]').inputValue()
    await click('storyArrange')
    assert.equal(await p.locator('[name=story-text]').inputValue(), before)
    const original = await p.locator('[name=story-text]').inputValue()
    await p.locator('[name=story-text]').fill('水声落在绿潭里，我在岸上停了一会儿。')
    await click('storyPrev')
    await click('storyNext')
    assert.equal(
      await p.locator('[name=story-text]').inputValue(),
      '水声落在绿潭里，我在岸上停了一会儿。',
    )
    await p.locator('[name=story-text]').fill(original)
    await click('storyNext')
    await p.setViewportSize({ width: 1280, height: 840 })
    console.log('page 2', await p.locator('[name=story-text]').inputValue())
    await shot('edit')
    await click('saveStory')
    await shot('book')
    const data = () => p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2))
    let d = await data()
    assert.equal(d.storybooks[0].model, 'gpt-6.3-astra')
    assert.equal(d.storybooks[0].design, 2)
    assert.equal(d.storybooks[0].effort, 'low')
    assert(d.storybooks[0].pages.every((p) => p.layout.text && p.aside))
    assert.equal(d.stickers.length, 3)
    assert.equal(d.stickers[0].page, 1)
    assert.equal(d.storybooks[0].pages[0].sourceId, 'one')
    assert.ok(!d.storybooks[0].frames)
    assert.equal(d.storybooks[0].pages[0].story, original)
    await p.reload()
    await ready()
    await click('storyShelf')
    await shot('shelf')
    await click('book')
    await shot('read-cover')
    await click('turn', 1)
    await shot('read-page')
    await click('storyZoom')
    await p.waitForSelector('.read-leaf canvas')
    assert.equal(await p.locator('.read-controls span').textContent(), '4 / 6')
    await click('close')
    await click('sendStory')
    const autoDownload = p.waitForEvent('download')
    await click('storyDownload')
    await (await autoDownload).saveAs(path + 'story-first-edition.pdf')
    await click('close')
    await click('editStory')
    const previousTitle = await p.locator('[name=story-title]').inputValue()
    await p.locator('.new-edition summary').click()
    await p.locator('[name=rewrite-note]').fill('换个角度，写一封寄给夏天的信。')
    await click('rewriteStory')
    await p.waitForSelector('[data-do=storyVersion]', { timeout: 100000 })
    await click('storyVersion')
    assert.equal(await p.locator('[name=story-title]').inputValue(), previousTitle)
    await p.locator('[name=story-title]').fill('山水之间')
    await click('saveStory')
    assert.equal((await data()).storybooks[0].title, '山水之间')
    await click('sendStory')
    const download = p.waitForEvent('download')
    await click('storyDownload')
    await (await download).saveAs(path + 'story-sample.pdf')
    console.log('pdf', fs.statSync(path + 'story-sample.pdf').size)
    await click('close')
    await click('desk')
    await p.setViewportSize({ width: 390, height: 844 })
    await shot('after-mobile')
    await click('storyShelf')
    await shot('shelf-mobile')
    await click('makeStory')
    await p.locator('#story-files').setInputFiles(['web/assets/room/art-a.jpg'])
    await p.waitForSelector('#story-order b')
    assert.equal(await p.locator('#story-order b').count(), 1)
    await click('storyStyle', 1)
    await click('generateStory')
    await p.waitForSelector('#story-status')
    await click('back')
    await p.waitForSelector('#story-grid')
    assert.equal((await data()).storybooks.length, 1)
    await click('close')
    const saved = await p.evaluate(async () => {
      const { backup } = await import('./journal/state.js')
      return backup()
    })
    const bookId = saved.storybooks[0].id
    assert.equal(saved.media[bookId].frames.length, 2)
    await click('storyShelf')
    await click('removeStory')
    await click('accept')
    await p.waitForFunction(() => !JSON.parse(localStorage.guikesong_web_v2).storybooks.length)
    await click('close')
    const restored = await p.evaluate(async (data) => {
      const { merge, db } = await import('./journal/state.js')
      await merge(data)
      await merge(data)
      return [db.storybooks.length, db.storybooks[0].frames.length, db.stickers.length]
    }, saved)
    assert.deepEqual(restored, [1, 2, 3])
    await p.reload()
    await ready()
    await click('storyShelf')
    await click('book')
    await click('turn', 1)
    await shot('restore')
    await click('desk')
    await click('album')
    await click('makeStory')
    await click('pickStory')
    // Simulate a missing paid service, never transmit samples to a cloud provider.
    let submitted = 0
    await p.route('**/api/images', async (route) => {
      submitted++
      return route.fulfill({ json: { ok: false, error: 'Illustration service unavailable' } })
    })
    await p.locator('dialog summary').click()
    await p.locator('#story-gpt').uncheck()
    await p.locator('#story-cloud').check()
    await click('generateStory')
    assert.equal(submitted, 0)
    await click('accept')
    await p.waitForSelector('[data-do=storyLocal]', { timeout: 180000 })
    assert.equal(submitted, 1)
    await click('storyLocal')
    await p.waitForSelector('#story-proof canvas')
    await click('saveStory')
    await p.waitForSelector('dialog', { state: 'hidden' })
    assert.equal((await data()).storybooks.length, 2)
    assert.equal((await data()).storybooks[0].pages[0].cloud, false)
    await p.goto(base + '#story')
    await p.waitForSelector('#story-grid')
    assert(await p.locator('dialog #story-gpt').isChecked())
    assert.equal(await p.locator('#story-grid button').count(), 2)
    assert.deepEqual(errors, [])
    console.log('PASS')
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
