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
      const p = await b.newPage({ locale, viewport: { width: 1080, height: 796 } })
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      p.setDefaultTimeout(5800)
      await p.addInitScript(() => {
        window.ops = []
        window.wifi = false
        const robot = {
          unit: 'ac000002',
          model: 'xiaomi.vacuum.ov71gl',
          battery: 95,
          status: 9,
          fan: 1,
          water: 1,
          area: 200,
          time: 120,
          rooms: [{ id: 7, name: 'Studio' }],
          hasCloud: true,
          cloud: false,
        }
        const status = () => ({
          ...robot,
          xiaomiMode: sessionStorage.control,
          viaXiaomi:
            sessionStorage.control === 'cloud' || (sessionStorage.control === 'auto' && !window.wifi),
        })
        window.__TAURI__ = {
          event: { listen: async () => {} },
          core: {
            invoke: async (op, args = {}) => {
              ops.push([op, args.op || args.mode])
              if (op === 'discover') return []
              if (op === 'cloud_privacy') {
                if (args.blocked != null) sessionStorage.blocked = String(args.blocked)
                return { blocked: sessionStorage.blocked === 'true', maps: 0, login: 0, xiaomi: 2 }
              }
              if (op === 'qr_read')
                return {
                  devices: [
                    {
                      name: 'Robot',
                      model: robot.model,
                      unit: robot.unit,
                      cloudControl: true,
                      supported: true,
                    },
                    { name: 'Legacy', model: 'rockrobo.vacuum.v1', cloudControl: false, supported: true },
                  ],
                }
              if (op === 'pair') {
                if (args.method === 'saved' && sessionStorage.control === 'local' && !window.wifi) {
                  if (!args.mode) return { offerXiaomi: true, unit: robot.unit, error: 'Offline' }
                  if (args.slot !== robot.unit || args.mode !== 'cloud') throw 'Wrong robot or mode'
                  sessionStorage.control = args.mode
                }
                if (args.method === 'qr') sessionStorage.control = args.mode
                if (!sessionStorage.control) throw 'Нет сохранённого подключения.'
                return status()
              }
              if (op === 'xiaomi_mode') {
                if (args.mode === 'local' && !window.wifi) throw 'Offline'
                sessionStorage.control = args.mode
                return status()
              }
              if (op === 'device' && args.op === 'poll') return status()
              if (op === 'map_access') robot.cloud = args.enabled
              if (op === 'fetch_map') throw 'Карта пока не готова'
            },
          },
        }
      })
      const click = (sel) => p.locator(sel).first().click()
      const shot = async (n) => {
        if (!process.env.BLANKCLEAN_PREVIEWS) return
        await p.waitForTimeout(300)
        await p.screenshot({ path: process.env.BLANKCLEAN_PREVIEWS + '/' + locale + '-' + n + '.png' })
      }
      await p.goto(pathToFileURL('ui/index.html').href)
      await click('#connect')
      await click('#easyQR')
      await click('#getQR')
      await p.waitForSelector('#qrRoute')
      await click('#qrRoute [data-route=cloud]')
      assert(await p.locator('#devices input').first().isHidden())
      assert(await p.locator('#devices input').last().isVisible())
      await shot('qr')
      await click('#devices button')
      await p.waitForFunction(() => data.viaXiaomi && online)
      assert.equal(await p.textContent('#badge'), 'Xiaomi Home')
      assert(await p.locator('[data-page=remote]').isHidden())
      assert(await p.locator('[data-page=engineering]').isHidden())
      await click('#connect')
      await shot('cloud')
      assert.equal(await p.locator('#xiaomiRoute .selected').getAttribute('data-route'), 'cloud')
      await click('#xiaomiRoute [data-route=local]')
      await p.waitForFunction(() => !authBusy)
      assert.equal(await p.evaluate(() => data.xiaomiMode), 'cloud')
      await click('#xiaomiRoute [data-route=auto]')
      await p.waitForFunction(() => data.xiaomiMode === 'auto' && !authBusy)
      await shot('auto')
      assert.equal(await p.evaluate(() => data.cloud), false)
      await click('#mapAccess')
      await p.waitForFunction(() => data.cloud && !mapBusy && !authBusy)
      await click('#mapAccess')
      await p.waitForFunction(() => !data.cloud && !authBusy)
      assert(await p.evaluate(() => data.viaXiaomi))
      await p.evaluate(async () => {
        window.wifi = true
        await poll()
      })
      assert.equal(await p.textContent('#badge'), 'Wi-Fi')
      await click('#close')
      assert(await p.locator('[data-page=remote]').isVisible())
      await p.evaluate(async () => {
        window.wifi = false
        await poll()
      })
      assert.equal(await p.textContent('#badge'), 'Xiaomi Home')
      await p.reload()
      await p.waitForFunction(() => !demo && online && data.viaXiaomi && data.xiaomiMode === 'auto')
      await p.evaluate(() => (sessionStorage.control = 'local'))
      await p.reload()
      await p.waitForFunction(() => demo && !authBusy && fleet.preferred()?.offerXiaomi)
      await click('#fleetBtn')
      await shot('recovery')
      assert.equal(await p.evaluate(() => sessionStorage.control), 'local')
      await click('.savedXiaomi button:last-child')
      await p.waitForFunction(() => !demo && online && data.viaXiaomi && data.xiaomiMode === 'cloud')
      await click('#mac')
      await click('#privacyTab')
      await p.waitForFunction(() => $('#privacyLink').textContent === 'Xiaomi Home')
      await click('#localOnly')
      await p.waitForFunction(() => privacyUI.blocked && demo)
      assert.deepEqual(
        await p.evaluate(() =>
          ops.filter(([op, k]) => op === 'device' && !['poll', 'disconnect'].includes(k)),
        ),
        [],
      )
      assert.deepEqual(errors, [])
      await p.close()
      console.log('PASS', locale, 'Xiaomi QR, modes, restore, map independence, LAN return and privacy')
    }
  } finally {
    await b.close()
  }
})()
