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
      const p = await b.newPage({
        locale,
        viewport: { width: locale === 'ru-RU' ? 1120 : 935, height: locale === 'ru-RU' ? 735 : 640 },
      })
      const errors = []
      p.setDefaultTimeout(5800)
      p.on('pageerror', (e) => {
        errors.push(e.message)
        console.error(e.message)
      })
      await p.addInitScript(() => {
        const ru = navigator.language.startsWith('ru')
        const mock = (window.x90 = {
          model: 'deerma.vacuum.a2505',
          unit: 'aacceeff',
          slot: 'aacceeff',
          status: 9,
          dockReady: true,
          rooms: [],
          battery: 89,
          mode: 1,
          water: 1,
          fan: 2,
          times: 1,
          area: 1150,
          time: 610,
          cloud: true,
          hasCloud: true,
          fw: 'SIM',
          ip: '192.0.2.1',
          baseWater: 68,
          dustBag: 0,
          washTray: 0,
          cleanTank: 0,
          drainTank: 0,
          autoDry: true,
          lock: false,
          autoCut: true,
          dryMinutes: 120,
          volume: 32,
          aiAvoid: true,
          boost: true,
          route: 1,
          plumbed: false,
          waterCheck: false,
          waterReport: { step: 0, code: 0 },
        })
        mock.reported = Object.keys(mock)
        window.floorId = 1
        window.ticket = 120
        window.sent = []
        window.editedLayers = {}
        window.splitRooms = [
          { id: 7, name: 'Left', neighbors: [8], category: 4, count: 1, mode: 3, wind: 1, water: 2, drag: 2, order: 1 },
          { id: 8, name: 'Right', neighbors: [7], category: 2, count: 2, mode: 1, wind: 0, water: 1, drag: 3, order: 2 },
        ]
        window.staleFrames = 0
        window.partReads = 0
        window.remainingParts = { rollBrush: 99, sideBrush: 99, filter: 99, dustbag: 96, engineSensor: 97, mopCleaningTrough: 98 }
        window.__TAURI__ = {
          event: { listen: async () => {} },
          core: {
            invoke: async (op, args = {}) => {
              if (op === 'discover') return []
              if (op === 'diagnose') return { rows: [], durationMs: 20 }
              if (op === 'device' && ['locate', 'stop'].includes(args.op) && window.locateError)
                throw window.locateError
              if (op === 'pair' || (op === 'device' && args.op === 'poll')) return structuredClone(mock)
              if (op === 'fetch_map') {
                if (window.staleFrames > 0) window.staleFrames--
                else if (window.nextRooms) window.layout = window.nextRooms
                const merged = window.layout === 'merged'
                const split = window.layout === 'split'
                const c = document.createElement('canvas')
                c.width = 108
                c.height = 88
                c.getContext('2d').fillRect(4, 4, merged ? 96 : 100, 80)
                return {
                  scene: {
                    floor: floorId,
                    stamp: ++ticket,
                    mm: 50,
                    bounds: [5000, -11950, 9950, -8000],
                    width: 100,
                    height: 80,
                    pngPadding: 4,
                    blocks: merged ? [[4, 4, 92, 72, 7]] : split ? [
                      [4, 4, 32, 72, 7], [36, 4, 60, 72, 8],
                    ] : [
                      [4, 4, 46, 72, 3],
                      [50, 4, 46, 72, 4],
                    ],
                    editable: ['walls', 'restricted', 'dry', 'carpets', 'thresholds'],
                    carpets: [
                      {
                        points: [
                          [45, 12],
                          [80, 12],
                          [80, 42],
                          [45, 42],
                        ],
                        prefer: window.changed ? [1, 0, 0, 0] : null,
                      },
                    ],
                    thresholds: [
                      [
                        [20, 44],
                        [44, 44],
                      ],
                    ],
                    walls: [
                      [
                        [48, 58],
                        [67, 58],
                      ],
                    ],
                    path: [],
                    restricted: [],
                    dry: [],
                    ...structuredClone(editedLayers),
                    zones: [],
                    bot: [20, 30, 1],
                    dock: [10, 10, 1],
                    obstacles: [{ label: 1, x: 25, y: 23, score: 80 }],
                  },
                  png: c.toDataURL().split(',')[1],
                  floor: floorId,
                  saved: true,
                  rooms: merged ? [{ id: 7, name: 'Living room', neighbors: [] }] : split ? structuredClone(splitRooms) : [
                    { id: 3, neighbors: window.separated ? [] : [4], name: ru ? 'Кухня' : 'Studio' },
                    { id: 4, neighbors: window.separated ? [] : [3], name: '', number: 2 },
                  ],
                }
              }
              if (op === 'deerma_tool' && args.op === 'roomResult') return window.roomError ?? 0
              if (op === 'deerma_tool' && args.op === 'serial') return window.mockSerial ?? null
              if (op === 'deerma_tool' && args.op === 'parts') {
                window.partReads++
                return structuredClone(remainingParts)
              }
              if (op === 'deerma_tool' && args.op === 'details')
                return {
                  quiet: { startHour: 21, startMin: 0, endHour: 8, endMin: 0, notDust: true, notDry: false },
                  schedules: [],
                  zone: 180,
                  parts: structuredClone(remainingParts),
                  floors: [
                    { id: 1, name: 'Main' },
                    { id: 2, name: ru ? 'Второй этаж' : 'Upper' },
                  ],
                }
              if (['device', 'deerma_tool', 'clean_zone'].includes(op)) sent.push({ op, ...args })
              if (args.op === 'markings') editedLayers[args.args.layer] = structuredClone(args.args.items)
              if (args.op === 'roomName') {
                const { room, name, category } = args.args
                Object.assign(splitRooms.find(r => r.id === room), { name, category })
              }
              if (args.op === 'roomSettings') {
                for (const { id, mode, fan, times, water, route } of args.args)
                  Object.assign(splitRooms.find(r => r.id === id), { mode, wind: fan - 1, count: times, water, drag: route })
              }
              if (args.op === 'roomOrder')
                args.args.forEach(({ id }, i) => { splitRooms.find(r => r.id === id).order = i + 1 })
              if (args.op === 'mergeRooms' || args.op === 'splitRoom') {
                if (window.roomError) return { timestamp: '123' }
                window.nextRooms = args.op === 'mergeRooms' ? 'merged' : 'split'
                window.staleFrames = args.op === 'mergeRooms' ? 1 : 3
                return { timestamp: '123' }
              }
            },
          },
        }
      })
      const click = (s) => p.locator(s).click()
      const shot = async (n) => {
        if (!process.env.BLANKCLEAN_PREVIEWS) return
        await p.waitForTimeout(200)
        await p.screenshot({ path: process.env.BLANKCLEAN_PREVIEWS + '/' + locale + '-' + n + '.png' })
      }
      await p.goto(pathToFileURL('ui/index.html').href)
      await p.waitForFunction(() => !demo && online && !mapBusy && data.mapStamp === 121)
      const forecast = await p.evaluate(() => {
        const now = new Date()
        const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
        window.wearKey = 'bc6.wear.' + modelId() + '.' + data.unit
        localStorage.setItem(wearKey, JSON.stringify({
          dustbag: [[today - 7, 100], [today - 4, 98]],
          engineSensor: [[today - 14, 30], [today - 7, 20]],
          mopCleaningTrough: [[today - 6, 100], [today - 3, 99]],
          filter: [[today - 31, 100], [today - 1, 99]],
          rollBrush: [[today - 10, 100], [today - 8, 99]],
        }))
        return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + 168))
          .toLocaleDateString(bcLocale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
      })
      await click('[data-page=insights]')
      await click('[data-lens=summary]')
      await p.waitForSelector('#wear [data-part=dustbag]')
      assert.equal(await p.locator('#wear .wearRow').count(), 6)
      assert.equal(await p.locator('#wear small').count(), 1)
      assert.equal(await p.textContent('#wear [data-part=dustbag] small'), '≈ ' + forecast)
      assert.deepEqual(await p.evaluate(() => {
        const history = JSON.parse(localStorage.getItem(wearKey))
        return [history.engineSensor.length, history.filter.length, history.dustbag.length]
      }), [1, 2, 3])
      await shot('wear')
      await click('[data-lens=health]')
      await p.waitForSelector('#items [data-part=dustbag]')
      assert.equal(await p.textContent('#lifeDial strong'), '98%')
      assert.deepEqual(await p.locator('#items strong').allTextContents(), ['96%', '97%', '98%', '99%', '99%', '99%'])
      assert.equal(await p.locator('#items .ring svg:empty').count(), 0)
      assert.match(await p.textContent('#healthText p'), /Мешок для пыли|Dust bag/)
      await shot('health')
      await p.evaluate(async () => {
        await poll()
        window.remainingParts = { sideBrush: 67, filter: 0 }
      })
      assert.equal(await p.evaluate(() => partReads), 1)
      await click('[data-page=overview]')
      await click('#station')
      const readings = p.locator('#dockReadings dd')
      const ru = locale === 'ru-RU'
      const ok = ru ? 'Норма' : 'OK'
      const missing = ru ? 'Не установлен' : 'Missing'
      const unknown = ru ? 'Нет данных' : 'No data'
      assert.deepEqual((await p.locator('#dockReadings dt').allTextContents()).slice(0, 2),
        ru ? ['Бак чистой воды', 'Бак грязной воды'] : ['Clean water tank', 'Wastewater tank'])
      assert.deepEqual(await readings.allTextContents(), [ok, ok, ok, ok])
      const tanks = async (cleanTank, drainTank, expected, warnings) => {
        await p.evaluate(async ([clean, drain]) => {
          Object.assign(x90, { cleanTank: clean, drainTank: drain, baseWater: 0 })
          await poll()
        }, [cleanTank, drainTank])
        assert.deepEqual(await readings.allTextContents(), [...expected, ok, ok])
        assert.equal(await p.locator('#dockReadings dd.warning').count(), warnings)
      }
      await tanks(3, 1, [ru ? 'Мало воды' : 'Low water', missing], 2)
      await tanks(2, 2, ru ? ['Требуется обслуживание', 'Проверьте бак'] : ['Service required', 'Check tank'], 2)
      await tanks(1, 0, [missing, ok], 1)
      await tanks(null, 99, [unknown, unknown], 0)
      await tanks(0, 0, [ok, ok], 0)
      assert.equal(await p.locator('[data-dock=checkWater]').count(), 0)
      await shot('station')
      assert(await p.locator('#stationPanel').evaluate((d) => d.scrollHeight <= d.clientHeight + 1))
      await click('[data-dock=wash]')
      await click('#cancelAction')
      await p.keyboard.press('Escape')
      await click('#featuresBtn')
      await click('[data-cap=read]')
      const stepLabel = p.locator('#capList [data-key=checkStep] b')
      const checkReport = async (plumbed, step, code = 0) => {
        await p.evaluate(async (report) => {
          Object.assign(x90, report)
          await poll()
        }, { plumbed, waterCheck: step > 0 && step < 7 && code === 0, waterReport: step == null ? null : { step, code } })
      }
      assert.equal(await stepLabel.textContent(), ru ? 'Модуль не установлен' : 'Module not installed')
      assert.equal(await stepLabel.getAttribute('class'), '')
      assert.equal(await p.textContent('[data-key=plumbed] b'), ru ? 'Не установлен' : 'Not installed')
      await checkReport(true, 0)
      assert.equal(await stepLabel.textContent(), ru ? 'Проверка не выполняется' : 'No check in progress')
      await checkReport(true, 2)
      assert.equal(await stepLabel.textContent(), ru ? 'Этап 2 из 6 · Наполнение бака' : 'Step 2 of 6 · Clean tank filling')
      assert.equal(await p.textContent('[data-key=waterCheck] b'), ru ? 'Выполняется' : 'Running')
      await checkReport(true, 7)
      assert.equal(await stepLabel.textContent(), ru ? 'Проверка пройдена' : 'Check passed')
      await checkReport(true, 4, 249)
      assert.match(await stepLabel.textContent(), /Нет связи со станцией|No dock connection/)
      assert.equal(await stepLabel.getAttribute('class'), 'pending')
      await checkReport(null, null)
      assert.equal(await stepLabel.textContent(), ru ? 'Нет данных' : 'No reading')
      await checkReport(false, 0)
      await click('#compat .dismiss')
      assert(await p.locator('#quickScenes svg > *').count() > 0)
      await p.evaluate(async () => {
        Object.assign(x90, { status: 14, dockTask: 'cut', dockReady: false })
        await poll()
      })
      assert.match(await p.getAttribute('#stop', 'title'), /срезание волос|cutting hair/)
      await click('#stop')
      await p.waitForFunction(() => awaiting)
      assert.equal(await p.evaluate(() => sent.pop().op), 'stop')
      await p.evaluate(() => Object.assign(x90, { status: 9, dockTask: 'checkWater' }))
      await p.waitForFunction(() => data.dockTask === 'checkWater')
      await p.evaluate(() => Object.assign(x90, { dockReady: true, dockTask: null }))
      await p.waitForFunction(() => !awaiting)
      assert(await p.isDisabled('#stop'))
      await p.evaluate(async () => {
        Object.assign(x90, { dockReady: false, dockTask: 'checkWater' })
        await poll()
      })
      assert.equal(await p.isDisabled('#stop'), false)
      await p.evaluate(async () => {
        Object.assign(x90, { dockReady: true, dockTask: null })
        await poll()
      })
      await click('#quickScenes')
      assert(await p.locator('#scenes').isVisible())
      await p.keyboard.press('Escape')
      await click('#advanced')
      assert.equal(await p.locator('#set-dryMinutes').inputValue(), '120')
      await click('[data-pane=robotService]')
      assert.match(await p.textContent('[data-pane=robotService]'), locale === 'ru-RU' ? /Сервис/ : /Service/)
      await p.waitForSelector('[data-service=status][aria-current]')
      assert.equal(await p.locator('[data-service=sideBrush] progress').getAttribute('value'), '67')
      assert.equal(await p.locator('#robotService details, #robotService svg:empty').count(), 0)
      await click('[data-service=sideBrush]')
      await click('.servicePage:visible .serviceBack')
      await click('[data-service=maps]')
      assert.match(await p.textContent('.servicePage:visible'), /Второй этаж|Upper/)
      await click('[data-service=room-3]')
      const fan = '.servicePage:visible [data-setting=fan] button:last-child'
      await click(fan)
      assert.equal(await p.getAttribute(fan, 'aria-pressed'), 'true')
      await click('[data-service=device]')
      await click('#deermaVoice [data-read=serial]')
      assert.match(await p.textContent('#deermaVoice'), /наклейку|label/)
      await p.evaluate(() => { window.mockSerial = 'SIM-123' })
      await click('#deermaVoice [data-read=serial]')
      assert.equal(await p.textContent('#deermaVoice code'), 'SIM-123')
      await click('[data-service=quiet]')
      assert.equal(await p.locator('#deermaVoice code').count(), 0)
      assert(await p.locator('.servicePage:visible input[type=checkbox]').first().isChecked())
      await click('[data-service=schedule]')
      await click('.servicePage:visible .serviceLink')
      await click('.servicePage:visible .scheduleDays label:first-child')
      assert(await p.locator('.servicePage:visible .scheduleDays input').first().isChecked())
      await click('[data-service=bit]')
      assert.equal(await p.locator('[data-bit]:disabled').count(), 16)
      await click('.servicePage:visible .seg button:last-child')
      assert.equal(await p.locator('[data-bit]:disabled').count(), 5)
      await click('.servicePage:visible .servicePair button:first-child')
      await click('#cancelAction')
      await click('[data-service=status]')
      await shot('service')
      await click('[data-service=maps]')
      await p.getByRole('button', { name: ru ? 'Разделить комнату' : 'Split room', exact: true }).click()
      assert.equal(await p.getAttribute('[data-layer=splitRoom]', 'aria-pressed'), 'true')
      await click('#markingClose')
      assert(await p.locator('#map:not(.marking) #arena').isVisible())
      const missingFan = p.locator('#sceneLabels [data-room="3"] [data-setting=fan]')
      assert.equal(await missingFan.locator('.fanLevel').count(), 0)
      await missingFan.hover()
      assert.equal(await missingFan.locator('.roomHint').textContent(), ru ? 'Мощность · Нет данных' : 'Suction · No data')
      await click('#visual')
      await click('.roomLayers [name=settings]')
      assert.equal(await p.locator('#sceneLabels .roomQuick').count(), 0)
      await click('.roomLayers [name=settings]')
      await click('#visual')
      assert.deepEqual(await p.evaluate(() => sent), [])
      await click('[data-page=insights]')
      await click('[data-lens=health]')
      assert.deepEqual(await p.locator('#items strong').allTextContents(), ['0%', '67%'])
      assert.match(await p.textContent('#healthText p'), /Фильтр|Filter/)
      assert.equal(await p.evaluate(() => partReads), 1)
      await click('[data-lens=summary]')
      assert.equal(await p.textContent('#wear .low strong'), '0%')
      assert.match(await p.textContent('#wear .low small'), /Пора обслужить|Service due/)
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem(wearKey)).filter.length), 2)
      await click('[data-page=map]')
      await click('#tilt')
      await click('#rotate')
      await click('#obstacleList')
      assert.match(await p.textContent('#obstacleRows'), /80%/)
      await click('#obstacleRows button')
      assert.equal(await p.evaluate(() => flatAngle), 30)
      await click('#center')
      await click('#tilt')
      await click('[data-scope=some]')
      await click('#roomlist [data-room="3"]')
      await p.evaluate(() => poll())
      assert.deepEqual(await p.evaluate(() => [data.rooms.length, ...selected]), [2, 3])
      await click('#go')
      await p.waitForFunction(() => !awaiting && !busy)
      assert.deepEqual(await p.evaluate(() => [sent[0].op, sent[0].stamp, ...sent[0].rooms]), [
        'start',
        121,
        3,
      ])
      await click('[data-scope=all]')
      await click('#zone')
      await p.waitForFunction(() => atlas.editing)
      const r = await p.locator('#arena').boundingBox()
      await p.mouse.move(r.x + r.width * 0.36, r.y + r.height * 0.35)
      await p.mouse.down()
      await p.mouse.move(r.x + r.width * 0.56, r.y + r.height * 0.64, { steps: 5 })
      await p.mouse.up()
      await p.locator('#sendZone').waitFor()
      await p.evaluate(async () => {
        x90.dockTask = 'wash'
        await poll()
        await refreshMap()
      })
      assert(await p.isDisabled('#sendZone'))
      assert.equal(await p.evaluate(() => ticket), 121)
      await p.evaluate(async () => {
        const now = performance.now.bind(performance)
        performance.now = () => now() + 106000
        await refreshMap()
        performance.now = now
        x90.dockTask = null
        await poll()
      })
      assert(await p.evaluate(() => atlas.editing && data.mapStamp === 122))
      assert(!(await p.isDisabled('#sendZone')))
      await click('#sendZone')
      await click('#doAction')
      await p.waitForFunction(() => !atlas.editing && !awaiting && !busy)
      assert.deepEqual(await p.evaluate(() => [sent[1].op, sent[1].stamp]), ['clean_zone', 122])
      await click('#zone')
      await p.evaluate(async () => {
        floorId = 2
        await refreshMap(true)
      })
      assert(
        await p.evaluate(() => !atlas.editing && data.floor === 2 && !selected.length && sent.length === 2),
      )
      await click('#editMarkings')
      assert(await p.locator('#plane > img + #markingCanvas').isVisible())
      assert.equal(await p.getAttribute('#markingCanvas', 'viewBox'), '-4 -4 108 88')
      await click('[data-layer=carpets]')
      assert.equal(await p.locator('#markingLayer button').count(), 9)
      await p.selectOption('#carpetMode', '0')
      await shot('markings')
      assert(await p.locator('#markingPanel').evaluate((d) => d.scrollHeight <= d.clientHeight + 1))
      await click('#markingUndo')
      assert(await p.isDisabled('#markingSave'))
      await p.selectOption('#carpetMode', '2')
      await click('#markingSave')
      await click('#cancelAction')
      assert.equal(await p.evaluate(() => sent.length), 2)
      // A newer layer from the phone must never be overwritten by this draft.
      await p.evaluate(() => {
        window.changed = true
      })
      await click('#markingSave')
      await click('#doAction')
      await p.waitForFunction(
        () => !busy && /сверить слой|verify this layer/.test($('#markingNote').textContent),
      )
      assert.equal(await p.evaluate(() => sent.length), 2)
      await click('#markingUndo')
      await click('#markingClose')
      await click('#editMarkings')
      await click('[data-layer=carpets]')
      await p.selectOption('#carpetMode', '2')
      await click('#markingSave')
      await click('#doAction')
      const waitForEdit = async () => {
        await p.waitForFunction(() => !busy && !mapBusy && markings.active && !$('#markingLayer').inert &&
          $('#markingSave').disabled && $('#markingUndo').disabled && data.mapStamp != null)
      }
      await waitForEdit()
      assert.equal(await p.inputValue('#carpetMode'), '2')
      assert.deepEqual(
        await p.evaluate(() => [
          sent[2].op,
          sent[2].args.layer,
          sent[2].args.floor,
          sent[2].args.before[0].prefer[0],
          sent[2].args.items[0].prefer[0],
        ]),
        ['markings', 'carpets', 2, 1, 2],
      )
      const stroke = async (x, y, u, v) => {
        const [a, b, c, d] = await p.locator('#markingCanvas').evaluate((svg, coords) => {
          const m = svg.getScreenCTM()
          return [0, 2].flatMap(i => {
            const point = new DOMPoint(coords[i] + 0.25, coords[i + 1] + 0.25).matrixTransform(m)
            return [point.x, point.y]
          })
        }, [x, y, u, v])
        await p.mouse.move(a, b)
        await p.mouse.down()
        await p.mouse.move(c, d, { steps: 4 })
        await p.mouse.up()
      }
      const applyEdit = async () => {
        await click('#markingSave')
        await click('#doAction')
        await waitForEdit()
      }
      for (const layer of ['carpets', 'restricted', 'dry', 'walls']) {
        await click('[data-layer=' + layer + ']')
        await click('#markingAdd')
        await stroke(14, 46, 34, 58)
        assert.equal(await p.isDisabled('#markingSave'), false)
        await click('#markingUndo')
        assert(await p.isDisabled('#markingSave'))
      }
      await click('[data-layer=thresholds]')
      await click('#markingAdd')
      await stroke(16, 20, 32, 20)
      await applyEdit()
      assert.deepEqual(await p.evaluate(() => sent[3].args.items[1]), [[16, 20], [32, 20], [32, 20], [16, 20]])
      assert.equal(await p.getAttribute('[data-layer=thresholds]', 'aria-pressed'), 'true')
      await click('[data-layer=mergeRooms]')
      await click('#markingCanvas [data-room="3"]')
      assert(await p.isDisabled('#markingSave'))
      await click('#markingCanvas [data-room="4"]')
      await shot('merge')
      await click('[data-page=overview]')
      await click('#cancelAction')
      assert(await p.locator('#map.marking #markingCanvas').isVisible())
      await click('#markingSave')
      await p.evaluate(() => { window.separated = true })
      await click('#doAction')
      await p.waitForFunction(() => !busy && $('#markingNote').textContent === tr('Карта изменилась.'))
      assert.equal(await p.evaluate(() => sent.length), 4)
      await click('#markingClose')
      await click('#doAction')
      await click('#editMarkings')
      await click('[data-layer=mergeRooms]')
      await click('#markingRooms [data-room="3"]')
      await click('#markingRooms [data-room="4"]')
      assert(await p.isDisabled('#markingSave'))
      await click('#markingUndo')
      await click('#markingUndo')
      await click('#markingClose')
      await p.evaluate(async () => { window.separated = false; await refreshMap(true) })
      await click('#editMarkings')
      await click('[data-layer=mergeRooms]')
      await click('#markingCanvas [data-room="3"]')
      await click('#markingCanvas [data-room="4"]')
      const beforeMerge = await p.locator('#plane img').getAttribute('src')
      await click('[data-zoom=in]')
      await click('#markingSave')
      await click('#doAction')
      await p.waitForFunction(() => window.nextRooms && staleFrames === 0 && $('#markingLayer').inert)
      assert(await p.locator('#map.marking #markingCanvas').isVisible())
      assert(await p.isDisabled('#markingSave'))
      assert.equal(await p.locator('#markingRooms button').count(), 2)
      await waitForEdit()
      assert.deepEqual(await p.evaluate(() => [sent[4].op, sent[4].args]), ['mergeRooms', { floor: 2, rooms: [3, 4] }])
      assert.notEqual(await p.locator('#plane img').getAttribute('src'), beforeMerge)
      assert.equal(await p.evaluate(() => zoom), 1.2)
      await click('#center')
      assert.equal(await p.locator('#markingRooms button').count(), 1)
      assert.equal(await p.getAttribute('[data-layer=splitRoom]', 'aria-pressed'), 'true')
      await click('#markingCanvas [data-room="7"]')
      await stroke(2, 18, 2, 53)
      assert(await p.isDisabled('#markingSave'))
      await click('#markingUndo')
      await p.evaluate(() => rotateFlat())
      await click('[data-zoom=in]')
      await stroke(36, 31, 36, 48)
      await click('#center')
      await shot('split')
      await p.evaluate(() => { window.roomError = 3 })
      await click('#markingSave')
      await click('#doAction')
      await p.waitForFunction(() => !busy && /пересекать всю комнату|cross the whole room/.test($('#markingNote').textContent))
      assert.equal(await p.locator('#markingCanvas [data-handle]').count(), 2)
      await p.evaluate(() => { window.roomError = 0 })
      await click('#markingSave')
      await click('#doAction')
      await p.waitForFunction(() => $('#markingLayer').inert && !$('#markingSave').disabled, null, { timeout: 9500 })
      assert(await p.evaluate(() => $('#markingSave').textContent === tr('Обновить карту')))
      await click('#markingSave')
      await waitForEdit()
      assert.deepEqual(await p.evaluate(() => [sent[6].op, sent[6].args]),
        ['splitRoom', { floor: 2, room: 7, points: [[36, 3], [36, 76]] }])
      assert.equal(await p.locator('#markingRooms button').count(), 2)
      assert.equal(await p.locator('#markingRooms [aria-pressed=true]').count(), 0)
      assert(await p.locator('#markingCanvas [data-room="8"]').isVisible())
      // Verify that the X90 can refresh in the background without any motion command.
      await click('[data-page=overview]')
      const before = await p.evaluate(async () => {
        x90.status = 4
        await poll()
        return ticket
      })
      await p.waitForFunction((old) => ticket >= old + 2, before, { timeout: 9500 })
      assert(await p.evaluate(() => sent.length === 7))
      await p.evaluate(async () => { x90.status = 9; await poll(); await refreshMap(true) })
      await click('[data-page=map]')
      const checkLevels = async (controls, power, drops, passes) => {
        const bars = controls.locator('.fanLevel b')
        assert.equal(await bars.count(), 4)
        assert.deepEqual(await bars.evaluateAll(nodes => nodes.map(bar => getComputedStyle(bar).opacity === '1')),
          [1, 2, 3, 4].map(level => level <= power))
        assert.equal(await controls.locator('.waterLevel .ico').count(), drops)
        assert.equal(await controls.nth(3).evaluate(button => button.firstChild.textContent), passes)
      }
      const quickSettings = async (container) => {
        const controls = p.locator(container + ' [data-room="7"] .roomQuick button')
        const captions = ru
          ? ['Режим уборки · Сухая + влажная', 'Мощность · Стандарт', 'Подача воды · Средняя', 'Проходы · 1×', 'Маршрут · Обычный']
          : ['Cleaning mode · Vacuum + mop', 'Suction · Standard', 'Water flow · Medium', 'Passes · 1×', 'Route · Standard']
        assert.equal(await controls.count(), captions.length)
        await checkLevels(controls, 2, 2, '1×')
        await checkLevels(p.locator(container + ' [data-room="8"] .roomQuick button'), 1, 0, '2×')
        for (const [i, caption] of captions.entries()) {
          const control = controls.nth(i)
          await control.hover()
          assert.equal(await control.getAttribute('aria-label'), caption)
          assert(await control.locator('.roomHint').isVisible())
          assert.equal(await control.locator('.roomHint').textContent(), caption)
        }
        await controls.last().click()
        assert.equal(await p.textContent('#roomPickerName'), 'Left')
        const routes = await p.locator('#roomPickerOptions .routeLines path').evaluateAll(paths =>
          paths.map(path => path.getAttribute('d')))
        assert.equal(new Set(routes).size, 3)
        assert.equal(await controls.last().locator('.routeLines path').getAttribute('d'), routes[1])
        assert.equal(await p.getAttribute('#roomPickerOptions [aria-pressed=true]', 'data-value'), '2')
        assert(await p.locator('#markingPanel').isHidden())
        await p.keyboard.press('Escape')
        await controls.first().click()
        await p.mouse.click(10, 10)
        assert(await p.locator('#roomPicker').isHidden())
        await controls.first().click()
        await click('#roomPickerOptions [aria-pressed=true]')
        assert(await p.locator('#roomPicker').isHidden())
      }
      if (await p.locator('#arena').isVisible() === false) await click('#tilt')
      await quickSettings('#sceneLabels')
      await click('#tilt')
      await quickSettings('#flatRooms')
      await p.locator('#flatRooms [data-room="8"] [data-setting=water]').focus()
      assert.equal(await p.textContent('#flatRooms [data-room="8"] [data-setting=water] .roomHint'),
        ru ? 'Подача воды · Выкл.' : 'Water flow · Off')
      await p.keyboard.press('Escape')
      assert(await p.locator('#flatRooms [data-room="8"] [data-setting=water] .roomHint').isHidden())
      assert.equal(await p.evaluate(() => sent.length), 7)
      await click('#editMarkings')
      const pick = id => click('#markingCanvas [data-room="' + id + '"]')
      const turbo = '#markingFields [data-setting=fan] button:last-child'
      await pick(7)
      await click(turbo)
      await pick(8)
      assert.equal(await p.getAttribute(turbo, 'aria-pressed'), 'false')
      await pick(7)
      assert.equal(await p.getAttribute(turbo, 'aria-pressed'), 'true')
      await applyEdit()
      assert.deepEqual(await p.evaluate(() => [sent[7].op, sent[7].args]), ['roomSettings', [
        { id: 7, mode: 3, fan: 4, water: 2, times: 1, route: 2 },
        { id: 8, mode: 1, fan: 1, water: 1, times: 2, route: 3 },
      ]])
      assert.equal(await p.getAttribute(turbo, 'aria-pressed'), 'true')
      await click('#markingTabs [data-tool=roomName]')
      await p.fill('#markingFields input', 'Office')
      await p.selectOption('#markingFields select', '7')
      await applyEdit()
      assert.deepEqual(await p.evaluate(() => [sent[8].op, sent[8].args]),
        ['roomName', { room: 7, name: 'Office', category: 7 }])
      assert.equal(await p.inputValue('#markingFields input'), 'Office')
      await click('#markingBack')
      await click('[data-layer=roomOrder]')
      const position = id => p.textContent('#markingCanvas [data-position="' + id + '"]')
      assert.equal(await position(8), '2')
      await pick(8)
      assert(await p.isDisabled('#markingSave'))
      await pick(7)
      assert.equal(await position(8), '1')
      await pick(8)
      assert.equal(await position(7), '1')
      await click('#markingUndo')
      assert.equal(await position(7), '2')
      await applyEdit()
      assert.deepEqual(await p.evaluate(() => [sent[9].op, sent[9].args]), ['roomOrder', [{ id: 8 }, { id: 7 }]])
      assert.equal(await position(8), '1')
      await click('[data-layer=roomSettings]')
      await pick(7)
      await click('#markingFields [data-setting=water] button:last-child')
      await p.evaluate(() => { delete splitRooms[1].drag })
      await click('#markingSave')
      await click('#doAction')
      await p.waitForFunction(() => busy === false && $('#markingNote').textContent === tr('Карта изменилась.'))
      assert.equal(await p.evaluate(() => sent.length), 10)
      await click('#markingUndo')
      await click('#markingClose')
      await click('#editMarkings')
      await pick(8)
      assert(await p.isDisabled('#markingSave'))
      await click('#markingFill')
      assert.equal(await p.isDisabled('#markingSave'), false)
      await click('#markingUndo')
      assert(await p.isDisabled('#markingSave'))
      await click('#markingClose')
      const chooseSetting = async (container, setting, choice) => {
        await click(container + ' [data-room="7"] [data-setting=' + setting + ']')
        assert.equal(await p.textContent('#roomPickerName'), 'Office')
        await click('#roomPickerOptions [data-value="' + choice + '"]')
      }
      await chooseSetting('#flatRooms', 'fan', 1)
      await click('#cancelAction')
      assert.equal(await p.evaluate(() => sent.length), 10)
      await p.evaluate(async () => { splitRooms[1].drag = 3; await refreshMap(true) })
      await click('#flatRooms [data-room="7"] [data-setting=fan]')
      await p.evaluate(() => { splitRooms[1].wind = 1 })
      await click('#roomPickerOptions [data-value="1"]')
      await p.waitForFunction(() => busy === false && $('#toast').textContent === tr('Карта изменилась.'))
      assert.equal(await p.evaluate(() => sent.length), 10)
      const expected = [
        { id: 8, mode: 1, fan: 2, water: 1, times: 2, route: 3 },
        { id: 7, mode: 3, fan: 4, water: 2, times: 1, route: 2 },
      ]
      for (const [setting, choice] of Object.entries({ mode: 4, fan: 3, water: 3, times: 2, route: 1 })) {
        if (setting === 'water') await click('#tilt')
        const container = await p.locator('#arena').isVisible() ? '#sceneLabels' : '#flatRooms'
        const beforeEdit = await p.evaluate(() => [sent.length, data.mapStamp, flatAngle, zoom, selected])
        await chooseSetting(container, setting, choice)
        await p.waitForFunction(([count, stamp]) => sent.length > count && busy === false && mapBusy === false &&
          data.mapStamp > stamp && $('#toast').textContent.startsWith('Office · '), beforeEdit)
        expected[1][setting] = choice
        assert.deepEqual(await p.evaluate(() => [sent.length, sent.at(-1).op, sent.at(-1).args]),
          [beforeEdit[0] + 1, 'roomSettings', expected])
        assert.deepEqual(await p.evaluate(() => [flatAngle, zoom, selected]), beforeEdit.slice(2))
        assert(await p.locator(container + ' [data-room="7"] .roomQuick').isVisible())
        assert(await p.locator('#markingPanel').isHidden())
      }
      await checkLevels(p.locator('#sceneLabels [data-room="7"] .roomQuick button'), 3, 3, '2×')
      await p.evaluate(async () => { delete splitRooms[1].drag; await refreshMap(true) })
      await chooseSetting('#sceneLabels', 'times', 1)
      assert.match(await p.textContent('#confirmBody'), /Right/)
      await click('#doAction')
      await p.waitForFunction(() => sent.length === 16 && busy === false && data.mapStamp != null)
      expected[1].times = 1
      assert.deepEqual(await p.evaluate(() => sent.at(-1).args), expected)
      await p.evaluate(async () => {
        await command('locate')
        window.locateError = 'Команда отклонена, код -42.'
        await command('locate').catch(() => {})
        window.locateError = 'private-device-detail'
        await command('stop').catch(() => {})
      })
      await p.reload()
      await p.waitForFunction(() => !demo && online && !mapBusy && data.mapStamp === 121)
      await click('button[data-page=engineering]')
      await click('button[data-view=actions]')
      await shot('commands')
      const rows = p.locator('#eng-lines tr')
      const rejected = rows.filter({ hasText: '-42' })
      assert.equal(await rejected.locator('td').nth(3).textContent(), '2')
      assert.match(await rejected.locator('td').nth(2).textContent(), /\d+:\d+:\d+/)
      const maps = rows.filter({ hasText: ru ? 'Карта получена' : 'Map received' })
      assert(Number(await maps.locator('td').nth(3).textContent()) >= 2)
      assert.equal(await p.evaluate(() => JSON.stringify(localStorage).includes('private-device-detail')), false)
      await p.selectOption('#eng-group', { label: ru ? 'Без подтверждения' : 'Unconfirmed' })
      assert.equal(await rejected.count(), 1)
      assert.equal(await maps.count(), 0)
      await click('button[data-view=events]')
      assert.equal(await rows.filter({ hasText: /пересекать всю комнату|cross the whole room/ }).count(), 1)
      assert.equal(await rows.filter({ hasText: /Обновить карту|Refresh map/ }).count(), 0)
      await p.evaluate(() => {
        data.unit = 'other-robot'
        engineering.reset()
      })
      await click('button[data-view=actions]')
      await p.selectOption('#eng-group', { label: ru ? 'С историей' : 'With history' })
      assert.equal(await rows.count(), 0)
      assert.deepEqual(errors, [])
      await p.close()
      console.log(
        'PASS · X90',
        locale,
        'dock, service, wear forecasts, rotated obstacles, rooms, zone renewal, floor change, map editor and command history',
      )
    }
  } finally {
    await b.close()
  }
})()
