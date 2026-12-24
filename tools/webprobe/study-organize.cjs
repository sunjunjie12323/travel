const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const dir = 'tmp/upgrade/'
fs.mkdirSync(dir, { recursive: true })
;(async () => {
  const browser = await chromium.launch({
    executablePath: EXE,
    args: [
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  })
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  p.setDefaultTimeout(9000)
  const click = async (a) => {
    const scope = (await p.locator('dialog').isVisible()) ? 'dialog ' : ''
    console.log(a)
    await p
      .locator(scope + 'button[data-do="' + a + '"]:visible')
      .first()
      .click()
  }
  const shot = async (name) => {
    await p.waitForTimeout(400)
    assert(
      await p.evaluate(() => {
        const el = document.querySelector('dialog .scroll')
        return !el || el.scrollWidth <= el.clientWidth
      }),
    )
    await p.screenshot({ path: path.join(dir, name + '.jpg'), quality: 95 })
  }
  const submit = () => p.locator('dialog form [type=submit]').click()
  const state = () => p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2))
  try {
    await p.goto(url + '#footprints')
    await p.waitForSelector('#map')
    await p.selectOption('#pickArea', '四川')
    await click('noteAt')
    assert.equal(await p.inputValue('[name=province]'), '四川')
    await p.fill('[name=city]', '成都')
    await p.fill('[name=text]', '春日小记')
    await p.check('[name=privateOnly]')
    await submit()
    await click('finish')
    await click('desk')
    await click('map')
    await click('national')
    await p.waitForSelector('#map')
    assert(await p.locator('[data-do=poster]').isDisabled())
    assert(!(await p.innerText('dialog')).includes('成都'))
    await p.selectOption('#pickArea', '贵州')
    await click('cameraAt')
    await click('snap')
    await click('useFrame')
    assert.equal(await p.inputValue('[name=province]'), '贵州')
    await p.fill('[name=city]', '贵阳')
    await p.fill('[name=place]', '甲秀楼')
    await p.fill('[name=title]', '南明河畔')
    await click('back')
    await click('useFrame')
    assert.equal(await p.inputValue('[name=title]'), '南明河畔')
    await click('keepShooting')
    await click('snap')
    await click('useFrame')
    assert.equal(await p.inputValue('[name=place]'), '甲秀楼')
    await p.uncheck('[name=placeNow]')
    await submit()
    await click('organize')
    await click('later')
    await p.locator('.layout-choice span').nth(1).click()
    await submit()
    await p.waitForSelector('.book-nav')
    const data = await state()
    assert.equal(data.stickers.length, 3)
    assert.equal(new Set(data.stickers.map((s) => s.page)).size, 3)
    assert(data.stickers.every((s) => s.placed))
    await click('export')
    await click('spreadPreview')
    const [download] = await Promise.all([p.waitForEvent('download'), click('saveSpread')])
    assert(fs.statSync(await download.path()).size > 20000)
    await click('close')
    await click('desk')
    await p.reload()
    await click('map')
    await click('national')
    await p.waitForSelector('#map')
    assert.match(await p.locator('.map-counts b').first().innerText(), /2 \/ 34/)
    await p.selectOption('#pickArea', '贵州')
    await click('gz')
    await p.waitForSelector('[data-do=cityAlbum]')
    const cv = p.locator('#map')
    const { x, y, width, height } = await cv.boundingBox()
    await p.touchscreen.tap(x + width * 0.607, y + height * 0.26)
    assert.equal(await p.inputValue('#pickArea'), '遵义')
    await click('importAt')
    await p.setInputFiles('#files', ['web/assets/mem_01.jpg', 'web/assets/mem_02.jpg'])
    assert.equal(await p.inputValue('[name=city]'), '遵义')
    await click('choosePic')
    await submit()
    await p.waitForSelector('.book-nav')
    assert.equal((await state()).stickers.length, 4)
    await click('desk')
    for (const [w, h] of [
      [320, 710],
      [390, 844],
      [812, 375],
      [1320, 865],
    ]) {
      await p.setViewportSize({ width: w, height: h })
      await shot('home-' + w)
      await click('community')
      await p.waitForSelector('.stories')
      await shot('community-' + w)
      await click('close')
      await click('map')
      await click('national')
      await p.waitForSelector('#map')
      await shot('map-' + w)
      await click('close')
    }
    assert.deepEqual(errors, [])
    console.log('PASS')
  } catch (e) {
    console.error((await p.innerText('body')).slice(-480))
    await p.screenshot({ path: dir + 'organize-error.jpg' })
    throw e
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
