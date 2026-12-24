// Exercise the feed with no writes to the live service.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
;(async () => {
  fs.mkdirSync('tmp/studio', { recursive: true })
  const b = await chromium.launch({ executablePath: EXE, args: ['--disable-webgl'] })
  const errors = []
  const p = await b.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  p.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  p.setDefaultTimeout(5500)
  const btn = (a, id) =>
    p
      .locator(
        'dialog button[data-do="' + a + '"]' + (id ? '[data-id="' + id + '"]' : '') + ':visible',
      )
      .first()
  const click = (a, id) => btn(a, id).click()
  const check = async (name) => {
    await p.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        [...document.querySelectorAll('dialog img')]
          .filter((i) => i.getBoundingClientRect().top < innerHeight)
          .map((i) => i.decode().catch(() => null)),
      )
    })
    await p.screenshot({ path: 'tmp/studio/' + name + '.jpg', quality: 90 })
    const overflow = await p.evaluate(() =>
      [...document.querySelectorAll('dialog,.scroll')].map((n) => n.scrollWidth - n.clientWidth),
    )
    assert(
      overflow.every((n) => n <= 1),
      name + ' overflow ' + overflow,
    )
  }
  try {
    await p.goto(base + '#community')
    await p.waitForSelector('.note-card')
    await check('feed-mobile')
    for (const [width, height] of [
      [320, 675],
      [768, 942],
      [1360, 900],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForFunction(() => document.querySelector('.note-card').offsetWidth < 300)
      await p.waitForTimeout(180)
      await check('feed-' + width)
    }
    await click('readStory', 'note-miao')
    await p.waitForSelector('.note-words')
    await check('detail-desktop')
    await click('photoStep', '1')
    await p.waitForFunction(() =>
      document.querySelector('.gallery-count').textContent.startsWith('2'),
    )
    await click('enlargeNote', '1')
    await p.waitForSelector('dialog.note-lightbox')
    await click('back')
    await p.waitForSelector('.note-words')
    await p.setViewportSize({ width: 390, height: 844 })
    await check('detail-mobile')
    await click('noteFollow')
    await click('like')
    await click('saveNotePost')
    await click('noteProfile')
    await p.waitForSelector('.note-profile')
    await check('feed-profile')
    await click('back')
    await p.waitForSelector('.note-detail .note-follow.active')
    await click('back')
    await click('feedTab', 'following')
    await p.waitForSelector('.note-card')
    assert.equal(await p.locator('.note-card').count(), 4)
    await click('feedTab', 'saved')
    await p.waitForSelector('.note-card')
    assert.equal(await p.locator('.note-card').count(), 1)
    await click('feedTab')
    await p.fill('input[name=q]', '重庆')
    await p.press('input[name=q]', 'Enter')
    await p.waitForSelector('.search-tag')
    assert.equal(await p.locator('.note-card').count(), 1)
    await click('clearFeed')
    await p.waitForSelector('.note-grid')
    await p.locator('.scroll').evaluate((n) => (n.scrollTop = 425))
    await p.locator('.note-card [data-do=readStory]').nth(5).click()
    await p.waitForSelector('.note-words')
    await click('back')
    await p.waitForSelector('.note-card')
    assert(Math.abs((await p.locator('.scroll').evaluate((n) => n.scrollTop)) - 425) < 3)
    await click('publish')
    await p.setInputFiles('#noteFiles', ['web/assets/mem_01.jpg', 'web/assets/mem_04.jpg'])
    await p.waitForSelector('.note-order img')
    await p.locator('.note-order img').nth(1).click()
    await p.fill('[name=title]', '一路向山')
    await p.fill('[name=place]', '贵州')
    await click('insertTag')
    await check('note-editor')
    await click('close')
    await p.reload()
    await p.locator('button[data-do=skipIntro]').click()
    await p.locator('button[data-do=community]').click()
    await click('publish')
    await p.waitForSelector('#noteFiles', { state: 'attached' })
    assert.equal(await p.locator('.note-order img').count(), 2)
    assert.equal(await p.inputValue('[name=title]'), '一路向山')
    await p.locator('dialog form [type=submit]').click()
    await p.waitForSelector('.note-preview')
    await check('note-preview')
    await click('back')
    await click('discard')
    await click('accept')
    assert.equal(await p.locator('.note-order img').count(), 0)
    assert.deepEqual(errors, [])
    console.log(
      'PASS feed, reader, guest favorites and subscriptions, device drafts, responsive layout',
    )
  } catch (e) {
    await p.screenshot({ path: 'tmp/studio/feed-error.jpg' })
    throw e
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
