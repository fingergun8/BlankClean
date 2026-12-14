const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')

;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    for (const locale of ['ru-RU', 'en-US']) {
      const ru = locale === 'ru-RU'
      const p = await b.newPage({
        locale,
        viewport: ru ? { width: 1200, height: 800 } : { width: 935, height: 640 },
      })
      p.setDefaultTimeout(5200)
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      const click = (s) => p.locator(s).first().click()
      const shot = async (name) => {
        if (!process.env.BLANKCLEAN_PREVIEWS) return
        await p.waitForTimeout(180)
        await p.screenshot({
          path: process.env.BLANKCLEAN_PREVIEWS + '/plan-' + locale + '-' + name + '.png',
        })
      }
      const saved = () =>
        p.evaluate(() => Object.values(JSON.parse(localStorage['bc.layout.demo'] || '{}'))[0] || [])
      const open = async () => {
        await click('[data-page=map]')
        await p.locator('#arena canvas').waitFor()
        await click('#visual')
        await click('#place')
        await p.locator('#labTools').waitFor()
      }
      await p.goto(pathToFileURL('ui/index.html').href)
      if (!ru) await click('#theme')
      await open()
      const canvas = p.locator('#labCanvas')
      const box = await canvas.boundingBox()
      const region = await p.locator('#labCanvasBox').boundingBox()
      assert(Math.abs(box.width - region.width) < 1 && Math.abs(box.height - region.height) < 1)
      const at = (x, y) => [box.x + x * box.width, box.y + y * box.height]
      const place = async (kind, x, y) => {
        await click('[data-furn=' + kind + ']')
        await p.mouse.click(...at(x, y))
      }
      const drag = async (from, to) => {
        await p.mouse.move(...from)
        await p.mouse.down()
        await p.mouse.move(...to, { steps: 8 })
        await p.mouse.up()
      }
      const start = await p.locator('[data-furn=sofa]').boundingBox()
      const from = [start.x + start.width / 2, start.y + start.height / 2]
      await drag(from, [box.x + box.width + 6, box.y + 13])
      assert.equal((await saved()).length, 0)
      await drag(from, at(0.32, 0.23))
      assert.equal((await saved())[0].kind, 'sofa')
      await p.fill('#planWidth', '238')
      await p.press('#planWidth', 'Enter')
      assert.equal((await saved())[0].w, 2380)
      await click('#turnItem')
      await click('#turnItem')
      assert.equal((await saved())[0].flip, true)
      await click('#planUndo')
      assert.equal((await saved())[0].turn, true)
      await click('#planRedo')
      assert.equal((await saved())[0].flip, true)
      await p.keyboard.press('Control+z')
      await p.keyboard.press('Control+z')
      assert.equal((await saved())[0].turn, undefined)
      const initial = (await saved())[0]
      await drag(at(0.32, 0.23), at(0.3, 0.18))
      assert((await saved())[0].y < initial.y)
      await click('#cloneItem')
      assert.equal((await saved()).length, 2)
      await p.keyboard.press('Delete')
      assert.equal((await saved()).length, 1)
      await place('bed', 0.7, 0.26)
      await place('plant', 0.18, 0.44)
      await place('table', 0.32, 0.42)
      await click('#addPin')
      await p.mouse.click(...at(0.32, 0.56))
      const rows = await saved()
      assert.deepEqual(
        rows.map((a) => a.kind),
        ['sofa', 'bed', 'plant', 'table', 'pin'],
      )
      await p.mouse.click(...at(0.3, 0.18))
      await shot('selected')
      assert(await p.locator('#labSidebar').evaluate((e) => e.scrollHeight <= e.clientHeight + 1))
      const pieces = await p.evaluate(() => {
        const shapes = []
        coverageUI.decorate(atlas.floorPlan, {
          u: 1,
          cub: (...args) => shapes.push(['cub', ...args]),
          cylinder: (...args) => shapes.push(['cylinder', ...args]),
        })
        return shapes
      })
      assert.equal(pieces[0][3], 2380 / 16)
      assert.equal(pieces.filter(([type]) => type === 'cylinder').length, 2)
      assert(pieces.filter(([type]) => type === 'cylinder').every((args) => args.length <= 7))
      assert(await p.locator('#planWidth').isVisible())
      assert.equal(await p.inputValue('#planWidth'), '238')
      if (!ru) assert.doesNotMatch(await p.innerText('#lab'), /[а-яё]/i)
      assert(await p.locator('#lab').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
      await click('#planPlus')
      assert.equal(await p.textContent('#planZoom'), '125%')
      await drag(at(0.55, 0.65), at(0.48, 0.72))
      await click('#planFit')
      assert.deepEqual(await saved(), rows)
      await click('[data-lab=heat]')
      assert(await p.locator('#labTools').isHidden())
      await click('[data-lab=edit]')
      await click('[data-furn=bed]')
      await p.keyboard.press('Escape')
      assert(await p.locator('#lab').isVisible())
      await p.keyboard.press('Escape')
      await p.locator('#lab').waitFor({ state: 'hidden' })
      await p.waitForTimeout(300)
      await p.reload()
      await open()
      assert.deepEqual(await saved(), rows)
      await click('#clearItems')
      await click('#doAction')
      await p.waitForFunction(() => $('#planCount').textContent.endsWith(' 0'))
      assert.deepEqual(await saved(), [])
      await click('#planUndo')
      assert.deepEqual(await saved(), rows)
      assert.deepEqual(errors, [])
      console.log(
        'PASS',
        locale,
        'drag, cancel, size, rotation, undo/redo, pins, zoom, persistence, 3D and clear',
      )
      await p.close()
    }
  } finally {
    await b.close()
  }
})()
