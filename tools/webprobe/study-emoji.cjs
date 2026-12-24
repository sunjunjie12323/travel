// Run in a clean profile. Inspect the visible ink separately from the selection outline.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
const frame = (p) =>
  p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  )
async function check(p) {
  await frame(p)
  await p.evaluate(() => {
    const c = document.querySelector('#paper-2d')
    window.selectedPage = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  })
  await p.locator('[data-do=finish]').click()
  await frame(p)
  const data = await p.evaluate(() => {
    const c = document.querySelector('#paper-2d')
    const clear = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    const outline = [Infinity, Infinity, 0, 0],
      ink = [Infinity, Infinity, 0, 0]
    function include(a, x, y) {
      a[0] = Math.min(a[0], x)
      a[1] = Math.min(a[1], y)
      a[2] = Math.max(a[2], x)
      a[3] = Math.max(a[3], y)
    }
    for (let y = 195; y < 930; y++)
      for (let x = 65; x < c.width - 65; x++) {
        const i = (y * c.width + x) * 4
        if (Math.abs(clear[i + 1] - window.selectedPage[i + 1]) > 35) include(outline, x, y)
        if (Math.max(...[0, 1, 2].map((k) => Math.abs(clear[i + k] - window.barePage[i + k]))) > 20)
          include(ink, x, y)
      }
    const rect = c.getBoundingClientRect()
    return {
      outline,
      ink,
      center: [
        rect.x + (rect.width * (ink[0] + ink[2] + 1)) / (2 * c.width),
        rect.y + (rect.height * (ink[1] + ink[3] + 1)) / (2 * c.height),
      ],
    }
  })
  const { ink, outline, center } = data
  for (let k = 0; k < 2; k++) {
    assert(ink[k] > outline[k] && ink[k + 2] < outline[k + 2], JSON.stringify(data))
    assert(Math.abs(ink[k] + ink[k + 2] - outline[k] - outline[k + 2]) <= 6, JSON.stringify(data))
  }
  await p.touchscreen.tap(...center)
  await p.waitForSelector('button[data-do=finish]')
  return center
}
;(async () => {
  const b = await chromium.launch({ executablePath: EXE, args: ['--disable-webgl'] })
  try {
    const p = await b.newPage({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    })
    p.setDefaultTimeout(5500)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const click = (a) =>
      p
        .locator('button[data-do="' + a + '"]:visible')
        .first()
        .click()
    await p.goto(base)
    await click('skipIntro')
    // An empty drawing page has the same paper and ruled lines as an edited page.
    await p.evaluate(() => {
      const data = JSON.parse(localStorage.guikesong_web_v2)
      data.strokes[0] = []
      localStorage.guikesong_web_v2 = JSON.stringify(data)
    })
    await p.reload()
    await click('book')
    await p.waitForSelector('#paper-2d:visible')
    await p.locator('button[data-do=turn][data-id="1"]').click()
    await frame(p)
    await p.evaluate(() => {
      const c = document.querySelector('#paper-2d')
      window.barePage = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    })
    await click('tray')
    const count = await p.locator('[data-do=emoji]').count()
    assert(count >= 10)
    for (let i = 0; i < count; i++) {
      if (i) await click('tray')
      const option = p.locator('button[data-do=emoji]').nth(i)
      console.log(await option.textContent())
      await option.click()
      const [x, y] = await check(p)
      if (!i) {
        await p.mouse.move(x, y)
        await p.mouse.down()
        await p.mouse.move(x + 71, y + 93, { steps: 6 })
        await p.mouse.up()
        const moved = await check(p)
        assert(Math.abs(moved[0] - x - 71) < 2 && Math.abs(moved[1] - y - 93) < 2)
        await click('adjust')
        await p.locator('button[data-do=adjust][data-id=rotate]').click()
        await check(p)
        await p.locator('button[data-do=adjust][data-id=scaleUp]').click()
        await check(p)
      }
      await click('detach')
    }
    assert.deepEqual(errors, [])
    console.log('PASS emoji alignment, drag, rotate, scale and touch selection')
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
