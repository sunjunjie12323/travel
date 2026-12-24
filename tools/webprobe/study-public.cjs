// Check the released bookroom in a temporary, empty browser without touching visitor data.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const base = 'https://sunjunjie12323.github.io/travel/'
const live = process.argv.includes('--live')
;(async () => {
  const b = await chromium.launch({ executablePath: EXE, args: ['--enable-unsafe-swiftshader'] })
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      reducedMotion: 'reduce',
      hasTouch: true,
    })
    const fails = []
    p.setDefaultTimeout(60000)
    p.on('pageerror', (e) => fails.push(e.message.slice(0, 200)))
    p.on('requestfailed', (r) => {
      if (!r.failure().errorText.includes('ERR_ABORTED'))
        fails.push(r.failure().errorText + ' ' + new URL(r.url()).pathname)
    })
    p.on('response', (r) => {
      if (r.status() >= 400 && !r.url().endsWith('/session'))
        fails.push(r.status() + ' ' + new URL(r.url()).pathname)
    })
    try {
      await p.goto(base, { waitUntil: 'domcontentloaded' })
      await p.waitForSelector('#loading.off', { state: 'attached' })
      assert(await p.locator('#stage canvas').count())
      console.log('Opened', await p.title())
      await p.goto(base + '#weekend')
      await p.waitForSelector('.out-result')
      await p.locator('[name=budget]').fill('65')
      await p.locator('.out-fix').click()
      assert.equal(await p.locator('#out-route time').count(), 3)
      await p.locator('[data-do=readOuting]').click()
      await p.waitForSelector('#story-proof canvas')
      console.log('Weekend & sample OK')
      await p.goto(base + '#story')
      await p.waitForSelector('#story-grid', { state: 'attached' })
      assert(await p.locator('#story-gpt').isChecked())
      console.log('Story editor OK')
      const feed = p.waitForResponse((r) => r.url().includes('/journal-community/feed?'))
      await p.goto(base + '#community')
      const r = await feed
      assert.equal(r.status(), 200)
      assert.equal((await r.json()).ok, true)
      await p.waitForSelector('.note-card')
      console.log('Community OK', await p.locator('.note-card').count())
      await p.goto(base + '#guide')
      await p.waitForSelector('#chatForm textarea')
      if (live) {
        const reply = p.waitForResponse((r) => r.url().endsWith('/api/ai/travel-chat'), {
          timeout: 110000,
        })
        await p.fill(
          '#chatForm textarea',
          '我在贵阳，想在甲秀楼附近悠闲地走半天，帮我排一下，不用查票。',
        )
        await p.locator('#chatForm button[type=submit]').tap()
        const response = await reply
        const data = await response.json()
        assert.equal(response.status(), 200)
        assert(data.answer)
        console.log('Guide', data.model, data.local, data.answer.slice(0, 36))
      }
      await p.goto(base + '#map')
      await p.waitForSelector('dialog[open]')
      await p.waitForTimeout(1400)
      console.log('Map', await p.locator('dialog h2').innerText())
      console.log(
        'Cache',
        await p.evaluate(async () => (await caches.keys()).filter((k) => k.includes('sulvji'))),
      )
      assert.deepEqual(fails, [])
    } finally {
      if (fails.length) console.log(fails.slice(0, 12))
    }
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
