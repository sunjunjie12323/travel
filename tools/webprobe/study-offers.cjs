// Read-only queries. No reservations or affiliate clicks.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
;(async () => {
  fs.mkdirSync('tmp/studio', { recursive: true })
  const browser = await chromium.launch({ executablePath: EXE, args: ['--disable-webgl'] })
  const p = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(36000)
  const errors = []
  p.on('pageerror', (err) => {
    console.log(err.message)
    errors.push(err.message)
  })
  const act = (name, id = '') =>
    p
      .locator('dialog button[data-do="' + name + '"]' + (id ? '[data-id="' + id + '"]' : ''))
      .first()
      .click()
  const shot = async (name) => {
    await p.waitForTimeout(240)
    assert(
      await p.evaluate(() =>
        [...document.querySelectorAll('dialog,.scroll,#chatLog,.offer-panel')].every(
          (x) => x.scrollWidth - x.clientWidth <= 1,
        ),
      ),
    )
    await p.screenshot({ path: 'tmp/studio/' + name + '.jpg', quality: 89 })
  }
  const query = async (message) => {
    const wait = p.waitForResponse((r) => r.url().endsWith('/api/ai/offers'))
    if (typeof message === 'string') {
      await p.fill('#chatForm textarea', message)
      await p.locator('#chatForm button[type=submit]').click()
    } else await message()
    const res = await wait
    const data = await res.json()
    assert(res.ok(), String(data.error?.message))
    await p.waitForSelector('.offer-panel')
    console.log(
      data.query.kinds,
      data.query.city,
      data.query.date,
      Object.entries(data.groups || {}).map(([k, v]) => [k, v.items.length, v.error]),
    )
    return data
  }
  try {
    await p.goto(base + '#guide')
    await p.waitForSelector('#chatForm')
    await shot('offers-start')
    const first = await query('帮我查成都到贵阳的高铁、机票和酒店，住两晚，酒店每晚300以内')
    assert(first.question)
    const combined = await query('明天')
    for (const k of ['train', 'flight', 'hotel'])
      assert(combined.groups[k].items.length, k + ' not returned')
    assert.equal(combined.query.maxPrice, 300)
    assert.equal(combined.query.nights, 2)
    assert((await p.getAttribute('.offer-line a', 'href')).startsWith('https://kyfw.12306.cn/'))
    await shot('offers-rail')
    await act('offerSort', 'time')
    await act('offerTab', 'flight')
    assert((await p.getAttribute('.offer-line a', 'href')).startsWith('https://router.feizhu.com/'))
    await shot('offers-flight')
    await act('offerTab', 'hotel')
    await p
      .waitForFunction(
        () => {
          const picture = document.querySelector('.stay-overview img')
          return !picture || picture.complete
        },
        null,
        { timeout: 2800 },
      )
      .catch(() => {})
    assert((await p.getAttribute('.offer-line a', 'href')).startsWith('https://router.feizhu.com/'))
    await shot('offers-hotel')
    await p.setViewportSize({ width: 1280, height: 880 })
    await shot('offers-wide')
    const follow = await query('只看上午的高铁')
    assert.deepEqual(follow.query.kinds, ['train'])
    assert.equal(follow.query.period, '上午')
    assert(follow.groups.train.items.every((item) => item.depart < '12:00'))
    await p.setViewportSize({ width: 335, height: 740 })
    await act('offerEdit')
    assert(await p.isHidden('[name=nights]'))
    await p.check('[name=hotel]')
    assert(await p.isVisible('[name=nights]'))
    await p.uncheck('[name=hotel]')
    await shot('offers-form')
    assert.equal(await p.inputValue('[name=origin]'), '成都')
    await p.fill('[name=origin]', '上海')
    await p.fill('[name=city]', '杭州')
    const changed = await query(() => p.locator('form[data-do=offerSubmit] [type=submit]').click())
    assert.equal(changed.query.city, '杭州')
    assert(changed.groups.train.items.length)
    assert(changed.groups.train.items.every((i) => /^[GDC]/.test(i.name)))
    await shot('offers-small')
    const back = await query('查返程回上海的车票')
    assert.equal(back.query.origin, '杭州')
    assert.equal(back.query.city, '上海')
    assert(back.question)
    await act('chatNew')
    assert.equal(await p.locator('.offer-panel').count(), 0)
    assert.deepEqual(errors, [])
    console.log('PASS read-only quote search, filters, redirects, mobile and desktop')
  } catch (e) {
    console.log((await p.innerText('dialog')).slice(-310))
    await p.screenshot({ path: 'tmp/studio/offer-error.jpg' })
    throw e
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
