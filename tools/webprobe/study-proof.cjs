// Run with a disposable browser profile and local sample photos only.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
fs.mkdirSync('tmp/upgrade', { recursive: true })
;(async () => {
  const b = await chromium.launch({ executablePath: EXE, args: ['--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1376, height: 920 }, reducedMotion: 'reduce' })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.stack))
  p.setDefaultTimeout(12000)
  const click = async (a, n = 0) => {
    const prefix = (await p.locator('dialog').isVisible()) ? 'dialog ' : ''
    await p
      .locator(prefix + 'button[data-do="' + a + '"]:visible')
      .nth(n)
      .click()
  }
  const fill = (key, v) => p.fill('dialog [name="' + key + '"]', v)
  const state = () => p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).stickers)
  const shot = async (name) => {
    await p.waitForTimeout(620)
    await p.screenshot({ path: 'tmp/upgrade/' + name + '.jpg', quality: 95 })
    assert(
      await p.evaluate(() =>
        [...document.querySelectorAll('dialog .scroll,#mapTabs')].every(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      ),
    )
  }
  try {
    await p.goto(url)
    await click('skipIntro')
    await click('map')
    await fill('query', '西江千户苗寨')
    await p.locator('dialog form button[type=submit]').click()
    await p.waitForFunction(() => document.querySelector('#picked h3')?.innerText.includes('西江'))
    await click('placeMore')
    await click('importPoint')
    await p.setInputFiles('#files', [
      'web/assets/mem_01.jpg',
      'web/assets/mem_02.jpg',
      'web/assets/mem_03.jpg',
    ])
    await p.waitForSelector('[name=place]')
    assert.match(await p.inputValue('[name=place]'), /西江/)
    await fill('date', '2026-10-12')
    await fill('title', '走进山里的秋天')
    await shot('sequence')
    await click('proofLayout')
    await p.waitForSelector('#proofBook img')
    await fill('message', '傍晚，山坳里亮起了第一盏灯。')
    await p.locator('[name=message]').blur()
    await shot('proof')
    await click('proofNext')
    await click('takePage')
    await click('proofPrev')
    await click('shuffle')
    await click('adoptBook')
    await click('accept')
    await p.waitForSelector('.book-nav')
    const data = await state()
    assert.equal(data.length, 3)
    assert.equal(data.filter((s) => s.placed).length, 2)
    assert(data.every((s) => s.mapPoint?.lat && s.city))
    assert.equal(data[0].message, '傍晚，山坳里亮起了第一盏灯。')
    await shot('book-added')
    await click('toc')
    await click('undoLayout')
    await click('accept')
    await p.waitForSelector('dialog [data-do=memory]')
    assert((await state()).every((s) => !s.placed))
    await click('memory')
    await click('photoRoute')
    await p.waitForSelector('.photo-marker')
    await fill('query', '镇远古镇')
    await p.locator('dialog form button[type=submit]').click()
    await p.waitForFunction(() => document.querySelector('#picked h3')?.innerText.includes('镇远'))
    await click('attachPoint')
    await click('accept')
    await p.waitForSelector('.photo-marker')
    assert.equal((await state()).filter((s) => s.place.includes('镇远')).length, 1)
    await click('close')
    await p.goto(url + '#map')
    await click('mapMode', 4)
    await p.waitForSelector('.photo-marker')
    assert.equal(await p.locator('.photo-marker').count(), 2)
    await click('viewPlace', 1)
    await click('centerRoute')
    await shot('photo-layer')
    await p.setViewportSize({ width: 320, height: 740 })
    await click('centerRoute')
    await shot('photo-small')
    await p.setViewportSize({ width: 1376, height: 920 })
    await click('photoPages')
    await click('proofLayout')
    await p.waitForSelector('#proofBook img')
    await click('adoptBook')
    await click('accept')
    await p.waitForSelector('.book-nav')
    await click('toc')
    await click('bookDraft')
    await p.locator('form[data-do=scopeDraft] button[type=submit]').click()
    await click('proofLayout')
    await p.waitForSelector('#proofBook img')
    await click('close')
    await click('desk')
    await click('album')
    await click('memory')
    await click('edit')
    await p.check('[name=privateOnly]')
    await p.locator('dialog form button[type=submit]').click()
    await click('close')
    await click('map')
    await click('mapMode', 4)
    await p.waitForSelector('.photo-marker')
    assert.equal(await p.locator('.photo-marker').count(), 1)
    assert.deepEqual(errors, [])
    console.log('PASS photo map, correct place, privacy, draft, adopt, undo, recompose')
  } catch (e) {
    console.log(errors, (await p.innerText('body')).slice(-720))
    await p.screenshot({ path: 'tmp/upgrade/proof-error.jpg' })
    throw e
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
