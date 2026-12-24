require('node:fs').mkdirSync('tmp/studio', { recursive: true })
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({ executablePath: EXE, args: ['--enable-unsafe-swiftshader'] })
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(5400)
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log('ERR', e.message, e.stack)
    })
    p.on('console', (e) => {
      if (e.type() !== 'debug') console.log(e.text().slice(0, 130))
    })
    p.on('response', (r) => {
      if (r.status() > 399) console.log(r.status(), r.url().slice(0, 135))
    })
    await p.goto('http://127.0.0.1:4173/index.html')
    const click = async (a) => {
      console.log(a)
      await p
        .locator('[data-do="' + a + '"]:visible')
        .first()
        .click()
    }
    const shot = async (s) => {
      await p.waitForTimeout(570)
      await p.screenshot({ path: 'tmp/studio/' + s + '.jpg', quality: 93 })
    }
    try {
      await click('skipIntro')
      await click('album')
      await click('import')
      await p.setInputFiles('#files', 'web/assets/mem_02.jpg')
      await p.click('button[data-do=cut][data-id=cut]')
      await p.waitForSelector('#fine:visible')
      await shot('cut')
      await click('fix')
      await p.locator('#mask').click()
      await click('back')
      await click('useFrame')
      await p.fill('[name=title]', '黄昏的村庄')
      await p.selectOption('[name=province]', '贵州')
      await p.fill('[name=city]', '黔东南')
      await p.click('form[data-do=savePhoto] button[type=submit]')
      await shot('inbook')
      await click('finish')
      await click('toc')
      await click('chapter')
      await shot('chapter')
      await p.locator('[data-do=turn]').last().click()
      await shot('turned')
      await click('desk')
      await p.reload()
      await click('album')
      await shot('saved')
      await click('memory')
      await click('fav')
      await click('close')
      await click('map')
      await click('national')
      await shot('map')
      await click('close')
      assert.equal(p.url().includes('/index'), true)
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).stickers.length), 1)
      assert.equal(
        await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).stickers[0].favorite),
        true,
      )
      assert.equal(await p.locator('#stage canvas:not([hidden])').count(), 1)
      assert.deepEqual(errors, [])
      console.log('PASS')
    } catch (e) {
      await shot('error')
      console.error(await p.locator('body').innerText())
      throw e
    }
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
