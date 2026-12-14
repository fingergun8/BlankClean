const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')

;(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    for (const [provider, model, prefix, basic] of [
      [null, 'xiaomi.vacuum.ov71gl', 'ac'],
      ['dreamehome', 'dreame.vacuum.r502ka', 'dh'],
      ['roborock', 'roborock.vacuum.a15', 'rr'],
      ['movahome', 'mova.vacuum.r2475a', 'mv'],
      ['trouver', 'trouver.vacuum.r2475r', 'tr'],
      ['eufy', 'T2351', 'eu', true],
      ['ecovacs', 'rvo6ev', 'ec', true],
      ['tuya', 'testproduct', 'ty', true],
    ]) {
      const ru = !provider || provider === 'dreamehome' || provider === 'ecovacs'
      const p = await b.newPage({
        locale: ru ? 'ru-RU' : 'en-US',
        viewport: { width: 1120, height: 735 },
        deviceScaleFactor: process.env.BLANKCLEAN_PREVIEWS ? 2 : 1,
      })
      p.setDefaultTimeout(7500)
      const errors = []
      p.on('pageerror', (err) => errors.push(err.message))
      await p.addInitScript(
        ({ provider, model, prefix, basic }) => {
          const robot = {
            unit: provider ? prefix + '0123456789abcdef' : 'ac000002',
            model,
            provider,
            status: 9,
            battery: 98,
            faults: [],
            rooms: basic ? [] : [{ id: 10, name: 'Studio' }],
            ...(basic
              ? { commands: ['start', 'pause', 'home'], reported: ['status', 'battery', 'faults'] }
              : {
                  brush: 84,
                  side: 67,
                  filter: 38,
                  mop: 62,
                  time: 160,
                  area: 420,
                  fan: 1,
                  mode: 1,
                  water: 1,
                }),
            ...(!provider ? { ip: '192.168.10.8', volume: 54, route: 2, boost: 1 } : {}),
            ...(provider === 'roborock'
              ? { station: ['dust'], lifetime: { count: 8, area: 502, seconds: 6384 } }
              : {}),
          }
          window.commands = []
          window.__TAURI__ = {
            event: { listen: async () => {} },
            core: {
              invoke: async (method, args = {}) => {
                if (method === 'pair' || args.op === 'poll') return structuredClone(robot)
                if (method === 'deerma_tool' || method === 'device') commands.push([method, args.op])
                if (method === 'discover') return []
              },
            },
          }
        },
        { provider, model, prefix, basic },
      )
      const click = (s) => p.locator(s).first().click()
      await p.goto(pathToFileURL('ui/index.html').href)
      await p.waitForFunction(() => !demo && online && !authBusy)
      if (provider === 'dreamehome') await click('#theme')
      await click('#advanced')
      if (!basic) await click('[data-pane=robotService]')
      await p.waitForSelector('[data-service=status][aria-current]')
      assert.equal(await p.locator('.servicePreview canvas, .servicePreview img').count(), 1)
      assert.equal(
        await p.locator('[data-service=bit], [data-service=schedule], [data-service=quiet]').count(),
        0,
      )
      assert.equal(await p.locator('#robotService svg:empty').count(), 0)
      assert.equal(await p.locator('[data-service=maps]').count(), basic ? 0 : 1)
      if (!ru) assert.doesNotMatch(await p.textContent('#robotService'), /[а-яё]/i)
      if (basic) {
        assert.equal(await p.locator('#advancedTabs button:visible').count(), 1)
        assert.equal(await p.locator('.servicePage progress').count(), 0)
      }
      if (
        process.env.BLANKCLEAN_PREVIEWS &&
        (!provider || provider === 'dreamehome' || provider === 'tuya')
      ) {
        await p.waitForTimeout(380)
        await p.screenshot({ path: process.env.BLANKCLEAN_PREVIEWS + '/' + (provider || 'xiaomi') + '.png' })
      }
      await p.evaluate(() => {
        data.battery = 79
        data.filter = 0
        update()
      })
      assert.match(await p.innerText('.serviceStatus'), /79%/)
      if (!provider || provider === 'dreamehome')
        assert.equal(await p.getAttribute('[data-service=filter] progress', 'value'), '0')
      await click('[data-service=connection]')
      assert.equal(await p.locator('.servicePreview canvas').count(), 0)
      assert(
        (await p.innerText('.servicePage:visible')).includes(
          await p.evaluate(() => (isAccount(profile().kind) ? vendorName(profile().kind) : 'Wi-Fi')),
        ),
      )
      assert.match(
        await p.innerText('.servicePage:visible'),
        provider ? /из другой сети|another network/ : /VPN/,
      )
      if (provider === 'roborock') {
        await p.evaluate(() => {
          data.local = true
          update()
        })
        assert.match(await p.innerText('.servicePage:visible'), /Home network and cloud/)
      }
      if (!provider && process.env.BLANKCLEAN_PREVIEWS) {
        await p.waitForTimeout(300)
        await p.screenshot({ path: process.env.BLANKCLEAN_PREVIEWS + '/network-xiaomi.png' })
      }
      await click('[data-service=diagnostics]')
      assert.equal(await p.locator('.servicePage:visible .serviceLink').count(), provider ? 1 : 2)
      if (!provider) {
        await click('[data-service=device]')
        await click('.servicePage:visible .serviceLink')
        assert(await p.locator('#set-volume').isVisible())
        await click('[data-pane=robotService]')
        await click('[data-service=maps]')
        assert.match(await p.innerText('.servicePage:visible'), /Studio/)
        await click('.servicePage:visible .serviceLink')
        await p.waitForFunction(() => current === 'map' && !$('#advancedPanel').open)
      } else if (provider === 'roborock') {
        await click('[data-service=dock]')
        await click('.servicePage:visible .serviceLink')
        await p.waitForSelector('#stationPanel[open]')
      } else if (provider === 'dreamehome') {
        await click('[data-service=status]')
        await click('[data-service=filter]')
        await p.waitForSelector('#health')
      } else if (provider === 'eufy') {
        await p.evaluate(() => {
          version++
          update()
        })
        await p.waitForFunction(() => !$('#advancedPanel').open)
      } else if (provider === 'tuya') {
        await p.setViewportSize({ width: 600, height: 680 })
        await click('.servicePage:visible .serviceBack')
        await click('[data-service=status]')
        await p.waitForSelector('.serviceStatus')
        await p.keyboard.press('Escape')
        await p.waitForFunction(() => !$('#robotService').children.length)
      }
      assert.deepEqual(await p.evaluate(() => commands), [])
      assert.deepEqual(errors, [])
      await p.close()
      console.log('PASS · service', provider || 'Xiaomi')
    }
  } finally {
    await b.close()
  }
})()
