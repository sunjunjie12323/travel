// Live acceptance check using only the bundled example illustrations, never a visitor's album.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = 'tmp/studio/'
const local = process.argv.includes('--local')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
;(async () => {
  fs.mkdirSync(path, { recursive: true })
  const b = await chromium.launch({ executablePath: EXE, args: ['--disable-webgl'] })
  try {
    const p = await b.newPage({
      viewport: { width: 412, height: 890 },
      reducedMotion: 'reduce',
      hasTouch: true,
      serviceWorkers: 'block',
    })
    p.setDefaultTimeout(16000)
    const errors = [],
      calls = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('request', (req) => {
      if (req.url().endsWith('/api/ai/storybook') && req.method() === 'POST') {
        const data = req.postDataJSON()
        if (data.stage === 'edition')
          calls.push({
            optIn: data.shareThumbnails,
            images: data.thumbnails?.length || 0,
            n: data.scenes.length,
          })
      }
    })
    const act = (key) =>
      p
        .locator('[data-do="' + key + '"]:visible')
        .first()
        .click()
    await p.addInitScript(() => {
      localStorage.guikesong_web_v2 = JSON.stringify({
        settings: { onboarded: true },
        stickers: [],
      })
    })
    await p.goto(base)
    await p.waitForSelector('#loading.off', { state: 'attached' })
    if (!(await p.locator('[data-do=makeStory]:visible').count())) await act('album')
    await act('makeStory')
    const photos = local ? ['mem_04'] : ['mem_02', 'mem_04', 'mem_06', 'sc_miao_night']
    await p.locator('#story-files').setInputFiles(photos.map((n) => 'web/assets/' + n + '.jpg'))
    await p.waitForSelector('#story-order b')
    await p
      .locator('[name=story-note]')
      .fill(
        local
          ? '给水写一句简短的信。'
          : '写给未来的我。让目光追着一个小细节翻页，像一首轻快的童诗。短句，留白。',
      )
    if (!local) await p.locator('#story-vision').check()
    await act('generateStory')
    if (!local) {
      assert.equal(calls.length, 0)
      assert.match(await p.locator('dialog').innerText(), /724codes/)
      await act('accept')
    }
    await p.waitForSelector('#story-proof canvas,[data-do=storyRetry]', { timeout: 300000 })
    if (await p.locator('[data-do=storyRetry]').count())
      throw Error(await p.locator('dialog').innerText())
    assert.deepEqual(calls, [
      { optIn: local ? undefined : true, images: local ? 0 : 4, n: photos.length },
    ])
    await act('storyPeek')
    await p.waitForSelector('.read-leaf canvas')
    await act('leafNext')
    await p.waitForSelector('.read-leaf canvas')
    await act('back')
    await p.waitForSelector('#story-proof canvas')
    await act('saveStory')
    await p.waitForSelector('dialog', { state: 'hidden' })
    const book = await p.evaluate(() => JSON.parse(localStorage.guikesong_web_v2).storybooks[0])
    assert.equal(book.model, 'gpt-6.3-astra')
    assert.equal(book.pages.length, photos.length)
    assert(!JSON.stringify(book).includes('data:image'))
    console.log(
      book.title,
      book.pages.map((p) => [p.heading, p.layout.text, p.layout.edge, p.story]),
    )
    if (!local) assert(new Set(book.pages.map((p) => p.layout.text + p.layout.edge)).size >= 2)
    await act('storyZoom')
    for (let i = 0; i < 3; i++) await act('leafNext')
    await p.waitForSelector('.read-leaf canvas')
    await p.screenshot({ path: path + 'read-' + (local ? 'local' : 'gpt') + '.jpg', quality: 94 })
    await act('close')
    await act('sendStory')
    const pending = p.waitForEvent('download')
    await act('storyDownload')
    const target = path + (local ? 'local-read' : 'gpt-edition') + '.pdf'
    await (await pending).saveAs(target)
    const pdf = fs.readFileSync(target).toString('latin1')
    assert(pdf.includes('/Count ' + (2 + 2 * photos.length) + ' '))
    assert.deepEqual(errors, [])
    console.log('PASS', target)
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
