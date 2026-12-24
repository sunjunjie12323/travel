// Measure a real, continuous drag in an isolated browser with the 3D scene enabled.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const baseline = process.argv.includes('--baseline')
;(async () => {
  fs.mkdirSync('tmp/studio', { recursive: true })
  const b = await chromium.launch({ executablePath: EXE, args: ['--enable-unsafe-swiftshader'] })
  try {
    const page = await b.newPage({
      viewport: { width: 420, height: 830 },
      serviceWorkers: 'block',
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(20000)
    await page.addInitScript(() => {
      window.counters = { pages: 0, frames: 0 }
      localStorage.guikesong_web_v2 = JSON.stringify({
        settings: { onboarded: true },
        stickers: [],
      })
    })
    for (const [file, code, key] of [
      ['reader.js', 'function paper(left = false) {', 'pages'],
      ['scene/studio.js', 'function frame(now) {', 'frames'],
    ])
      await page.route('**/journal/' + file, async (route) => {
        const response = await route.fetch()
        const body = (await response.text()).replace(code, code + ' counters.' + key + '++;')
        assert(body.includes('counters.' + key))
        await route.fulfill({ response, body })
      })
    await page.goto(base)
    const click = (a) =>
      page
        .locator('button[data-do="' + a + '"]:visible')
        .first()
        .click()
    await click('book')
    await click('tray')
    await click('pattern')
    await page.waitForSelector('button[data-do=finish]')
    await page.waitForSelector('#stage[data-travelling=false]')
    await page.waitForTimeout(1050)
    assert.equal(await page.locator('#paper-2d').count(), 0)
    const read = () => page.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).stickers[0])
    const initial = await read()
    const x = 168,
      y = 333
    const mouse = page.mouse
    await mouse.move(x, y)
    await mouse.down()
    await mouse.move(x + 5, y + 6)
    await page.waitForTimeout(140)
    await page.evaluate(() => {
      counters.pages = counters.frames = 0
    })
    const t = Date.now()
    for (let i = 1; i <= 36; i++) await mouse.move(x + 2 * i, y + 4 * i)
    const elapsed = Date.now() - t
    const metrics = await page.evaluate(() => counters)
    console.log({ baseline, elapsed, ...metrics })
    await page.screenshot({ path: 'tmp/studio/drag-' + (baseline ? 'before' : 'after') + '.png' })
    await mouse.up()
    await page.waitForTimeout(460)
    const final = await read()
    assert.ok(
      Math.abs(final.x - initial.x - 72 / 356) < 0.03 &&
        Math.abs(final.y - initial.y - 144 / 482) < 0.03,
      JSON.stringify([initial, final]),
    )
    if (!baseline) {
      assert.equal(metrics.pages, 0)
      assert(metrics.frames < 4)
      assert.equal(await page.locator('.paper-drag').count(), 0)
      await page.screenshot({ path: 'tmp/studio/drag-end.png' })
      const touch = await page.context().newCDPSession(page)
      const send = (type, ...xs) =>
        touch.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: xs.map(([id, x, y]) => ({ id, x, y })),
        })
      await send('touchStart', [1, x + 72, y + 144])
      await send('touchStart', [1, x + 72, y + 144], [2, x + 152, y + 144])
      await send('touchMove', [1, x + 72, y + 144], [2, x + 187, y + 180])
      await send('touchEnd', [2, x + 187, y + 180])
      await send('touchMove', [1, x + 45, y + 114])
      await send('touchEnd')
      const pinched = await read()
      assert(
        pinched.scale > final.scale && pinched.rot > final.rot && pinched.x < final.x - 0.04,
        JSON.stringify(pinched),
      )
      await click('detach')
      assert.equal(await read(), undefined)
    }
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
