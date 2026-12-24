require('node:fs').mkdirSync('tmp/studio', { recursive: true })
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
;(async () => {
  const b = await chromium.launch({
    executablePath: EXE,
    args: [
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  })
  try {
    const p = await b.newPage({
      viewport: { width: 1260, height: 800 },
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(7500)
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log('ERR', e.message, e.stack)
    })
    p.on('console', (e) => {
      if (e.type() !== 'debug') console.log(e.text().slice(0, 160))
    })
    p.on('response', (r) => {
      if (r.status() > 399 && r.status() !== 401) console.log(r.status(), r.url().slice(0, 120))
    })
    assert.equal(
      process.env.ISOLATED_PORT,
      '4194',
      'Run with a disposable sync database and ISOLATED_PORT=4194',
    )
    await p.goto('http://127.0.0.1:4194/index.html')
    const $ = (s) => p.locator(s).first()
    const click = async (a, n = 0) => {
      console.log(a)
      const panel = await $('dialog').isVisible()
      await p
        .locator((panel ? 'dialog ' : '') + 'button[data-do="' + a + '"]:visible')
        .nth(n)
        .click()
    }
    const shot = async (s) => {
      await p.waitForTimeout(400)
      await p.screenshot({ path: 'tmp/studio/' + s + '.jpg', quality: 90 })
    }
    const fill = (name, v) => p.fill('[name="' + name + '"]', v)
    const submit = () => p.locator('dialog form button[type=submit]').click()
    try {
      await click('skipIntro')
      await click('settings')
      await click('account')
      await click('showRegister')
      const username = 'qa' + Date.now(),
        password = String(Date.now()) + 'QaLocal'
      await fill('name', username)
      await fill('password', password)
      await submit()
      await p.waitForSelector('[data-do=push]')
      await click('close')
      await click('trips')
      await click('editTrip')
      await fill('city', '贵州')
      await submit()
      await click('stop')
      await fill('name', '西江苗寨')
      await submit()
      await click('doneStop')
      await click('checklist')
      await fill('text', '相机')
      await submit()
      await click('toggleTask')
      await click('back')
      await click('expenses')
      await fill('amount', '15')
      await fill('text', '咖啡')
      await submit()
      await click('toggleTask')
      await click('back')
      await click('summary')
      await click('back')
      await shot('trip')
      await click('collab')
      await click('createCloud')
      await click('invite')
      await p.getByText('同行邀请码').waitFor()
      await click('close')
      await click('guide')
      await click('chatTools')
      await click('demoPlan')
      await shot('demo')
      await click('adopt')
      await click('close')
      await click('guide')
      await click('chatTools')
      await click('guideLibrary')
      await click('demoGuide')
      await click('version', 1)
      await shot('gu')
      await click('close')
      await click('album')
      await click('write')
      await fill('text', '第一段文字')
      await submit()
      await p.locator('dialog').waitFor({ state: 'hidden' })
      await click('finish')
      await click('desk')
      await click('settings')
      await click('account')
      await click('push')
      await click('accept')
      await click('pull')
      await click('accept')
      await p.waitForSelector('[data-do=push]')
      await click('logout')
      await fill('name', username)
      await fill('password', password)
      await submit()
      await p.waitForSelector('[data-do=cloudFirst]')
      await click('close')
      await click('settings')
      await click('account')
      await click('automatic')
      await click('accept')
      await p.waitForSelector('[data-do=push]')
      await click('close')
      const synced = p.waitForResponse(
        (r) => r.url().endsWith('/api/sync/snapshot') && r.request().method() === 'POST',
      )
      await p.evaluate(async () => {
        const { db, save } = await import('./journal/state.js')
        db.stickers[0].privateOnly = true
        save()
      })
      const req = await synced
      assert.equal(req.status(), 200)
      assert.equal(req.request().postDataJSON().snapshot.stickers.length, 0)
      await click('settings')
      await click('account')
      await click('automatic')
      await click('close')
      await click('camera')
      await click('mode')
      await click('snap')
      await click('useFrame')
      await fill('title', '拍照测试')
      await submit()
      await p.locator('dialog').waitFor({ state: 'hidden' })
      await click('finish')
      await click('desk')
      await click('camera')
      await $('dialog [data-id=live]').click()
      await click('snap')
      await click('useFrame')
      await fill('title', 'Live 视频测试')
      await submit()
      await p.locator('dialog').waitFor({ state: 'hidden' })
      await click('finish')
      await click('desk')
      await click('album')
      await click('memory')
      await click('frame')
      await click('choose')
      await click('remove')
      await click('accept')
      await click('settings')
      await click('trash')
      await click('revive')
      await click('accept')
      await click('close')
      await click('settings')
      await click('backup')
      const download = p.waitForEvent('download')
      await click('accept')
      const file = await (await download).path()
      const data = JSON.parse(require('fs').readFileSync(file, 'utf8'))
      assert.equal(data.stickers.length, 3)
      assert.equal(data.itineraries.length, 2)
      assert(Object.values(data.media).some((m) => m.video?.startsWith('data:video/')))
      assert.deepEqual(errors, [])
      console.log('PASS')
    } catch (e) {
      await shot('errfull')
      console.error(await p.locator('dialog').innerText())
      throw e
    }
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
