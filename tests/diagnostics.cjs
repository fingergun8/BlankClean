// Run from the project root with Playwright available (optionally CHROME_BIN).
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN })
  try {
    const p = await b.newPage({ locale: 'ru-RU', viewport: { width: 935, height: 640 } })
    const issues = []
    p.on('pageerror', (err) => issues.push(err))
    await p.goto(pathToFileURL('ui/index.html').href)
    const click = (sel) => p.locator(sel).click({ timeout: 2600 })
    const count = () => p.locator('#eng-lines tr').count()
    const tab = (view) => click('button[data-view="' + view + '"]')
    const go = () => click('button[data-page=engineering]')
    await go()
    assert.equal(await count(), 44)
    assert.equal(await p.locator('aside').isVisible(), false)
    await p.selectOption('#eng-group', { label: 'Без данных' })
    assert.equal(await count(), 2)
    await tab('actions')
    assert.equal(await count(), 25)
    await p.fill('#eng-search', '2.37')
    assert.equal(await count(), 1)
    await tab('events')
    assert.equal(await count(), 1)
    await tab('props')
    await p.evaluate(() => {
      window.calls = []
      let n = 0
      window.__TAURI__ = {
        core: {
          invoke: async (op, args = {}) => {
            window.calls.push(op + ':' + (args.op || ''))
            if (op === 'pair' || args.op === 'poll')
              return {
                fw: '4.5.8_0045',
                ip: '192.168.10.1',
                rooms: [{ id: 1, name: 'PRIVATE' }],
                status: 9,
                battery: 99,
              }
            if (op === 'diagnose') {
              n++
              if (n === 3) throw 'Ошибка связи'
              return {
                durationMs: 90,
                model: 'xiaomi.vacuum.ov71gl',
                firmware: '4.5.8_0045',
                hardware: 'v2',
                rssi: -47,
                rows: catalog.fields.map(([id]) =>
                  id === '2.66'
                    ? { id, state: 'ok', value: [100027] }
                    : id === '3.3'
                      ? { id, state: 'error', code: -704042011 }
                      : { id, state: 'ok', value: id === '3.1' ? 100 - n : 1 },
                ),
              }
            }
            return null
          },
        },
      }
    })
    await click('#connect')
    await click('[data-tab=local]')
    await click('#recall')
    await p.waitForFunction(() => document.querySelector('#delay').textContent === '90 мс')
    assert.equal(await p.locator('#received').textContent(), '43 / 44')
    assert.equal(await p.locator('#specs dd').last().textContent(), '-47 дБм')
    await click('#read')
    await p.selectOption('#eng-group', { label: 'Изменились' })
    assert.equal(await count(), 1)
    await click('#read')
    assert.match(await p.locator('#measurement').textContent(), /Не удалось/)
    await click('#report')
    const text = await p.inputValue('#reportText')
    assert(!text.includes('PRIVATE') && !text.includes('192.168.') && !text.includes('token'))
    const report = JSON.parse(text)
    assert.equal(report.application, require('../tauri.conf.json').app.windows[0].title)
    assert.equal(report.source, 'device')
    assert.equal(report.rows.length, 44)
    assert.equal(report.lastReadFailed, true)
    assert.equal(report.rows[1].value, 98)
    await click('#exitReport')
    assert.equal(
      await p.evaluate(() => calls.filter((s) => s.startsWith('device:') && s !== 'device:poll').length),
      0,
    )
    await click('[data-page=map]')
    await click('#locate')
    await go()
    await tab('actions')
    await p.selectOption('#eng-group', { label: 'Ответ получен' })
    assert.equal(await count(), 1)
    await click('#connect')
    await click('#disconnect')
    await go()
    await tab('actions')
    await p.selectOption('#eng-group', { label: 'Ответ получен' })
    assert.equal(await count(), 0)
    assert.deepEqual(issues, [])
    console.log('PASS · read-only mode, filters, report, stale snapshot, command history, reset')
  } finally {
    await b.close()
  }
})()
