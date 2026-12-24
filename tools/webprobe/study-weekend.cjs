const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const dir = 'tmp/weekend/'
fs.mkdirSync(dir, { recursive: true })
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
;(async () => {
  const browser = await chromium.launch({
    executablePath: EXE,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    const errors = [],
      calls = []
    p.on('pageerror', (e) => {
      console.log(e.message)
      errors.push(e.message)
    })
    p.on('request', (r) => {
      if (r.url().includes('/api/') && r.method() === 'POST') calls.push(r.url())
    })
    p.setDefaultTimeout(12500)
    const click = async (a, i = 0) =>
      p
        .locator(
          ((await p.locator('dialog').isVisible()) ? 'dialog ' : '') +
            '[data-do=' +
            a +
            ']:visible',
        )
        .nth(i)
        .click()
    const shot = async (n) => {
      await p.waitForTimeout(350)
      await p.screenshot({ path: dir + n + '.jpg', quality: 91 })
    }
    const data = () => p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2 || 'null'))
    const input = (k, v) => p.locator('[name=' + k + ']').fill(v)
    await p.goto(url)
    await p.waitForSelector('#loading.off', { state: 'attached' })
    await shot('first')
    const cases = await p.evaluate(async () => {
      const { inspectTrip } = await import('./journal/review.js')
      const { dateAt, weekend, resizeTrip } = await import('./journal/calendar.js')
      const t = {
        startDate: '2030-01-01',
        budget: 55,
        expenses: [{ amount: 60 }],
        days: [
          {
            stops: [
              { name: 'A', time: '11:30' },
              { name: 'B', time: '10:10' },
            ],
          },
        ],
      }
      const issues = inspectTrip(
        t,
        [
          { date: '2030-01-02', type: '火车票' },
          { date: '2030-01-01', time: '11:45', type: '火车票' },
        ],
        '2029-12-31',
      )
      let protectedDay = false
      try {
        resizeTrip([{ stops: [] }, ...t.days], 1)
      } catch {
        protectedDay = true
      }
      return [
        dateAt('2028-02-28', 1),
        dateAt('2028-02-28', 2),
        weekend('2026-12-31'),
        issues.map((i) => i.type),
        protectedDay,
      ]
    })
    assert.deepEqual(cases, [
      '2028-02-29',
      '2028-03-01',
      '2027-01-02',
      ['expenses', 'tripMap', 'wallet', 'wallet'],
      true,
    ])
    await click('weekend')
    await shot('mobile')
    await p.waitForFunction(() => navigator.serviceWorker?.controller)
    await p.context().setOffline(true)
    await p.setViewportSize({ width: 1280, height: 860 })
    await shot('spread')
    await input('budget', '65')
    assert(await p.locator('[data-do=useOuting]').isDisabled())
    await p.locator('.out-fix').click()
    assert.equal(await p.locator('#out-route time').count(), 3)
    assert(await p.locator('[data-do=useOuting]').isEnabled())
    await input('by', '12:00')
    assert(await p.locator('[data-do=useOuting]').isDisabled())
    await input('by', '17:00')
    await click('readOuting')
    await p.waitForSelector('#story-proof canvas')
    await shot('book')
    const promise = p.waitForEvent('download')
    await click('draftPdf')
    await (await promise).saveAs(dir + 'sample.pdf')
    assert(
      fs
        .readFileSync(dir + 'sample.pdf')
        .toString('latin1')
        .includes('/Count 8 '),
    )
    await p.context().setOffline(false)
    await click('back')
    assert.equal(await p.locator('#out-route time').count(), 3)
    assert(!(await data())?.storybooks?.length)
    await click('outingPlace', 1)
    assert.equal(await p.locator('[name=budget]').inputValue(), '65')
    assert.equal(await p.locator('[name=by]').inputValue(), '17:00')
    await click('outReset')
    await shot('second')
    await click('discussOuting')
    await p.waitForSelector('#chatForm textarea')
    assert.match(await p.locator('#chatForm textarea').inputValue(), /21:00/)
    await click('back')
    await click('outingPlace', 0)
    await click('useOuting')
    const t = (await data()).itineraries[0]
    assert(t.startDate && t.days[0].date === t.startDate && t.endDate === t.startDate)
    assert.equal(t.days[0].stops.length, 4)
    await click('editTrip')
    await input('startDate', '2031-12-31')
    await p.locator('[name=startDate]').blur()
    assert.equal(await p.locator('[name=endDate]').inputValue(), '2031-12-31')
    await input('endDate', '2032-01-02')
    await p.locator('[data-do=saveTrip] button[type=submit]').click()
    const changed = (await data()).itineraries[0]
    assert.deepEqual(
      changed.days.map((d) => d.date),
      ['2031-12-31', '2032-01-01', '2032-01-02'],
    )
    await p.evaluate(async () => {
      const { db } = await import('./journal/state.js')
      const photo = (id, date, city, place, privateOnly = false) => ({
        id,
        date,
        city,
        place,
        privateOnly,
        photo: 'journal/notes/qingyan.webp',
        title: '手记',
        note: '那天，雨落在青石板上。',
      })
      db.stickers.push(
        photo('city', '2032-01-01', '贵阳', '街角'),
        photo('match', '2031-12-31', '贵阳', '青岩古镇'),
        photo('private', '2031-12-31', '贵阳', '青岩古镇', true),
        photo('other', '2031-12-31', '昆明', '老街'),
      )
    })
    await click('summary')
    await shot('recap')
    await p.setViewportSize({ width: 360, height: 800 })
    assert(await p.locator('dialog .scroll').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('recap-mobile')
    assert.equal(await p.locator('[data-do=recapPick]').count(), 3)
    assert.equal(await p.locator('[data-do=recapPick][aria-pressed=true]').count(), 2)
    await input('recap-note', '记得和朋友一起躲雨')
    await click('recapGPT')
    assert.equal(await p.locator('[name=story-note]').inputValue(), '记得和朋友一起躲雨')
    assert.equal(await p.locator('#story-order b').count(), 2)
    await click('back')
    await click('recapPrint')
    await p.waitForSelector('#story-proof canvas')
    assert.equal(await p.locator('[name=story-text]').inputValue(), '记得和朋友一起躲雨')
    await click('saveStory')
    await p.waitForSelector('dialog', { state: 'hidden' })
    assert.deepEqual(
      (await data()).storybooks[0].pages.map((page) => page.sourceId),
      ['match', 'city'],
    )
    assert.equal((await data()).storybooks[0].pages[0].story, '那天，雨落在青石板上。')
    assert.deepEqual(errors, [])
    assert.deepEqual(calls, [])
    console.log('PASS weekend')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
