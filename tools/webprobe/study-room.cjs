const { chromium, EXE } = require('./browser-runtime.cjs')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const dir = 'tmp/studio/'
fs.mkdirSync(dir, { recursive: true })
async function verify(webgl) {
  const b = await chromium.launch({
    executablePath: EXE,
    args: webgl
      ? [
          '--enable-unsafe-swiftshader',
          '--use-fake-device-for-media-stream',
          '--use-fake-ui-for-media-stream',
        ]
      : ['--disable-webgl'],
  })
  try {
    const p = await b.newPage({
      viewport: { width: 1440, height: 900 },
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    const errors = []
    p.on('pageerror', (e) => {
      console.error(e)
      errors.push(e.message)
    })
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url().slice(0, 140))
    })
    p.setDefaultTimeout(9000)
    const click = async (id, n = 0) => {
      console.log(id)
      await p
        .locator(
          ((await p.locator('dialog').isVisible()) ? 'dialog ' : '') +
            'button[data-do="' +
            id +
            '"]:visible',
        )
        .nth(n)
        .click()
    }
    const shot = async (name) => {
      await p.waitForTimeout(370)
      await p.screenshot({ path: dir + name + '.jpg', quality: 95 })
    }
    const ready = () => p.waitForSelector('#loading.off', { state: 'attached' })
    const next = async () => {
      await click('turn', 1)
      await p.waitForTimeout(200)
    }
    const drag = async (x, y, a, b) => {
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(a, b, { steps: 7 })
      await p.mouse.up()
    }
    await p.goto(base)
    await ready()
    assert.equal(await p.locator('#problem').isVisible(), !webgl)
    await click('skipIntro')
    if (!webgl) {
      await click('book')
      await next()
      await shot('flat')
      assert.equal(await p.locator('.book-nav b').textContent(), '2 / 2')
      await click('desk')
      await click('album')
      await click('close')
      assert.deepEqual(errors, [])
      return
    }
    await shot('desktop')
    for (const [width, height] of [
      [812, 375],
      [667, 375],
      [768, 1024],
      [375, 667],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height })
      await shot('desk' + width)
      await click('wide')
      await shot('room' + width)
      const overflow = await p.evaluate(() =>
        [...document.querySelectorAll('#mast button,#foot button')]
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.width > 0 &&
              (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < 0 || r.bottom > innerHeight + 0.5)
            )
          })
          .map((el) => el.textContent),
      )
      assert.deepEqual(overflow, [])
      await click('desk')
    }
    await p.setViewportSize({ width: 1440, height: 900 })
    await click('wide')
    await shot('whole')
    await drag(568, 446, 896, 472)
    await shot('reverse')
    await click('cabinet')
    await shot('case')
    // Hit the meshes themselves, then their labels. A label must not mask a broken raycast.
    const checkCabinet = async (input, camera, bag) => {
      for (const [action, point] of [
        ['album', bag],
        ['camera', camera],
      ]) {
        const [x, y] = point
        assert.ok(
          await p.evaluate(([x, y]) => document.elementFromPoint(x, y).matches('#stage canvas'), point),
        )
        await input(x, y)
        const title = action === 'camera' ? '记录旅途' : '回忆相册'
        assert.equal(await p.locator('dialog #panel-title').textContent(), title)
        if (action === 'camera') {
          await p.waitForSelector('dialog #capture')
          await p.waitForSelector('dialog [data-do=snap]:enabled')
        } else {
          assert.equal(await p.locator('#capture').count(), 0)
          await p.waitForSelector('dialog [data-do=import]')
        }
        await click('close')
        const pin = p.locator('#pin-' + action)
        await p.waitForSelector('#pin-' + action + '[style*="left"]')
        const bounds = await pin.boundingBox()
        const viewport = p.viewportSize()
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width)
        assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewport.height)
        await input(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
        assert.equal(await p.locator('dialog #panel-title').textContent(), title)
        await click('close')
      }
    }
    await checkCabinet((x, y) => p.mouse.click(x, y), [720, 575], [1110, 510])
    await p.setViewportSize({ width: 390, height: 844 })
    await shot('case390')
    await checkCabinet((x, y) => p.touchscreen.tap(x, y), [100, 431], [275, 404])
    // With a pending photo, the album's organize button is directly under the bag.
    // A single tap must leave the album open without also pressing that button.
    await p.touchscreen.tap(100, 431)
    await p.locator('dialog [data-do=snap]:enabled').tap()
    await p.locator('dialog [data-do=useFrame]').tap()
    const form = p.locator('form[data-do=savePhoto]')
    await form.locator('[name=title]').fill('相机柜拍摄测试')
    await form.locator('[name=placeNow]').uncheck()
    await form.locator('[type=submit]').tap()
    await p.waitForSelector('dialog #results img')
    await click('close')
    await p.touchscreen.tap(275, 404)
    assert.equal(await p.locator('dialog #panel-title').textContent(), '回忆相册')
    assert.match(await p.locator('#results').innerText(), /相机柜拍摄测试/)
    await click('close')
    await p.setViewportSize({ width: 1440, height: 900 })
    await click('mirror')
    await shot('reflection')
    await click('light')
    await shot('evening')
    await click('desk')
    await click('light')
    // Seed only an isolated browser context using the v2 schema and IndexedDB media.
    const stamp = await p.evaluate(async () => {
      const today = new Date()
      today.setFullYear(today.getFullYear() - 1)
      const date = new Date(+today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
      const rec = {
        id: 'test_photo1',
        date,
        takenAt: +today,
        title: '青岩的雨',
        province: '贵州',
        city: '贵阳',
        x: 0.48,
        y: 0.49,
        rot: 0,
        scale: 1,
        page: 0,
        placed: true,
      }
      const photo = await new Promise(async (resolve) => {
        const data = await (await fetch('assets/formal/qingyan-live.webp')).blob()
        const f = new FileReader()
        f.onload = () => resolve(f.result)
        f.readAsDataURL(data)
      })
      await MediaDB.put({ ...rec, photo, frame: photo })
      localStorage.guikesong_web_v2 = JSON.stringify({
        settings: { onboarded: true },
        stickers: [rec],
        trash: [],
        strokes: {
          0: [
            [
              { x: 0.33, y: 0.72 },
              { x: 0.62, y: 0.86 },
            ],
          ],
        },
      })
      return +today
    })
    await p.reload()
    await ready()
    await shot('returning')
    await p.mouse.click(675, 269)
    await p.locator('dialog').waitFor({ state: 'visible', timeout: 2000 })
    assert.equal(await p.locator('#panel-title').textContent(), '青岩的雨')
    await click('edit')
    await p.fill('[name=title]', '雨后的青岩')
    await p.click('form button[type=submit]')
    assert.equal(
      await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).stickers[0].takenAt),
      stamp,
    )
    await click('close')
    await click('timeline')
    await shot('review')
    await click('journey')
    await click('close')
    await p.mouse.click(935, 506)
    await p.waitForSelector('.book-nav')
    await next()
    await next()
    await shot('spread')
    await drag(966, 442, 1035, 480)
    await click('adjust', 1)
    await click('finish')
    await click('draw')
    await drag(840, 275, 1160, 385)
    await click('inkUndo')
    await click('inkRedo')
    await click('draw')
    await click('tray')
    await click('pattern')
    await click('finish')
    await click('tray')
    await click('emoji')
    await click('finish')
    await click('desk')
    await p.reload()
    await ready()
    const state = await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2))
    assert.equal(state.stickers.length, 3)
    assert(state.stickers[0].x > 0.48)
    assert.equal(state.stickers[0].scale, 1.1)
    assert.equal(state.strokes[0].length, 2)
    await click('map')
    await p.waitForSelector('#fieldMap')
    await shot('nation')
    await click('gz')
    await shot('province')
    await click('cityAlbum')
    await click('close')
    await click('settings')
    const [file] = await Promise.all([p.waitForEvent('filechooser'), click('restore')])
    await file.setFiles({
      name: 'data.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          app: 'guikesong-web',
          version: 2,
          stickers: [
            { id: 'test_photo1', title: '重复' },
            { id: 'old', text: '旧备份中的随笔', date: '2023-12-29', takenAt: 1703812345678 },
          ],
          media: {},
        }),
      ),
    })
    await click('accept')
    await p.waitForFunction(() => JSON.parse(localStorage.guikesong_web_v2).stickers.length === 4)
    assert.equal(
      await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).stickers[0].title),
      '雨后的青岩',
    )
    await click('close')
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await p.reload()
    await ready()
    await p.context().setOffline(true)
    await p.reload()
    await ready()
    await click('album')
    assert.equal(await p.locator('#results button').count(), 2)
    await p.context().setOffline(false)
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
}
;(async () => {
  await verify(false)
  await verify(true)
  console.log('PASS')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
