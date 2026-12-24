const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
fs.mkdirSync('tmp/upgrade', { recursive: true })
;(async () => {
  const b = await chromium.launch({ executablePath: EXE, args: ['--enable-unsafe-swiftshader'] })
  const p = await b.newPage({
    viewport: { width: 1376, height: 920 },
    reducedMotion: 'reduce',
    geolocation: { latitude: 26.579, longitude: 106.71 },
    permissions: ['geolocation'],
  })
  p.setDefaultTimeout(7500)
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.stack)
  })
  p.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url().slice(0, 130))
  })
  const click = async (a, n = 0) => {
    console.log(a, n)
    await p
      .locator(
        ((await p.locator('dialog').isVisible()) ? 'dialog ' : '') +
          'button[data-do="' +
          a +
          '"]:visible',
      )
      .nth(n)
      .click()
  }
  const field = (k, v) => p.fill('[name="' + k + '"]', v)
  const state = () => p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2))
  const submit = () => p.locator('dialog form [type=submit]').first().click()
  const shot = async (n) => {
    await p.waitForTimeout(530)
    await p.screenshot({ path: 'tmp/upgrade/' + n + '.jpg', quality: 95 })
    assert(
      await p.evaluate(
        () =>
          document.querySelector('dialog .scroll').scrollWidth <=
          document.querySelector('dialog .scroll').clientWidth,
      ),
    )
  }
  const find = async (q) => {
    await field('query', q)
    await submit()
  }
  try {
    await p.goto(url + '#map')
    await p.waitForSelector('#fieldMap')
    await shot('routes')
    await click('transit')
    assert.match(await p.innerText('#placesList'), /地铁站/)
    await shot('rail')
    await click('mapMode')
    await click('starPlace')
    await click('routeAdd')
    await find('青岩古镇')
    await click('routeAdd')
    await find('花溪公园')
    await click('routeAdd')
    await click('sortRoute')
    await click('accept')
    await p.waitForSelector('.stop-line')
    assert.equal((await state()).settings.routeDraft[1].name, '花溪公园')
    await click('visit')
    await shot('line')
    await p.setViewportSize({ width: 390, height: 844 })
    await click('centerRoute')
    await shot('small-line')
    await click('makeTrip')
    await p.selectOption('[name=span]', '2')
    assert.match(await p.innerText('#planDays'), /第 2 天 · 青岩古镇/)
    await submit()
    await click('stop', 1)
    await field('name', '暂时无坐标的午餐地点')
    await submit()
    await click('tripMap')
    await p.waitForSelector('.stop-line')
    assert.equal(await p.locator('.stop-line').count(), 2)
    await click('viewPlace', 1)
    await p.selectOption('#pointOptions', '0')
    await submit()
    await p.waitForSelector('#tripDay')
    const itinerary = (await state()).itineraries[0]
    assert.equal(itinerary.days[0].stops[1].lat, itinerary.days[0].stops[0].lat)
    await p.selectOption('#tripDay', '1')
    assert.equal(await p.locator('.stop-line').count(), 1)
    await click('geo')
    await p.waitForSelector('[data-do=walkGuide]')
    assert.match(await p.innerText('#placesList'), /甲秀楼/)
    await click('nearRadius', 3)
    await shot('near')
    await click('mapMode', 2)
    assert.match(await p.innerText('#placesList'), /甲秀楼/)
    await click('placeMore')
    await click('writePoint')
    assert.equal(await p.inputValue('[name=place]'), '甲秀楼')
    await click('back')
    await click('back')
    await p.waitForSelector('#fieldMap')
    const bounds = await p.locator('#fieldMap').boundingBox()
    await p.mouse.click(bounds.x + 75, bounds.y + 130)
    await field('name', '想停留的小店')
    await submit()
    await p.waitForSelector('#fieldMap')
    assert.equal((await state()).settings.waypoints.length, 2)
    await click('close')
    await click('skipIntro')
    await click('trips')
    await click('trip')
    await click('wallet')
    await click('readTicket')
    await field('order', '车次 D1234 2026年12月25日 09:50 地点：贵阳北站')
    await submit()
    assert.equal(await p.inputValue('[name=code]'), 'D1234')
    assert.equal(await p.inputValue('[name=time]'), '09:50')
    await submit()
    await click('ticketCalendar')
    const [event] = await Promise.all([p.waitForEvent('download'), submit()])
    const ics = fs.readFileSync(await event.path(), 'utf8')
    assert(
      ics.includes('DTSTART:20261225T095000') &&
        ics.includes('TRIGGER:-PT60M') &&
        !ics.includes('D1234'),
    )
    await click('back')
    await click('vote')
    await submit()
    await field('who', '阿南')
    await submit()
    assert.match(await p.innerText('dialog'), /1 票/)
    await click('back')
    await click('expenses')
    await field('text', '车费')
    await field('amount', '12')
    await p.selectOption('[name=currency]', 'USD')
    await field('rate', '7')
    await field('payer', '明')
    await field('split', '明、李')
    await submit()
    await click('splitBill')
    assert.match(await p.innerText('dialog'), /应收 ¥42.00/)
    await click('close')
    await click('guide')
    await click('chatTools')
    await click('inspire')
    await click('hideIdea')
    assert.equal((await state()).settings.hiddenSpots.length, 1)
    await click('resetIdeas')
    await click('inspirePlan')
    assert.match(await p.inputValue('#chatForm textarea'), /想去/)
    await click('back')
    await click('back')
    await click('compare')
    await submit()
    await p.waitForSelector('#comparison .lead')
    await click('close')
    await p.evaluate(() => navigator.serviceWorker.ready)
    await p.context().setOffline(true)
    await p.goto(url + '#map')
    await p.waitForSelector('#fieldMap')
    await find('杭州')
    assert.match(await p.innerText('#picked'), /杭州/)
    await p.setViewportSize({ width: 320, height: 710 })
    await shot('small-hangzhou')
    await click('national')
    await p.waitForSelector('#map')
    await click('gz')
    await p.waitForSelector('[data-do=area]')
    await p.context().setOffline(false)
    assert.deepEqual(errors, [])
    console.log('PASS')
  } catch (e) {
    console.log((await p.innerText('body')).slice(-650))
    await p.screenshot({ path: 'tmp/upgrade/routes-error.jpg' })
    throw e
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
