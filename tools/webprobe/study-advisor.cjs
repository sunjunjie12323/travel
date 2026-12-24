const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const live = process.argv.includes('--live')
;(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--disable-webgl'] })
  const p = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  const shot = async (name) => {
    await p.waitForTimeout(250)
    assert(
      await p.evaluate(() =>
        [...document.querySelectorAll('dialog,.scroll,#chatLog,.advice,.route-paper')].every(
          (x) => x.scrollWidth - x.clientWidth <= 1,
        ),
      ),
    )
    const prefix = process.env.ADVISOR_FIXTURE ? 'tmp/studio/test-advisor-' : 'tmp/studio/advisor-'
    await p.screenshot({ path: prefix + name + '.jpg', quality: 90 })
  }
  const act = (k) =>
    p
      .locator('dialog button[data-do="' + k + '"]')
      .first()
      .click({ timeout: 4000 })
  const send = async (text) => {
    const wait = p.waitForResponse((r) => r.url().endsWith('/api/ai/offers'), { timeout: 53000 })
    if (typeof text === 'string') {
      await p.fill('#chatForm textarea', text)
      await p.locator('#chatForm button[type=submit]').click()
    } else await text()
    const res = await wait
    const d = await res.json()
    console.log(
      res.status(),
      d.query?.city,
      d.query?.origin,
      d.query?.daysCount,
      d.query?.travelStyle,
      d.query?.stayStyle,
      d.question || [d.advice?.ride?.name, d.advice?.stay?.name],
    )
    await p.waitForSelector('.chat-thinking', { state: 'hidden', timeout: 105000 })
    assert.equal(await p.locator('.chat-error').count(), 0)
    assert.equal(await p.locator('.offer-panel').count(), 0)
    assert.equal(await p.locator('.advice').count(), 1)
    return d
  }
  try {
    if (!live)
      await p.route('**/api/ai/travel-chat', (r) =>
        r.fulfill({
          json: {
            ok: true,
            answer: '北京游览',
            plan: {
              city: '北京',
              count: 3,
              days: [
                {
                  day: 1,
                  stops: [
                    { time: '08:00', name: '故宫博物院', note: '城中漫步' },
                    { time: '13:00', name: '景山公园' },
                  ],
                },
                { day: 2, stops: [{ time: '09:30', name: '颐和园' }] },
                { day: 3, stops: [{ time: '10:00', name: '天坛公园' }] },
              ],
            },
          },
        }),
      )
    await p.goto(base + '#guide')
    await p.waitForSelector('#chatForm')
    await shot('welcome')
    const initial = await send('我想去北京玩三天')
    assert(initial.question)
    await shot('ask')
    assert(await p.locator('.route-paper').count())
    const result = await send('明天从贵阳出发，舒服一点，列车价格适中，酒店评分很好又便宜')
    assert.equal(result.query.travelStyle, 'balanced')
    assert.equal(result.query.stayStyle, 'rated')
    assert.equal(await p.locator('.advice-day').count(), 3)
    if (
      Object.values(result.groups).some((g) => g.unavailable) &&
      (!result.advice.ride || !result.advice.stay)
    ) {
      await shot('limited')
      assert(await p.locator('.no-quotes').isVisible())
      await act('chatDay')
      await act('chatSave')
      const saved = await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).itineraries[0])
      assert.equal(saved.city, '北京')
      assert.equal(saved.days.length, 3)
      assert.deepEqual(errors, [])
      console.log('PASS itinerary with unavailable provider and no simulated prices')
      return
    }
    assert(result.advice.ride && result.advice.stay)
    await shot('picks')
    await p.locator('.pick-room').scrollIntoViewIfNeeded()
    await shot('room')
    await act('showChoices')
    await p.waitForSelector('.offer-panel')
    await act('offerTab')
    await act('back')
    assert(await p.locator('.advice').count())
    const second = await send('票选最便宜的，酒店住舒服点')
    assert.equal(second.query.stayStyle, 'comfortable')
    assert.equal(second.query.travelStyle, 'cheap')
    assert(second.advice.ride.price <= result.advice.ride.price)
    await p.setViewportSize({ width: 335, height: 735 })
    await shot('small')
    await act('chatDay')
    console.log((await p.innerText('.route-paper')).slice(0, 260))
    await shot('days')
    await act('chatSave')
    const saved = await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).itineraries[0])
    assert(saved.suggestion.ride)
    assert(!JSON.stringify(saved.suggestion).includes('https'))
    assert.equal(saved.days.length, 3)
    assert.equal(saved.origin, '贵阳')
    if (second.advice.ride.days) assert.equal(saved.days[0].stops.length, 0)
    await act('close')
    await p.locator('button[data-do=trips]').first().click()
    await act('trip')
    await p.waitForSelector('.saved-advice')
    await shot('saved')
    await p.setViewportSize({ width: 1280, height: 900 })
    const fromTrip = await send(() => act('quoteTrip'))
    assert.equal(fromTrip.query.city, '北京')
    await shot('desktop')
    assert.deepEqual(errors, [])
    console.log('PASS advisor, contextual picks, followup, schedule, save and reopen')
  } catch (e) {
    console.log((await p.innerText('dialog', { timeout: 2000 }).catch(() => '')).slice(-460))
    await p.screenshot({ path: 'tmp/studio/advisor-error.jpg' })
    throw e
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
