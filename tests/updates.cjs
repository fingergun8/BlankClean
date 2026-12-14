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
        viewport: { width: 935, height: 640 },
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
      })
      const errors = []
      p.on('pageerror', (e) => {
        errors.push(e.message)
        console.log(e.message)
      })
      p.setDefaultTimeout(5000)
      await p.clock.install({ time: new Date('2026-12-13T10:00:00Z') })
      await p.addInitScript(() => {
        window.ops = []
        window.offer = { version: '1.5.0', notes: '', size: 33312000, ready: false }
        window.handlers = {}
        window.__TAURI__ = {
          app: { getVersion: async () => '1.4.3' },
          event: {
            listen: async (name, handler) => {
              handlers[name] = handler
              return () => {}
            },
          },
          core: {
            invoke: async (op, args = {}) => {
              if (op === 'discover') return []
              if (op === 'pair') throw 'Нет сохранённого подключения.'
              if (op === 'cloud_privacy') {
                if (args.blocked != null) sessionStorage.blocked = String(args.blocked)
                return { blocked: sessionStorage.blocked === 'true', login: 0, maps: 0 }
              }
              if (!op.endsWith('_update')) return
              ops.push([op, args.version])
              if (op === 'check_update') {
                if (window.failCheck) throw 'network'
                return offer ? { ...offer } : null
              }
              if (op === 'install_update' && offer.manualRpm) {
                if (window.saveFails) throw 'save'
                return 'BlankClean-1.5.2-1.rpm'
              }
              if (op === 'download_update') {
                handlers['update-progress']({ payload: 50 })
                if (window.bad) throw 'signature'
                if (window.hold) await new Promise((r) => (window.finish = r))
              }
            },
          },
        }
      })
      const click = (sel) => p.locator(sel).click()
      const shot = async (n) => {
        await p.waitForTimeout(210)
        if (process.env.BLANKCLEAN_PREVIEWS)
          await p.screenshot({
            path: process.env.BLANKCLEAN_PREVIEWS + '/update-' + n + '-' + locale + '.png',
          })
      }
      const elapsed = async (ms) => p.clock.fastForward(ms)
      const count = async (kind) => p.evaluate((k) => ops.filter(([op]) => op === k + '_update').length, kind)
      await p.goto(pathToFileURL('ui/index.html').href)
      await p.evaluate(
        (ru) =>
          (offer.notes = ru
            ? 'Новые настройки карты и улучшения подключения.\nОбновлена диагностика робота.'
            : 'Map settings and connection improvements.\nImproved robot diagnostics.'),
        ru,
      )
      if (ru) await click('#theme')
      // Navigating through unrelated settings must not consume an unseen update.
      await click('#mac')
      await elapsed(3000)
      assert(await p.locator('#updateAlert').isHidden())
      await p.keyboard.press('Escape')
      await p.waitForSelector('#updateAlert')
      await p.evaluate(() => {
        mapBusy = true
        updateUI.stateChanged()
      })
      assert(await p.locator('#updateAlert').isHidden())
      await p.evaluate(() => {
        mapBusy = false
        updateUI.stateChanged()
      })
      await p.waitForSelector('#updateAlert')
      assert.equal(await count('check'), 1)
      assert.equal(await count('download'), 0)
      await shot('alert')
      await click('#reviewUpdate')
      await p.waitForSelector('#updatesPane')
      assert.match(await p.textContent('#scheduleHint'), ru ? /каждые 30 минут/ : /every 30 minutes/)
      assert.equal(await p.textContent('#nextVersion'), 'BlankClean 1.5.0')
      await shot('ready')
      assert(await p.locator('#macPanel').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
      await click('#updateLater')
      await p.keyboard.press('Escape')
      const minute = 60 * 1000
      await elapsed(29 * minute)
      assert.equal(await count('check'), 1)
      await elapsed(minute + 1000)
      assert.equal(await count('check'), 2)
      assert(await p.locator('#updateAlert').isHidden())
      // Sleeping through multiple intervals should trigger one catch-up check.
      await elapsed(23 * 60 * minute)
      await p.evaluate(() => {
        updateUI.wake()
        document.dispatchEvent(new Event('visibilitychange'))
      })
      assert.equal(await count('check'), 3)
      assert(await p.locator('#updateAlert').isHidden())
      await elapsed(30 * minute + 1000)
      await p.waitForSelector('#updateAlert')
      assert.equal(await count('check'), 4)
      await click('#hideUpdate')
      await p.evaluate(() => updateUI.stateChanged())
      assert(await p.locator('#updateAlert').isHidden())
      await click('#mac')
      await click('#checkUpdate')
      await click('#applyUpdate')
      await click('#cancelAction')
      assert.equal(await count('download'), 0)
      await p.evaluate(() => (window.bad = true))
      await click('#applyUpdate')
      await click('#doAction')
      assert.equal(await count('install'), 0)
      await p.waitForFunction(() => /подпись|signature/i.test($('#updateReport').textContent))
      await p.evaluate(() => {
        window.bad = false
        window.hold = true
      })
      await click('#checkUpdate')
      await click('#applyUpdate')
      await click('#doAction')
      await p.waitForFunction(() => window.finish && $('#downloadProgress').value === 50)
      await shot('loading')
      await p.evaluate(() => {
        window.hold = false
        busy = true
        finish()
      })
      await p.waitForFunction(() => $('#downloadProgress').hidden)
      assert.equal(await count('install'), 0)
      await p.evaluate(() => {
        busy = false
        update()
      })
      await click('#privacyTab')
      await click('#localOnly')
      await click('#updatesTab')
      assert(await p.locator('#checkUpdate').isDisabled())
      const calls = await count('check')
      await elapsed(30 * minute + 1000)
      assert.equal(await count('check'), calls)
      await p.reload()
      await elapsed(3000)
      assert.equal(await count('check'), 0)
      await click('#mac')
      await click('#privacyTab')
      await click('#localOnly')
      await click('#updatesTab')
      await p.evaluate(() => (window.failCheck = true))
      await click('#checkUpdate')
      assert.match(await p.innerText('#updateReport'), /нет ответа|did not respond/i)
      await p.evaluate(() => {
        window.failCheck = false
        window.offer = null
        window.dispatchEvent(new Event('online'))
      })
      await p.waitForFunction(() => $('#updateReport small').textContent.length > 0)
      await shot('current')
      await click('#autoUpdate')
      const before = await count('check')
      await elapsed(30 * minute + 1000)
      assert.equal(await count('check'), before)
      await p.reload()
      await elapsed(3000)
      assert.equal(await count('check'), 0)
      await click('#mac')
      await click('#updatesTab')
      await click('#autoUpdate')
      await click('#prefetchUpdate')
      await p.waitForFunction(() => ops.some(([op]) => op === 'download_update'))
      assert.equal(await count('install'), 0)
      await click('#applyUpdate')
      await click('#doAction')
      await p.waitForFunction(() => ops.some(([op]) => op === 'install_update'))
      assert.equal(await count('install'), 1)
      assert(await p.locator('#rpmGuide').isHidden())
      await p.reload()
      await p.evaluate(() => {
        window.offer = { version: '1.5.2', size: 33312000, manualRpm: true }
        window.saveFails = true
      })
      await elapsed(3000)
      await p.waitForSelector('#updateAlert')
      await click('#reviewUpdate')
      assert.match(await p.innerText('#applyUpdate'), /RPM/)
      await click('#applyUpdate')
      assert.match(await p.innerText('#confirmBody'), /DNF/)
      await click('#doAction')
      await p.waitForFunction(() => /сохранить RPM|save the RPM/i.test($('#updateReport').textContent))
      assert(await p.locator('#rpmGuide code').isHidden())
      await p.evaluate(() => {
        window.saveFails = false
      })
      await click('#applyUpdate')
      await click('#doAction')
      await p.waitForSelector('#rpmGuide code')
      assert.equal(await p.innerText('#rpmGuide code'), 'sudo dnf install ./BlankClean-1.5.2-1.rpm')
      assert(await p.locator('#applyUpdate').isHidden())
      assert(await p.locator('#macPanel .dismiss').isEnabled())
      await shot('rpm')
      await p.evaluate(() => {
        document.execCommand = (cmd) => {
          if (cmd === 'copy') window.copiedRpm = getSelection().toString()
          return true
        }
      })
      await click('#copyRpm')
      assert.equal(await p.evaluate(() => window.copiedRpm), 'sudo dnf install ./BlankClean-1.5.2-1.rpm')
      const downloads = await count('download')
      await elapsed(30 * minute + 1000)
      assert(await p.locator('#rpmGuide code').isVisible())
      assert.equal(await count('download'), downloads)
      assert.equal(await count('install'), 2)
      assert.deepEqual(errors, [])
      console.log(
        'PASS',
        locale,
        'launch, 30 min, wake, tomorrow, approval, bad signature, busy, offline, retry, opt-in, restart and manual RPM',
      )
      await p.close()
    }
  } finally {
    await b.close()
  }
})()
