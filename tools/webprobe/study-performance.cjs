// Exercise the real camera tracks and orbit input without exposing a debug API in production.
const { chromium, EXE } = require('./browser-runtime.cjs')
const assert = require('node:assert/strict')
const base = process.env.STUDIO_URL || 'http://127.0.0.1:4173/'
async function run() {
  const browser = await chromium.launch({
    executablePath: EXE,
    args: [
      '--enable-unsafe-swiftshader',
      ...(process.env.ANGLE ? ['--use-angle=' + process.env.ANGLE] : []),
    ],
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 300))
    })
    await page.addInitScript(() => {
      localStorage.guikesong_web_v2 = JSON.stringify({
        settings: { onboarded: true },
        stickers: [],
      })
    })
    await page.route('**/journal/scene/studio.js*', async (route) => {
      const response = await route.fetch()
      const body = (await response.text())
        .replace(
          'function frame(now) {',
          `function frame(now) {
          renderer.info.autoReset=false
          renderer.info.reset()
          const start=performance.now()`,
        )
        .replace(
          /^( +)expose\(scene, cam,.*$/m,
          `$&
          window.stats.push([start, renderer.info.render.calls, renderer.info.render.triangles, performance.now()-start])`,
        )
        .replace(
          /  refresh\(\)\r?\n  resize\(\)/,
          `  window.stats=[]
          window.studio={scene,cam,go,renderer,canvas,ready}
          refresh()
          resize()`,
        )
      assert.ok(body.includes('window.studio=') && body.includes('window.stats.push('))
      await route.fulfill({ response, body })
    })
    await page.goto(base)
    await page.waitForFunction(() => window.studio && document.querySelector('#loading.off'))
    await page.evaluate(() => studio.ready)
    await page.waitForTimeout(900)
    console.log(
      JSON.stringify(
        await page.evaluate(() => {
          const gl = studio.renderer.getContext()
          const debug = gl.getExtension('WEBGL_debug_renderer_info')
          const meshes = {}
          studio.scene.traverse((o) => {
            if (!o.isMesh) return
            const k = o.material.name || (o.userData.lightmapped ? 'baked' : o.geometry.type)
            const r = (meshes[k] ||= [0, 0])
            r[0]++
            r[1] +=
              ((o.count || 1) * (o.geometry.index || o.geometry.attributes.position).count) / 3
          })
          return {
            gpu: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
            size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
            init: stats.length,
            initMs: stats.map((r) => [Math.round(r[0]), Math.round(r[3])]),
            last: stats.at(-1),
            top: Object.entries(meshes)
              .sort((a, b) => b[1][1] - a[1][1])
              .slice(0, 13),
          }
        }),
      ),
    )
    for (const id of ['book', 'desk', 'cabinet', 'mirror', 'wide', 'drag']) {
      const result = await page.evaluate(
        async ({ id, n }) => {
          const frame = () => new Promise((r) => requestAnimationFrame(r))
          stats.length = 0
          const { canvas, go } = studio
          if (id === 'drag') {
            const input = (type, x) =>
              canvas.dispatchEvent(
                new PointerEvent(type, {
                  pointerId: 1,
                  pointerType: 'mouse',
                  isPrimary: true,
                  clientX: x,
                  clientY: 380,
                  button: 0,
                }),
              )
            input('pointerdown', 420)
            for (let i = 1; i <= n; i++) {
              input('pointermove', 420 + (430 * i) / n)
              await frame()
            }
            input('pointerup', 850)
          } else {
            go(id)
            do {
              await frame()
            } while (document.querySelector('#stage').dataset.travelling === 'true')
          }
          await frame()
          const rows = stats.slice()
          const median = (a, f = 0.5) => a.sort((x, y) => x - y)[Math.floor(a.length * f)] ?? null
          const dt = rows.slice(1).map((r, i) => +(r[0] - rows[i][0]).toFixed(1))
          return {
            id,
            frames: rows.length,
            medianMs: median(dt),
            p90: median(dt, 0.9),
            calls: median(rows.map((r) => r[1])),
            tri: median(rows.map((r) => r[2])),
            cpu: median(rows.map((r) => +r[3].toFixed(1))),
          }
        },
        { id, n: Number(process.env.STEPS || 36) },
      )
      console.log(JSON.stringify(result))
      await page.waitForTimeout(450)
    }
    await page.evaluate(() => (stats.length = 0))
    await page.waitForTimeout(500)
    assert.equal(await page.evaluate(() => stats.length), 0, 'Unexpected renders at rest')
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
