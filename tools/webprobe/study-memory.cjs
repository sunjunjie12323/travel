const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
;(async () => {
  const browser = await chromium.launch({ executablePath: EXE, args: ['--disable-webgl'] })
  try {
    const p = await browser.newPage({
      viewport: { width: 360, height: 790 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      isMobile: true,
      hasTouch: true,
    })
    p.setDefaultTimeout(7500)
    const prompts = [],
      offers = [],
      errors = []
    let account = 'guest',
      fail = false
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/api/sync/session', (r) =>
      r.fulfill(
        account === 'guest'
          ? { status: 401, json: { ok: false } }
          : { json: { ok: true, user: { id: account } } },
      ),
    )
    await p.route('**/api/ai/offers', (r) => {
      const data = r.request().postDataJSON()
      offers.push(data)
      if (fail) return r.fulfill({ status: 503, json: { ok: false } })
      const query = {
        ...data.query,
        origin: '贵阳',
        city: '北京',
        kinds: ['train', 'hotel'],
        date: '2027-02-03',
        daysCount: 2,
      }
      const g = { restricted: true, unavailable: true, items: [] }
      return r.fulfill({
        json: {
          ok: true,
          query,
          groups: { train: g, hotel: g },
          advice: { ride: null, stay: null, nights: 1, checkin: query.date },
        },
      })
    })
    await p.route('**/api/ai/travel-chat', (r) => {
      const data = r.request().postDataJSON()
      prompts.push(data)
      const plan = {
        count: 2,
        city: '北京',
        days: [
          { day: 1, stops: [] },
          { day: 2, stops: [{ time: '10:00', name: '故宫博物院' }] },
        ],
      }
      return r.fulfill({
        json: {
          ok: true,
          answer: '给第一天留出进城时间。',
          plan: data.advice?.explain ? null : plan,
          model: 'gpt-6.3-astra',
          choice: { transport: '优先直达，避开早班。', stay: '首选前门附近。' },
        },
      })
    })
    const act = async (key) =>
      p
        .locator('dialog [data-do="' + key + '"]')
        .first()
        .tap()
    const send = async (text) => {
      await p.fill('#chatForm textarea', text)
      await p.locator('#chatForm button[type=submit]').tap()
      await p.locator('.chat-thinking').waitFor({ state: 'hidden' })
      assert.equal(await p.locator('.chat-error').count(), 0)
      return p.locator('.talk.assistant p').last().innerText()
    }
    const load = async () => {
      await p.goto(base + '#guide')
      await p.waitForSelector('#chatForm')
    }
    const refresh = async () => {
      await p.goto('about:blank')
      await load()
    }
    const panel = async () => {
      await act('chatTools')
      await act('guideMemory')
      await p.waitForSelector('form[data-do=guideMemorySave]')
    }
    await load()
    assert.match(await send('记住我的身份证，明天去北京玩三天'), /没有保存或转发/)
    const saved = await send(
      '请记住我从贵阳出发，喜欢博物馆，高铁优先，九点后出发，酒店每晚不超过400元，酒店口碑要好',
    )
    assert.match(saved, /贵阳/)
    assert.equal(prompts.length + offers.length, 0)
    await refresh()
    await send('明天去北京玩两天')
    assert.equal(offers[0].query.origin, '贵阳')
    assert.equal(offers[0].query.after, 9)
    assert.equal(offers[0].query.stayStyle, 'rated')
    assert.equal(offers[0].query.fast, true)
    assert.equal(prompts[0].preferences.topic, '博物馆')
    assert.equal(prompts[0].preferences.price, 400)
    assert.equal(prompts[0].history.length, 0)
    assert.match(await p.innerText('.no-quotes'), /前门/)
    assert.match(await p.innerText('.chat-options'), /GPT 6.3/)
    assert.equal(await p.locator('.no-quotes a').count(), 2)
    await send('这次酒店再便宜点')
    assert.equal(prompts[1].advice.explain, true)
    await act('compareQuotes')
    assert.match(await p.inputValue('#chatForm textarea'), /帮我比较以下报价/)
    await send('高铁 450 元和卧铺 320 元，哪个更划算？')
    assert.equal(offers.length, 2)
    assert.match(prompts.at(-1).message, /用户自行提供的报价/)
    await act('chatSave')
    const trip = await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).itineraries[0])
    assert.equal(trip.suggestion.lodging, '首选前门附近。')
    assert.equal(trip.suggestion.ride, null)
    await refresh()
    await panel()
    assert.equal(await p.inputValue('input[name=price]'), '400')
    assert.equal(await p.inputValue('select[name=room]'), '口碑与价格')
    assert(await p.locator('dialog .scroll').evaluate((s) => s.scrollWidth <= s.clientWidth + 1))
    await p.screenshot({ path: 'tmp/studio/guide-memory.jpg', quality: 90 })
    await p.locator('select[name=status]').selectOption({ label: '关闭' })
    await p.locator('[data-do=guideMemorySave] button[type=submit]').tap()
    await p.waitForSelector('[data-do=guideMemory]')
    await act('back')
    assert.match(await send('你还记得我喜欢什么吗'), /未启用/)
    await send('明天去北京玩两天')
    assert.equal(prompts.at(-1).preferences.topic, undefined)
    assert.equal(prompts.at(-1).history.length, 0)
    account = 'another'
    await refresh()
    assert.match(await send('你还记得我的旅行偏好吗'), /还没有/)
    account = 'guest'
    await panel()
    await act('guideMemoryClear')
    await act('accept')
    await p.waitForSelector('form[data-do=guideMemorySave]')
    assert.equal(await p.inputValue('input[name=price]'), '')
    await refresh()
    fail = true
    assert.match(await send('明天去北京玩两天'), /查价服务暂不可用/)
    assert.equal(await p.locator('.route-paper').count(), 1)
    assert.deepEqual(errors, [])
    console.log(
      'PASS explicit memory, refresh, adjustments, disable, account separation, clear and price service failure',
    )
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
