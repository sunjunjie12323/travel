const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const url = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const live = process.argv.includes('--live')
const dir = 'tmp/studio/'
fs.mkdirSync(dir, { recursive: true })
;(async () => {
  const b = await chromium.launch({ executablePath: EXE, args: ['--enable-unsafe-swiftshader'] })
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    })
    const errors = []
    const requests = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (r) => {
      if (r.url().endsWith('/api/ai/travel-chat')) requests.push(r.postDataJSON())
    })
    p.setDefaultTimeout(12000)
    const click = async (key, index = 0) => {
      const host = (await p.locator('dialog').isVisible()) ? 'dialog ' : ''
      await p
        .locator(host + 'button[data-do="' + key + '"]:visible')
        .nth(index)
        .tap()
    }
    const state = () => p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).itineraries)
    const send = async (message) => {
      await p.fill('#chatForm textarea', message)
      const response = p.waitForResponse((r) => r.url().endsWith('/api/ai/travel-chat'), {
        timeout: 98000,
      })
      await p.locator('#chatForm button[type=submit]').tap()
      const r = await response
      const data = await r.json()
      assert.equal(r.status(), 200, JSON.stringify(data.error))
      console.log('Reply', data.local ? 'local' : 'online/stub', data.answer?.slice(0, 60))
      await p.locator('.chat-thinking').waitFor({ state: 'hidden', timeout: 98000 })
      assert.equal(await p.locator('.chat-error').count(), 0)
      return data
    }
    const shot = async (n) => {
      await p.waitForTimeout(200)
      const bounds = await p.evaluate(() =>
        [...document.querySelectorAll('dialog,.scroll,#chatLog,#chatForm,.route-paper')].map(
          (x) => x.scrollWidth - x.clientWidth,
        ),
      )
      assert.ok(
        bounds.every((n) => n <= 1),
        JSON.stringify(bounds),
      )
      await p.screenshot({ path: dir + 'guide-' + n + '.jpg', quality: 91 })
    }
    if (!live)
      await p.route('**/api/ai/travel-chat', async (r) => {
        const q = r.request().postDataJSON()
        if (q.message === '失败') return r.fulfill({ status: 503, json: { ok: false } })
        if (q.message === '先停一下') return r.abort('timedout')
        const day = (day, time, name) => ({
          day,
          theme: '当地慢游',
          stops: [{ name, time, note: '步行游览' }],
        })
        const plan = q.message.includes('讲讲')
          ? null
          : q.plan
            ? { count: 2, days: [day(2, '14:00', '甲秀楼')] }
            : {
                city: '贵阳',
                title: '贵阳两日游',
                count: 2,
                days: [day(1, '10:00', '天河潭'), day(2, '09:00', '甲秀楼')],
              }
        await r.fulfill({ json: { ok: true, answer: '安排好了。', plan } })
      })
    await p.goto(url)
    await p.waitForSelector('#loading.off', { state: 'attached' })
    await click('skipIntro')
    const guide = p.getByRole('button', { name: 'AI 导游', exact: true })
    await guide.tap()
    await p.getByRole('textbox', { name: '和 AI 导游对话' }).waitFor()
    assert.equal(await p.locator('dialog .guide-art').count(), 0)
    await click('chatTools')
    await click('guideLibrary')
    assert.equal(await p.locator('#panel-title').innerText(), '照片与地点讲解')
    await click('close')
    await guide.tap()
    await p.getByRole('textbox', { name: '和 AI 导游对话' }).waitFor()
    await shot('welcome')
    const first = await send('贵阳玩两天，想看天河潭，吃点当地小吃')
    assert.equal(first.plan.city, '贵阳')
    assert.equal(first.plan.count, 2)
    assert.equal(first.plan.startDate, undefined)
    assert.equal((await state()).length, 0)
    await shot('draft')
    await click('chatEdit')
    await p.fill('input[name=startDate]', '2027-05-01')
    await click('chatAdd')
    await p.locator('#editStops input[placeholder="地点名称"]').last().fill('自选的小店')
    await p.locator('form[data-do=chatApply] [type=submit]').tap()
    const dayOne = await p.innerText('.chat-stops')
    assert.match(dayOne, /自选的小店/)
    const second = await send('第二天下午两点再出门，第一天不要改')
    assert.equal(second.plan.days.length, 1)
    assert.equal(second.plan.days[0].day, 2)
    assert.equal(second.plan.days[0].stops[0].time, '14:00')
    assert.equal(requests[1].history.length, 2)
    assert.equal(requests[1].plan.days[0].stops.at(-1).name, '自选的小店')
    assert.match(await p.innerText('.chat-stops'), /14:00/)
    await click('chatDay', 0)
    assert.equal(await p.innerText('.chat-stops'), dayOne)
    await click('chatSave')
    let trips = await state()
    assert.equal(trips.length, 1)
    assert.equal(trips[0].endDate, '2027-05-02')
    assert.equal(trips[0].days[0].stops.at(-1).name, '自选的小店')
    await click('close')
    await click('trips')
    await click('trip')
    await click('doneStop')
    await click('chatTrip')
    await send('第二天下午两点出发')
    await click('chatSave')
    trips = await state()
    assert.equal(trips.length, 1)
    assert.ok(trips[0].days[0].stops[0].done)
    const info = await send('讲讲甲秀楼的故事')
    assert.equal(info.plan, null)
    assert.deepEqual(await state(), trips)
    await p.setViewportSize({ width: 1280, height: 810 })
    await shot('saved')
    await click('tripMap')
    await p.waitForSelector('#fieldMap')
    await click('chatRoute')
    await p.waitForSelector('#chatForm')
    await click('chatNew')
    assert.equal(await p.locator('.route-paper').count(), 0)
    await p.setViewportSize({ width: 320, height: 670 })
    await shot('small')
    if (!live) {
      await p.fill('#chatForm textarea', '失败')
      await p.locator('#chatForm [type=submit]').tap()
      await p.waitForSelector('.chat-error')
      assert.equal(await p.inputValue('#chatForm textarea'), '失败')
      await send('贵阳两天')
      await click('chatUndo')
      assert.equal(await p.locator('.route-paper').count(), 0)
      await p.route('**/api/ai/travel-chat', async (r) => {
        await new Promise((resolve) => setTimeout(resolve, 500))
        await r.fulfill({ json: { answer: '已过期的内容', plan: null } }).catch(() => {})
      })
      await click('chatExample')
      await click('chatCancel')
      await p.waitForTimeout(600)
      assert.equal(await p.locator('.talk').count(), 0)
      assert.match(await p.inputValue('#chatForm textarea'), /贵阳/)
    }
    assert.deepEqual(errors, [])
    console.log('PASS guide', live ? 'live' : 'fixture')
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
