;(() => {
  const t = (ru, en) => (bcLanguage === 'ru' ? ru : en)
  const obstacleNames = [
    t('Провода', 'Cables'),
    t('Обувь', 'Shoes'),
    t('Ткань', 'Fabric'),
    t('Мебель с риском застревания', 'Furniture trap'),
    t('Весы', 'Scales'),
    t('Напольное зеркало', 'Floor mirror'),
    t('База', 'Dock'),
    t('Экскременты питомца', 'Pet waste'),
    t('Мокрое пятно', 'Wet stain'),
    t('Смешанное загрязнение', 'Mixed spill'),
    t('Провода', 'Wires'),
  ]
  const obstacleName = (label) => obstacleNames[label] ?? t('Объект №', 'Object #') + label
  const groups = [
    [t('Уборка', 'Cleaning'), [
      ['resumeAfter', t('Продолжить после зарядки', 'Resume after recharging')],
      ['brushSwing', tr('Выдвигать боковую щётку')],
      ['padSwing', tr('Выдвигать салфетку')],
      ['stain', t('Удаление пятен', 'Stain removal')],
      ['aiAvoid', t('Распознавать препятствия', 'AI obstacle avoidance')],
      ['pets', t('В доме есть питомцы', 'Pets at home')],
      ['aiDetect', t('Распознавать обстановку', 'AI environment detection')],
      ['autoLight', t('Автоподсветка', 'Automatic light')],
    ]],
    [tr('Ковры'), [
      ['carpet', t('Уборка ковров', 'Carpet cleaning'), [
        tr('Автоматически'), tr('Объехать'), tr('Игнорировать'), t('Только проход', 'Pass through only'),
      ], 0],
      ['carpetOrder', t('Порядок уборки', 'Carpet order'), [
        t('В начале', 'First'), tr('Обычный'), t('В конце', 'Last'),
      ], 0],
      ['boost', tr('Усиление на коврах')],
      ['deep', tr('Глубокая чистка ковров')],
      ['removeMop', t('Снимать салфетки для ковров', 'Remove pads for carpets')],
      ['autoMop', t('Автоснятие салфеток', 'Automatic pad removal')],
    ]],
    [t('Пылесборник и щётка', 'Dustbin and brush'), [
      ['dustFrequency', t('Выгрузка мусора', 'Dust collection'), [
        tr('Выкл.'), t('После каждой уборки', 'Every clean'), t('Редко', 'Low frequency'),
        t('Умеренно', 'Medium frequency'), t('Часто', 'High frequency'),
      ], 0],
      ['cutDuration', t('Длительность срезания волос', 'Hair cutting duration'), [
        t('30 секунд', '30 seconds'), t('1 минута', '1 minute'), t('2 минуты', '2 minutes'),
      ], 1],
      ['autoCut', t('Автоудаление волос', 'Automatic hair cutting')],
    ]],
    [t('Мойка и сушка', 'Washing and drying'), [
      ['washMinutes', t('Интервал мойки', 'Washing interval'), [5, 10, 15, 20, 25].map(n => n + t(' мин', ' min')), 5, 5],
      ['washTemp', t('Температура воды', 'Water temperature'), [
        t('Обычная', 'Normal'), t('Тёплая', 'Warm'), t('Горячая', 'Hot'), tr('Автоматически'),
      ], 0],
      ['detergentAuto', t('Автоподача моющего средства', 'Dispense detergent automatically')],
      ['rewash', t('Повторная мойка при загрязнении', 'Rewash heavily soiled pads')],
      ['autoDry', t('Автосушка', 'Automatic drying')],
      ['dryMinutes', t('Время сушки', 'Drying time'), [2, 3, 4].map(n => n + t(' ч', ' h')), 120, 60],
    ]],
    [t('Робот и карты', 'Robot and maps'), [
      ['volume', tr('Громкость')],
      ['lock', t('Детский замок', 'Child lock')],
      ['dnd', t('Не беспокоить', 'Do not disturb')],
      ['multiFloor', t('Несколько этажей', 'Multi-floor maps')],
      ['saveMap', t('Сохранять карты на роботе', 'Save maps on the robot')],
    ]],
  ]
  const labels = {
    getMapList: t('Загрузить список этажей', 'Load floor list'),
    getMapData: t('Загрузить карту этажа', 'Load floor map'),
    setWalls: t('Сохранить виртуальные стены', 'Save virtual walls'),
    setDry: t('Сохранить зоны без влажной уборки', 'Save no-mop zones'),
    setRestricted: t('Сохранить запретные зоны', 'Save no-go zones'),
    setThresholds: t('Сохранить пороги', 'Save thresholds'),
    setCarpets: t('Сохранить ковры', 'Save carpets'),
    bitTest: t('Проверить узел', 'Test component'),
    enterBitMode: t('Войти в BIT', 'Enter BIT'),
    quitBitMode: t('Выйти из BIT', 'Exit BIT'),
    ...Object.fromEntries(groups.flatMap(([, rows]) => rows.map(([key, title]) => [key, title]))),
    cleanTank: t('Бак чистой воды', 'Clean water tank'),
    drainTank: t('Бак грязной воды', 'Wastewater tank'),
    dustBag: t('Мешок для пыли', 'Dust bag'),
    washTray: t('Поддон', 'Wash tray'),
    stationError: t('Ошибка базы', 'Dock error'),
    deviceMessage: t('Сообщение робота', 'Robot message'),
    baseWater: t('Данные станции о воде', 'Dock water reading'),
    plumbed: t('Модуль подачи и слива воды', 'Refill and drain kit'),
    waterCheck: t('Проверка подачи воды', 'Water supply check'),
    checkStep: t('Этап проверки воды', 'Plumbing check step'),
    totalSeconds: t('Всего секунд уборки', 'Total cleaning seconds'),
    totalArea: t('Суммарная площадь', 'Total area'),
    totalRuns: t('Всего уборок', 'Total cleans'),
  }
  const station = {
    stopDust: t('Остановить выгрузку', 'Stop emptying'),
    cut: t('Срезать волосы со щётки', 'Cut tangled hair'),
    stopCut: t('Остановить срезание волос', 'Stop cutting hair'),
    selfClean: t('Самоочистка станции', 'Clean the dock'),
    stopSelfClean: t('Остановить самоочистку', 'Stop dock cleaning'),
    get checkWater() {
      return data?.waterReport?.code > 0
        ? t('Повторить проверку воды', 'Retry water check')
        : t('Проверить подачу воды', 'Check water supply')
    },
    stopWater: t('Отменить проверку воды', 'Cancel water check'),
    stopWork: t('Остановить работу станции', 'Stop dock operation'),
  }
  const jobs = {
    edgeClean: t('Убрать вдоль стен', 'Clean edges'),
    carpetClean: t('Убрать ковры', 'Clean carpets'),
    aiClean: t('Уборка с ИИ', 'AI cleaning'),
    customClean: t('Уборка по настройкам комнат', 'Clean with room preferences'),
    fastMap: t('Быстро построить карту', 'Quick mapping'),
    cleanMap: t('Построить карту с уборкой', 'Map while cleaning'),
  }
  const tasks = {
    wash: t('Мойка салфеток', 'Washing pads'),
    dry: t('Сушка салфеток', 'Drying pads'),
    dust: t('Выгрузка мусора', 'Emptying the dustbin'),
    cut: t('Удаление волос', 'Cutting hair'),
    selfClean: station.selfClean,
    checkWater: labels.waterCheck,
    toWash: t('Возвращается для мойки салфеток', 'Returning to wash pads'),
    toDust: t('Возвращается для выгрузки мусора', 'Returning to empty the dustbin'),
    toCut: t('Возвращается для удаления волос', 'Returning to cut hair'),
    removePads: t('Снятие салфеток', 'Removing pads'),
    attachPads: t('Установка салфеток', 'Attaching pads'),
    toRemovePads: t('Возвращается для снятия салфеток', 'Returning to remove pads'),
    toAttachPads: t('Возвращается за салфетками', 'Returning to attach pads'),
    refill: t('Долив воды в робот', 'Refilling the robot tank'),
    other: tr('Работа станции'),
  }
  const ok = t('Норма', 'OK'), missing = t('Не установлен', 'Missing')
  const tankStates = {
    cleanTank: [ok, missing, t('Требуется обслуживание', 'Service required'), t('Мало воды', 'Low water')],
    drainTank: [ok, missing, t('Проверьте бак', 'Check tank')],
  }
  function readings() {
    const values = {
      ...tankStates,
      dustBag: [ok, missing],
      washTray: [ok, missing],
      stationError: data.stationError ? deermaAlerts.fault(data.stationError) : null,
      deviceMessage: deermaAlerts.notice(data.deviceMessage),
    }
    const rows = []
    for (const [key, states] of Object.entries(values)) {
      const reported = online && wasRead(key)
      const reading = Array.isArray(states) ? states[data[key]] : states
      const tank = Object.hasOwn(tankStates, key)
      if (tank === false && (reported === false || reading == null)) continue
      const title = document.createElement('dt'), status = document.createElement('dd')
      title.textContent = labels[key]
      const available = reported && (tank === false || Number.isInteger(data[key])) && reading != null
      status.textContent = available ? reading : tr('Нет данных')
      if (key === 'stationError' || (available && Array.isArray(states) && data[key] !== 0)) status.className = 'warning'
      rows.push(title, status)
    }
    deermaService.plumbing(rows, element)
    return rows
  }
  const stop = {
    wash: 'stopWash', dry: 'stopDry', dust: 'stopDust', cut: 'stopCut', selfClean: 'stopSelfClean',
    checkWater: 'stopWater', other: 'stopWork',
    toWash: 'stopWash', toDust: 'stopDust', toCut: 'stopCut',
    removePads: 'stopWork', attachPads: 'stopWork', refill: 'stopWork',
    toRemovePads: 'stopWork', toAttachPads: 'stopWork',
  }
  function showDock(key) {
    if (key.startsWith('stop')) return stop[data.dockTask] === key
    if (key === 'checkWater' && !data.plumbed && !data.waterCheck) return false
    return key !== data.dockTask
  }
  function canDock(key) {
    if (key.startsWith('stop')) return stop[data.dockTask] === key
    return !data.dockTask && (demo ? data.status === 9 : data.dockReady === true) && showDock(key)
  }
  const tools = {
    downloadVoice: t('Установить голосовой пакет', 'Install voice pack'),
    reportLog: t('Отправить журнал производителю', 'Send logs to the manufacturer'),
    quietHours: t('Тихие часы', 'Quiet hours'),
    schedule: t('Расписание робота', 'Robot schedule'),
    resetPart: t('Сбросить счётчик', 'Reset counter'),
    timeZone: t('Синхронизировать часовой пояс', 'Sync time zone'),
    ...deermaRooms.tools,
    switchFloor: t('Переключить этаж', 'Switch floor'),
    saveFloor: t('Сохранить текущую карту', 'Save current map'),
    roomName: t('Сохранить имя и тип комнаты', 'Save room name and type'),
    mapName: t('Переименовать карту', 'Rename map'),
    roomOrder: t('Сохранить порядок комнат', 'Save room order'),
    roomSettings: t('Сохранить режимы комнат', 'Save room settings'),
  }
  const supplies = {
    sideBrush: tr('Боковая щётка'), rollBrush: tr('Основная щётка'), filter: tr('Фильтр'),
    mop: tr('Салфетки'), dustbag: labels.dustBag, mopCleaningTrough: labels.washTray,
    filterScreen: t('Сетка фильтра', 'Filter screen'), engineSensor: t('Датчики', 'Sensors'),
    baseStationOutlet: t('Выход станции', 'Dock outlet'),
  }
  const supplyIcons = {
    sideBrush: 'fan', rollBrush: 'brush-cleaning', filter: 'wind', mop: 'droplets', dustbag: 'trash-2',
    mopCleaningTrough: 'waves', filterScreen: 'list-filter', engineSensor: 'radar', baseStationOutlet: 'house',
  }
  let supplySnapshot
  function updateSupplies(parts) {
    const items = Object.entries(parts ?? {})
      .filter(([key, pct]) => Object.hasOwn(supplies, key) && Number.isInteger(pct) && pct >= 0 && pct <= 100)
      .sort((a, b) => a[1] - b[1])
      .map(([k, pct]) => ({ k, pct, g: supplyIcons[k], n: supplies[k] }))
    supplySnapshot = { unit: data.unit, version, items, at: Date.now() }
    window.brain?.refreshHealth(supplySnapshot)
  }
  function supplyReadings({ refresh = false } = {}) {
    const unit = data.unit
    if (supplySnapshot?.unit !== unit || supplySnapshot?.version !== version)
      supplySnapshot = { unit, version, items: [], at: 0 }
    const snapshot = supplySnapshot
    const interval = snapshot.items.length ? 60000 : 8000
    if (demo || online === false || snapshot.pending || (refresh === false && Date.now() - snapshot.at < interval)) return snapshot
    snapshot.pending = true
    const valid = () => supplySnapshot === snapshot && snapshot.version === version && unit === data.unit
    invoke('deerma_tool', { unit, op: 'parts', args: {} }).then(parts => {
      if (valid()) updateSupplies(parts)
    }).catch(() => {
      if (valid()) updateSupplies({})
    })
    return snapshot
  }
  function element(tag, text = '') {
    const node = document.createElement(tag)
    node.textContent = text
    return node
  }
  function button(label, click) {
    const node = element('button', label)
    node.onclick = click
    return node
  }
  function input(parent, title, type, initial) {
    const label = element('label', title), node = element('input')
    node.type = type
    if (type === 'checkbox') {
      label.className = 'switch'
      node.checked = Boolean(initial)
    } else {
      node.value = initial
      if (type === 'text') node.maxLength = 24
    }
    label.append(node)
    parent.append(label)
    return node
  }
  const clock = (h, m) => [h, m].map(n => String(n).padStart(2, '0')).join(':')
  const roomOptions = () => [
    ['mode', t('Режим', 'Mode'), modes.map(m => m[1])],
    ['fan', tr('Мощность'), levels.fan.slice(1)],
    ['water', tr('Подача воды'), levels.water.slice(1)],
    ['times', t('Проходы', 'Passes'), ['1×', '2×']],
    ['route', tr('Маршрут'), [tr('Быстрый'), tr('Обычный'), tr('Тщательный')]],
  ]
  function preferences(parent, preset) {
    const grid = element('div')
    grid.className = 'serviceChoices'
    const fields = {}, setters = {}
    for (const [key, title, options] of roomOptions()) {
      const row = element('div')
      row.className = 'seg'
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', title)
      row.dataset.setting = key
      function choose(value) {
        fields[key] = options[Number(value) - 1] ? Number(value) : 0
        Array.from(row.children).forEach((option, i) => {
          option.classList.toggle('selected', fields[key] === i + 1)
          option.setAttribute('aria-pressed', fields[key] === i + 1)
        })
      }
      options.forEach((name, i) => {
        const option = button(name, () => {
          choose(i + 1)
          row.dispatchEvent(new Event('change', { bubbles: true }))
        })
        if (key === 'mode') option.insertAdjacentHTML('afterbegin', icon(modes[i][0]))
        row.append(option)
      })
      setters[key] = choose
      choose(preset[key])
      grid.append(element('strong', title), row)
    }
    parent.append(grid)
    return (settings) => {
      if (settings) for (const key of Object.keys(setters)) setters[key](settings[key])
      return { ...fields }
    }
  }
  function quietHours(root, section, quiet, send) {
    const box = section(root, tools.quietHours, 'quiet', 'moon')
    if (quiet?.startHour == null || quiet.endHour == null) return box.append(element('p', tr('Нет данных')))
    const grid = element('div')
    grid.className = 'quietTimes'
    const from = input(grid, t('С', 'From'), 'time', clock(quiet.startHour, quiet.startMin))
    const to = input(grid, t('До', 'Until'), 'time', clock(quiet.endHour, quiet.endMin))
    box.append(grid)
    const toggles = {}
    for (const [key, title] of [
      ['notDust', t('Без выгрузки мусора', 'Disable dust collection')],
      ['notDry', t('Без сушки', 'Disable drying')],
      ['notCut', t('Без срезания волос', 'Disable hair cutting')],
    ]) {
      if (key in quiet) toggles[key] = input(box, title, 'checkbox', Number(quiet[key]))
    }
    const note = element('p')
    note.textContent = t('Режим «Не беспокоить» включается на вкладке «Пылесос».', 'Turn on Do not disturb in the Vacuum tab.')
    box.append(note)
    const apply = button(tr('Применить'), () => {
      if (!from.value || !to.value || from.value === to.value) return
      const [startHour, startMin] = from.value.split(':').map(Number)
      const [endHour, endMin] = to.value.split(':').map(Number)
      const args = { startHour, startMin, endHour, endMin }
      for (const [key, field] of Object.entries(toggles)) args[key] = field.checked
      send('quietHours', args, from.value + ' – ' + to.value)
    })
    apply.className = 'primary'
    grid.oninput = () => { apply.disabled = !from.value || !to.value || from.value === to.value }
    grid.oninput()
    box.append(apply)
  }
  function schedules(root, section, timers, zone, send) {
    const box = section(root, t('Расписание', 'Schedule'), 'schedule', 'calendar-days')
    const offset = -new Date().getTimezoneOffset()
    const utc = n => 'UTC' + (n >= 0 ? '+' : '−') + clock(Math.floor(Math.abs(n) / 60), Math.abs(n) % 60)
    if (Number.isInteger(zone)) {
      box.append(element('p', t('Время робота · ', 'Robot time · ') + utc(zone)))
      if (supports('timeZone') && zone !== offset)
        box.append(button(tools.timeZone + ' · ' + utc(offset), () => send('timeZone', offset, utc(zone) + ' → ' + utc(offset))))
    }
    if (!Array.isArray(timers)) return box.append(element('p', tr('Нет данных')))
    const days = t('Пн Вт Ср Чт Пт Сб Вс', 'Mon Tue Wed Thu Fri Sat Sun').split(' ')
    const repeatLabel = mask => days.filter((_, i) => mask?.[i + 1] === '1').join(' ')
    for (const timer of timers) {
      const row = element('div')
      row.className = 'serviceRow'
      const label = clock(timer.hour, timer.min) + ' · ' +
        (timer.repeat?.[0] === '0' ? t('Один раз', 'Once') : repeatLabel(timer.repeat)) +
        (timer.type === 2 ? ' · ' + t('Комнаты', 'Rooms') : '') + ' · ' +
        (timer.on ? tr('Включено') : tr('Выключено'))
      row.append(element('span', label))
      if (timer.repeat?.[0] === '1') {
        const toggle = timer.on ? t('Выключить', 'Disable') : t('Включить', 'Enable')
        row.append(button(toggle, () => send('schedule', { ...timer, action: 'mod' }, toggle + ' · ' + label)))
      }
      const remove = t('Удалить', 'Delete')
      row.append(button(remove, () => send('schedule', { ...timer, action: 'del' }, remove + ' · ' + label)))
      box.append(row)
      if ([1, 2].includes(timer.type))
        scheduleEditor(section(box, t('Изменить', 'Edit') + ' · ' + clock(timer.hour, timer.min)), timer)
    }
    if (timers.length < 10) scheduleEditor(section(box, t('Запланировать уборку', 'Schedule a clean')))

    function scheduleEditor(editor, timer) {
      const byRoom = timer?.type === 2
      const current = { floor: data.floor, ids: data.rooms.map(room => room.id).sort().join(',') }
      const canChoose = Boolean(data.cloud && data.floorSaved && data.mapStamp != null && !offline.active && data.rooms.length)
      const previousRooms = byRoom && Array.isArray(timer.cleanValues) ? timer.cleanValues.map(Number) : []
      if (byRoom && (canChoose === false || Number(timer.mapId) !== current.floor ||
        previousRooms.length === 0 || previousRooms.some(id => data.rooms.every(room => room.id !== id)))) {
        editor.append(element('p', t('Загрузите сохранённую карту с комнатами этого задания.', 'Load the saved map containing this schedule’s rooms.')))
        return
      }
      const enabled = timer && input(editor, tr('Включено'), 'checkbox', timer.on)
      const time = input(editor, t('Время робота', 'Robot time'), 'time', timer ? clock(timer.hour, timer.min) : '10:00')
      const once = input(editor, t('Один раз в ближайший выбранный день', 'Once on the next selected day'),
        'checkbox', timer?.repeat?.[0] === '0')
      const row = element('div')
      row.className = 'scheduleDays'
      const selected = days.map((day, i) => input(row, day, 'checkbox', timer?.repeat?.[i + 1] === '1'))
      editor.append(row)
      const picks = []
      if (canChoose) {
        const area = element('div')
        area.append(element('h4', t('Комнаты · по умолчанию вся квартира', 'Rooms · defaults to whole home')))
        editor.append(area)
        const order = room => previousRooms.indexOf(room.id) < 0 ? previousRooms.length : previousRooms.indexOf(room.id)
        for (const room of [...data.rooms].sort((a, b) => order(a) - order(b)))
          picks.push({ room, check: input(area, room.name, 'checkbox', previousRooms.includes(room.id)) })
      }
      const prefs = preferences(editor, timer ? {
        mode: timer.workMode, times: timer.cleanCount, fan: Number(timer.fanMode) + 1,
        water: timer.waterMode, route: timer.routePrefer,
      } : data)
      const title = timer ? t('Сохранить изменения', 'Save changes') : t('Добавить в расписание', 'Add to schedule')
      const save = button(title, () => {
        const [hour, min] = time.value.split(':').map(Number)
        const repeat = (once.checked ? '0' : '1') + selected.map(d => d.checked ? '1' : '0').join('')
        const args = { action: timer ? 'edit' : 'add', repeat, hour, min, ...prefs() }
        if (timer) Object.assign(args, { previous: timer, enabled: enabled.checked })
        const chosen = picks.filter(({ check }) => check.checked).map(({ room }) => room)
        if (chosen.length) args.rooms = chosen.map(room => room.id)
        if (chosen.length || byRoom) args.floor = current.floor
        const target = chosen.length ? chosen.map(r => r.name).join(', ') : t('Вся квартира', 'Whole home')
        const frequency = once.checked ? t('Один раз', 'Once') : t('Еженедельно', 'Weekly')
        const summary = [target, frequency, time.value, repeatLabel(repeat)]
        if (timer) summary.push(enabled.checked ? tr('Включено') : tr('Выключено'))
        send('schedule', args, summary.join(' · '), chosen.length || byRoom ? current : null)
      })
      const refresh = () => {
        const count = selected.filter(d => d.checked).length
        save.disabled = time.value === '' || (once.checked ? count !== 1 : count === 0) ||
          Object.values(prefs()).some(n => n <= 0)
      }
      editor.onchange = refresh
      save.className = 'primary'
      editor.append(save)
      refresh()
    }
  }

  function deviceInfo(root, section, call, valid, send) {
    const box = section(root, t('Голос и устройство', 'Voice and device'), 'device', 'speaker')
    box.id = 'deermaVoice'
    const info = element('div')
    info.className = 'serviceFacts'
    for (const [label, value] of [[t('Модель', 'Model'), profile().name], [t('Прошивка', 'Firmware'), data.fw]]) {
      if (value) info.append(element('span', label), element('strong', value))
    }
    box.append(info)
    function reader(op, title, display) {
      const output = element('div')
      output.setAttribute('role', 'status')
      let reading = false
      box.addEventListener('leave', () => {
        reading = false
        output.replaceChildren()
      })
      const open = button(title, async () => {
        if (valid() === false || busy || authBusy || awaiting || online === false) return
        open.disabled = true
        reading = true
        output.className = ''
        output.replaceChildren(element('p', t('Читаю данные робота…', 'Reading robot settings…')))
        try {
          const result = await call(op, {})
          output.replaceChildren()
          if (valid() && reading) display(output, result)
        } catch (error) {
          if (valid() && reading) {
            output.className = 'serviceError'
            output.textContent = op === 'serial'
              ? t('Серийный номер не получен. Проверьте наклейку на корпусе.', 'Serial number unavailable. Check the label on the robot.')
              : t('Не удалось прочитать голосовой пакет.', 'Could not read the voice pack.')
            output.append(element('small', localizedError(error)))
          }
        } finally {
          open.disabled = false
        }
      })
      open.className = 'serviceLink'
      open.dataset.read = op
      open.insertAdjacentHTML('afterbegin', icon(op === 'serial' ? 'scan-line' : 'volume-2'))
      open.insertAdjacentHTML('beforeend', icon('chevron-right'))
      box.append(open, output)
    }
    if (supports('downloadVoice')) {
      reader('voiceInfo', t('Проверить голосовой пакет', 'Check voice pack'), (output, { state, packs }) => {
        const describe = code => {
          const [id, version] = code.split('_')
          const name = packs.find(pack => pack.code.split('_')[0] === id)?.name ?? '#' + id
          return version ? name + ' · v' + version : name
        }
        output.append(element('p', t('Установлен · ', 'Installed · ') + describe(state.current)))
        if (state.target && state.target !== state.current)
          output.append(element('p', t('Запрошен · ', 'Requested · ') + describe(state.target)))
        if (window.privacyUI?.blocked) return
        const label = element('label', t('Язык робота', 'Robot language'))
        const pick = element('select')
        pick.add(new Option(t('Выберите язык', 'Choose a language'), ''))
        for (const { code } of packs) {
          const option = new Option(describe(code), code)
          option.disabled = code === state.current
          pick.add(option)
        }
        label.append(pick)
        const install = button(tools.downloadVoice, async () => {
          const summary = describe(pick.value) + ' · ' + t(
            'Робот загрузит пакет с сервера Deerma. Оставьте раздел открытым для проверки установки.',
            'The robot will download the pack from Deerma. Keep this section open to check installation.')
          const code = pick.value
          if (await send('downloadVoice', { code, previous: state, confirmed: true }, summary)) {
            const status = element('p')
            output.replaceChildren(element('p', describe(code)), status)
            deermaService.watchVoice(code, status, call, valid)
          }
        })
        install.disabled = true
        pick.onchange = () => { install.disabled = pick.value === '' }
        output.append(label, install)
      })
    }
    reader('serial', t('Показать серийный номер', 'Show serial number'), (output, serial) => {
      if (serial == null) {
        output.append(element('p', t('Робот не передал серийный номер. Проверьте наклейку на корпусе.',
          'The robot provided no serial number. Check the label on the robot.')))
        return
      }
      const hide = button(t('Скрыть', 'Hide'), () => output.replaceChildren())
      output.append(element('code', serial), hide)
    })
    if (supports('reportLog') && window.privacyUI?.blocked !== true) {
      box.append(element('h4', t('Поддержка', 'Support')))
      box.append(button(tools.reportLog, () => send('reportLog', { confirmed: true }, t(
        'Робот отправит журнал диагностики производителю. Он может содержать идентификаторы, сетевые данные и сведения об уборках. BlankClean не видит содержимое и не может отменить отправку.',
        'The robot will send diagnostics to the manufacturer. Logs may contain identifiers, network data and cleaning details. BlankClean cannot inspect or recall them.'))))
    }
  }
  function roomIdentity(node, room) {
    const name = input(node, t('Название', 'Name'), 'text', room.name)
    const category = deermaRooms.categories(node, Number(room.category ?? 0), element)
    return () => ({
      room: room.id, name: name.value.trim(), category: category.value === '' ? null : Number(category.value),
      label: category.selectedOptions[0]?.text,
    })
  }
  function roomPreferences(room) {
    return {
      mode: room.mode ?? 0, fan: Number.isInteger(room.wind) ? room.wind + 1 : 0,
      water: room.water ?? 0, times: room.count ?? 0, route: room.drag ?? 0,
    }
  }
  function rooms(root, section, floors, send) {
    const box = section(root, t('Карта и комнаты', 'Map and rooms'), 'maps', 'map')
    box.id = 'deermaMaps'
    const scene = atlas.floorPlan
    const live = Boolean(data.cloud && !offline.active && data.mapStamp != null && data.floorSaved != null && scene)
    const controls = { section, element, button, input, live }
    if (live === false) {
      deermaRooms.maps(box, floors, send, controls)
      if (floors?.length && (data.cloud !== true || data.mapStamp != null))
        box.append(element('p', t('Для загрузки этажа включите карты Xiaomi Home и обновите карту.',
          'Enable Xiaomi Home maps and refresh the map to load a floor.')))
      return
    }
    const floor = data.floor, ids = data.rooms.map(room => room.id).sort().join(',')
    const saved = data.floorSaved
    const rooms = markings.roomSnapshot()
    const edit = (op, args, label) => send(op, args, label, { floor, ids, scene, saved, rooms })
    deermaRooms.maps(box, floors, edit, controls)
    if (data.floorSaved === false) {
      if (supports('saveFloor')) box.append(button(tools.saveFloor, () => edit('saveFloor', floor, t('Карта будет записана на робот.', 'Save this map on the robot.'))))
      return
    }
    if (supports('mapName')) {
      const rename = section(box, tools.mapName)
      const mapName = input(rename, t('Новое имя карты', 'New map name'), 'text', '')
      rename.append(button(tools.mapName, () => mapName.value.trim() && edit('mapName', { name: mapName.value }, mapName.value)))
    }
    if (!data.rooms.length) return
    for (const op of markings.roomTools(scene))
      box.append(button(tools[op], () => markings.open(op)))
    const presets = element('div')
    if (supports('roomSettings')) { presets.className = 'servicePair'; box.append(presets) }
    box.append(element('h4', t('Настройки комнат', 'Room settings')))
    const rows = [...data.rooms].sort((a, b) => a.order - b.order).map(room => {
      const node = section(box, room.name, 'room-' + room.id)
      if (supports('roomName')) {
        const identity = roomIdentity(node, room)
        node.append(button(tools.roomName, () => {
          const { label, ...args } = identity()
          if (args.name && args.category != null)
            edit('roomName', args, room.name + ' → ' + args.name + ' · ' + label)
        }))
      }
      if (supports('roomSettings') === false) return { room }
      const prefs = preferences(node, roomPreferences(room))
      const done = button(t('К списку комнат', 'Back to rooms'), () => node.querySelector('.serviceBack').click())
      node.append(element('p', t('Сохраните режимы для всех комнат в списке.', 'Save the settings for all rooms from the room list.')), done)
      return { room, prefs }
    })
    if (supports('roomSettings')) deermaRooms.presets(presets, rows, { button, element })
    const list = element('div')
    function paint() {
      list.replaceChildren()
      rows.forEach(({ room }, i) => {
        const row = element('div')
        row.className = 'serviceRow'
        row.append(element('span', (i + 1) + '. ' + room.name))
        for (const shift of [-1, 1]) {
          const move = button(shift < 0 ? '↑' : '↓', () => {
            rows.splice(i + shift, 0, ...rows.splice(i, 1))
            paint()
          })
          move.disabled = !rows[i + shift]
          move.title = (shift < 0 ? t('Выше', 'Move up') : t('Ниже', 'Move down')) + ' · ' + room.name
          row.append(move)
        }
        list.append(row)
      })
    }
    paint()
    if (supports('roomSettings')) box.append(button(tools.roomSettings, () => edit('roomSettings',
      rows.map(({ room, prefs }) => ({ id: room.id, ...prefs() })), t('Изменятся режимы всех комнат.', 'This changes preferences for every room.'))))
    if (supports('roomOrder')) box.append(element('h4', t('Порядок уборки', 'Cleaning order')), list, button(tools.roomOrder, () => edit('roomOrder',
      rows.map(({ room }) => ({ id: room.id })), rows.map(({ room }) => room.name).join(' → '))))
  }
  let request = 0
  async function service() {
    const root = $('#robotService'), msg = $('#settingsResult'), unit = data.unit, epoch = version
    const id = ++request
    const valid = () => id === request && demo === false && version === epoch && unit === data.unit &&
      $('#advancedPanel').open && !root.hidden
    if (!valid()) return
    const opened = root.querySelector('.serviceNav') && root.dataset.page
    root.replaceChildren(element('p', t('Читаю данные робота…', 'Reading robot settings…')))
    const call = (op, args) => invoke('deerma_tool', { unit, op, args, stamp: data.mapStamp })
    async function send(op, args, label, map) {
      if (supports(op) === false || !valid() || busy || !online || awaiting || authBusy) return
      const title = op === 'switchFloor' && args.restore ? deermaRooms.restore : tools[op]
      if (!(await confirmAction(title + '?', label))) return
      if (!valid() || busy || !online || awaiting || authBusy) return
      if (op === 'switchFloor' && map == null && (data.cloud !== true || data.mapStamp != null || mapBusy)) {
        msg.textContent = tr('Карта изменилась.')
        return
      }
      if (map && (!data.cloud || data.mapStamp == null || data.floor !== map.floor || data.rooms.map(r => r.id).sort().join(',') !== map.ids || offline.active)) {
        msg.textContent = tr('Карта изменилась.')
        return
      }
      busy = true
      root.inert = true
      update()
      try {
        if (map?.scene) {
          const fresh = await refreshMap(true)
          if (valid() === false) return
          if (fresh == null || offline.active || data.floor !== map.floor || data.floorSaved !== map.saved ||
            data.rooms.map(r => r.id).sort().join(',') !== map.ids ||
            (map.rooms && JSON.stringify(markings.roomSnapshot()) !== JSON.stringify(map.rooms)) ||
            JSON.stringify(fresh.bounds) !== JSON.stringify(map.scene.bounds) ||
            JSON.stringify(fresh.blocks) !== JSON.stringify(map.scene.blocks)) {
            msg.textContent = tr('Карта изменилась.')
            return
          }
        }
        const result = await engineering.track(op, async () => {
          const response = await call(op, args)
          if (response?.timestamp && valid()) return deermaRooms.result(op, response.timestamp, call, valid)
        })
        if (version !== epoch || data.unit !== unit) return
        msg.textContent = result?.message ?? tr('Команда принята. Проверьте состояние пылесоса.')
        if (result?.rejected) return
        if (op === 'resetPart') {
          supplySnapshot = null
          window.brain?.clearWear(args)
        }
        if (op === 'downloadVoice') return valid()
        if (op === 'switchFloor' || (map && op !== 'schedule')) {
          delete data.mapStamp
          if (op === 'switchFloor' || Object.hasOwn(deermaRooms.tools, op)) {
            selected = []
            some = false
            data.rooms = []
            atlas.reset()
            offline.reset()
            mapSrc = ''
            mapView()
          }
          $('#advancedPanel').close()
          toast(msg.textContent)
          setTimeout(() => version === epoch && refreshMap(true), 1200)
        } else {
          root.querySelectorAll('button').forEach(button => { button.disabled = true })
          setTimeout(() => {
            if (valid()) service()
          }, 1000)
        }
      } catch (error) {
        if (valid()) msg.textContent = localizedError(error)
      } finally {
        busy = false
        root.inert = false
        update()
      }
    }
    try {
      const result = await call('details', {})
      if (!valid()) return
      updateSupplies(result.parts)
      const { section, go, start } = serviceUI.browser(root, { element, button })
      const box = section(root, t('Состояние', 'Status'), 'status', 'activity')
      serviceUI.overview(box, { element, tasks })
      deermaService.supplies(box, result.parts, supplies, { element, section, button, reset: tools.resetPart, send })
      if (['switchFloor', 'saveFloor', 'mapName', 'roomName', 'roomSettings', 'roomOrder'].some(supports))
        rooms(root, section, result.floors, send)
      if (supports('schedule')) schedules(root, section, result.schedules, result.zone, send)
      if (supports('quietHours')) quietHours(root, section, result.quiet, send)
      deermaCloud.service(root, { section, element, button, valid })
      deviceInfo(root, section, call, valid, send)
      deermaSetup.service(root, { section, element, button, valid, go, home: box })
      deermaBit.service(root, { section, element, button, valid, call, unit, result })
      start(opened)
    } catch (error) {
      if (valid()) root.replaceChildren(element('p', localizedError(error)), button(t('Повторить', 'Retry'), service))
    }
  }
  const controls = {
    roomLabel: deermaRooms.roomLabel, targets: deermaRooms.targets,
    roomEditor: deermaRooms.editor, roomResult: deermaRooms.result,
    roomFields: { identity: roomIdentity, preferences, options: roomOptions, read: roomPreferences, recommended: deermaRooms.recommended },
    layers: deermaLayers, quickScenes: true,
    reading: deermaService.reading, supplyReadings,
    groups, labels, jobs, tools, service, obstacleName, zoneLimit: 5, alerts: deermaAlerts,
    values: { ...tankStates, job: { 12: jobs.carpetClean }, carpet: { 3: t('Только проход', 'Pass through only') } },
    dock: { commands: station, tasks, stop, readings, show: showDock, can: canDock, monitor: 'checkWater' },
    demo: { cleanTank: 0, drainTank: 0, dustBag: 0, washTray: 0, plumbed: false },
  }
  for (const p of Object.values(models)) {
    if (p.layout === 'deerma') p.controls = controls
  }
})()
