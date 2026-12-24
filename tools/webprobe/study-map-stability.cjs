// Regression for a click on 天河潭 relocating all five Guiyang landmarks.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const landmarks = ['天河潭', '青岩古镇', '甲秀楼', '花溪公园', '黔灵山公园']
const ready = (p) =>
  p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
async function check(browser, width, height) {
  const mobile = width < 650
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  p.setDefaultTimeout(6000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const click = (el) => (mobile ? el.tap() : el.click())
  const action = (name, id) =>
    click(
      p.locator('dialog button[data-do="' + name + '"]' + (id ? '[data-id="' + id + '"]' : '')).first(),
    )
  const point = (name) => p.locator('.place-pin[title="' + name + '"]')
  const label = (name) => point(name).locator('.pin-label b')
  const snapshot = async () => {
    await ready(p)
    return p.evaluate((names) => {
      const paper = document.querySelector('#fieldMap')
      const rect = paper.getBoundingClientRect()
      const pos = (el) => {
        const r = el.getBoundingClientRect()
        return [r.x + r.width / 2 - rect.x, r.y + r.height / 2 - rect.y, r.width, r.height].map(
          (n) => Math.round(n * 10) / 10,
        )
      }
      const data = {
        map: pos(paper),
        scale: paper.querySelector('.leaflet-control-scale-line').textContent,
      }
      for (const name of names) {
        const dot = paper.querySelector('.place-pin[title="' + name + '"]')
        if (dot) data[name] = [pos(dot), pos(dot.querySelector('.pin-label b'))]
      }
      return data
    }, landmarks)
  }
  const selected = async (name) => {
    await p.waitForSelector('.place-pin.chosen')
    assert.equal(await p.locator('#picked h3').innerText(), name)
    assert.equal(await p.locator('.place-pin.chosen').count(), 1)
    assert.equal(await point(name).getAttribute('aria-pressed'), 'true')
  }
  try {
    await p.goto(base + '#map')
    await label('天河潭').waitFor()
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(250)
    const initial = await snapshot()
    const screenY = () => p.locator('#fieldMap').evaluate((el) => el.getBoundingClientRect().top)
    const startY = await screenY()
    for (const name of landmarks) {
      assert(initial[name]?.[1][2] > 0, name + ' label missing')
      await click(label(name))
      await selected(name)
      if (height > 600) assert.equal(await screenY(), startY, 'dialog scrolled on marker tap')
      assert.deepEqual(await snapshot(), initial, name + ' label moved')
    }
    await click(point('天河潭'))
    await selected('天河潭')
    assert.deepEqual(await snapshot(), initial, 'anchor click moved map')
    await click(p.locator('#placesList .mini-place').filter({ hasText: '天河潭' }))
    await selected('天河潭')
    assert.deepEqual(await snapshot(), initial, 'list selection moved map')
    await p.fill('#whereTo', '天和潭')
    await p.locator('#whereTo').press('Enter')
    await selected('天河潭')
    assert.deepEqual(await snapshot(), initial, 'search moved a visible marker')
    // A slow location response cannot undo a newer selection.
    await p.evaluate(() => {
      navigator.geolocation.getCurrentPosition = (ok) => {
        window.replyToGeo = () => ok({ coords: { latitude: 30.25, longitude: 120.17 } })
      }
    })
    await action('geo')
    await click(label('甲秀楼'))
    await p.evaluate(() => window.replyToGeo())
    await ready(p)
    await selected('甲秀楼')
    assert.deepEqual(await snapshot(), initial, 'old location request moved map')
    await click(label('天河潭'))
    await action('starPlace')
    await action('routeAdd')
    await selected('天河潭')
    assert.deepEqual(await snapshot(), initial, 'star or route number moved map')
    await action('mapMode', 'places')
    if (width === 320) {
      const visible = await p.locator('dialog .scroll').boundingBox()
      assert((await screenY()) >= visible.y, 'return to places hid the top of the map')
      // Also test a real partial view with the target still within reach.
      await p.locator('dialog .scroll').evaluate((el) => {
        el.scrollTop += 80
      })
      await ready(p)
      const pin = await label('青岩古镇').boundingBox()
      assert(pin.y > visible.y && pin.y + pin.height < visible.y + visible.height)
    }
    const beforeTap = await screenY()
    await click(label('青岩古镇'))
    await selected('青岩古镇')
    if (width === 320) assert.equal(await screenY(), beforeTap, 'partial map scrolled mid-tap')
    await action('routeAdd')
    assert.deepEqual(await snapshot(), initial, 'second stop moved map')
    await action('mapMode', 'places')
    await click(label('天河潭'))
    await action('transit')
    await action('viewPlace')
    await action('mapMode', 'places')
    await selected('天河潭')
    assert.deepEqual(await snapshot(), initial, 'transit return moved map')
    await action('placeMore')
    await action('writePoint')
    assert.equal(await p.inputValue('[name=place]'), '天河潭')
    assert.equal(await p.inputValue('[name=city]'), '贵阳')
    await action('back')
    await action('back')
    await selected('天河潭')
    assert.deepEqual(await snapshot(), initial, 'details return moved map')
    await action('national')
    await p.waitForSelector('#map')
    await action('map')
    await selected('天河潭')
    assert.deepEqual(await snapshot(), initial, 'atlas return moved map')
    await click(p.locator('.leaflet-control-zoom-in'))
    await p.waitForTimeout(180)
    const zoomed = await snapshot()
    assert.notDeepEqual(zoomed, initial)
    await click(label('天河潭'))
    await selected('天河潭')
    assert.deepEqual(await snapshot(), zoomed, 'zoom was reset by a tap')
    assert.deepEqual(errors, [])
    console.log('PASS', width, height)
  } catch (e) {
    console.error(width, errors, e.message?.slice(0, 1200))
    require('node:fs').mkdirSync('tmp/map-check', { recursive: true })
    await p.screenshot({ path: 'tmp/map-check/error-' + width + '.png' })
    throw e
  } finally {
    await p.close()
  }
}
;(async () => {
  const b = await chromium.launch({
    executablePath: EXE,
    args: [process.env.STUDIO_GL ? '--enable-unsafe-swiftshader' : '--disable-webgl'],
  })
  try {
    for (const [w, h] of [
      [1376, 920],
      [390, 844],
      [320, 710],
      [812, 375],
    ])
      await check(b, w, h)
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e.stack?.slice(-350))
  process.exitCode = 1
})
