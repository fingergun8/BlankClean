;(() => {
  const t = (ru, en) => (bcLanguage === 'ru' ? ru : en)
  const tools = {
    splitRoom: t('Разделить комнату', 'Split room'),
    mergeRooms: t('Объединить комнаты', 'Merge rooms'),
    deleteMap: t('Удалить карту', 'Delete map'),
    replaceMap: t('Заменить сохранённую карту', 'Replace saved map'),
    clearMapsExcept: t('Оставить только выбранную карту', 'Keep only the selected map'),
    acceptExpansion: t('Сохранить расширение карты', 'Save expanded map'),
    rejectExpansion: t('Отменить расширение карты', 'Discard map expansion'),
  }
  const restore = t('Загрузить сохранённую карту заново', 'Reload saved map')
  const icons = ['', '🛋️', '🛁', '🛏️', '🍳', '🪴', '🍽️', '🖥️', '🏋️', '🚪', '🌿', '🧸', '📦', '🪑', '🧺', '🚪', '🛏️', '🛏️']
  const roomLabel = (name, category) => icons[category] ? icons[category] + ' ' + name : name

  function recommended(category) {
    // Номера комнат берутся из карты, уровень мощности в интерфейсе начинается с единицы.
    const defaults = { mode: 3, fan: 2, water: 2, times: 1, route: 2 }
    if ([4, 6].includes(category)) return { ...defaults, fan: 3, water: 3, times: 2, route: 3 }
    if ([1, 9, 15].includes(category)) return { ...defaults, times: 2 }
    if ([2, 5, 10, 14].includes(category)) return { ...defaults, route: 3 }
    if ([3, 7, 8, 11, 12, 13, 16, 17].includes(category)) return { ...defaults, water: 1 }
    return defaults
  }
  function presets(box, rows, { button, element }) {
    const message = element('p')
    message.setAttribute('role', 'status')
    let previous
    const undo = button(tr('Отменить'), () => {
      rows.forEach(({ room, prefs }) => prefs(previous.get(room.id)))
      message.textContent = ''
      undo.hidden = true
    })
    undo.hidden = true
    function apply(smart) {
      previous = new Map(rows.map(({ room, prefs }) => [room.id, prefs()]))
      rows.forEach(({ room, prefs }) => prefs(recommended(smart ? Number(room.category) : 0)))
      message.textContent = (smart ? t('Применены рекомендации по сохранённым типам комнат.',
        'Applied recommendations based on saved room types.') :
        t('Выбраны стандартные параметры.', 'Default settings selected.')) + ' ' +
        t('Проверьте параметры комнат и нажмите «Сохранить режимы комнат».',
          'Review each room and choose “Save room settings”.')
      undo.hidden = false
    }
    box.append(button(t('Умные рекомендации', 'Smart recommendations'), () => apply(true)),
      button(t('Вернуть стандартные параметры', 'Restore defaults'), () => apply(false)), message, undo)
  }
  function targets(frame) {
    const points = data.cleanTargets
    if (frame.mm !== 50 || frame.floor !== data.floor || Array.isArray(points) === false) return
    if (data.job === 3 && points.every(id => data.rooms.some(room => room.id === id)))
      return { rooms: points }
    if (data.job !== 2 || points.length % 8 !== 0 || points.length > 40) return
    const zones = []
    const [left, , , top] = frame.bounds
    for (let i = 0; i < points.length; i += 8) {
      const corners = []
      for (let j = i; j < i + 8; j += 2) {
        const x = points[j] - left / frame.mm, y = points[j + 1] + top / frame.mm
        if (x < 0 || y < 0 || x > frame.width || y > frame.height) return
        corners.push([x, y])
      }
      zones.push(corners)
    }
    return { zones }
  }

  async function result(op, timestamp, call, valid) {
    const unknown = 'Команда отправлена. Результат не подтверждён, проверьте карту.'
    const failure = (reason = unknown, rejected = false) => ({ message: tr(reason), commandError: reason, rejected })
    for (const delay of [500, 1000, 1800]) {
      await new Promise(resolve => setTimeout(resolve, delay))
      if (valid() === false) return failure()
      const code = await call('roomResult', { op, timestamp }).catch(() => null)
      if (code == null) continue
      if (code === 0) return { message: tr('Робот подтвердил изменение комнат.') }
      if (op === 'mergeRooms') return failure(code === 5
        ? 'Время объединения истекло. Проверьте карту.' : unknown)
      const error = {
        1: 'Достигнут лимит комнат.',
        2: 'После разделения комнаты будут слишком малы.',
        3: 'Линия должна пересекать всю комнату.',
        4: 'Выберите другую линию разделения.',
      }[code]
      return failure(error, error != null)
    }
    return failure()
  }

  function categories(node, initial, element) {
    const row = element('label', t('Тип комнаты и значок', 'Room type and icon'))
    const select = element('select')
    const names = [
      t('По умолчанию', 'Default'), t('Гостиная', 'Living room'), t('Ванная', 'Bathroom'),
      t('Главная спальня', 'Main bedroom'), t('Кухня', 'Kitchen'), t('Балкон', 'Balcony'),
      t('Столовая', 'Dining room'), t('Кабинет', 'Study'), t('Спортзал', 'Gym'),
      t('Коридор', 'Hallway'), t('Зимний сад', 'Sunroom'), t('Детская', 'Kids’ room'),
      t('Кладовая', 'Storage'), t('Комната отдыха', 'Lounge'), t('Прачечная', 'Laundry'),
      t('Прихожая', 'Entrance'), t('Спальня', 'Bedroom'), t('Вторая спальня', 'Second bedroom'),
    ]
    names.forEach((name, id) => {
      if (id <= 14 || id === initial) select.add(new Option(roomLabel(name, id), id))
    })
    select.value = String(initial)
    row.append(select)
    node.append(row)
    return select
  }
  function maps(root, floors, edit, { section, element, button, live }) {
    const floor = data.floor
    if (live && data.expandedMap === true) {
      for (const op of ['acceptExpansion', 'rejectExpansion']) {
        if (supports(op)) root.append(button(tools[op], () => edit(op, { floor },
          t('Текущая карта №', 'Current map #') + floor)))
      }
    }
    if (floors == null) {
      root.append(element('p', t('Не удалось прочитать список карт с робота. Откройте «Сервис» ещё раз.',
        'Could not read the robot’s map list. Reopen Service to retry.')))
      return
    }
    if (floors.length === 0) {
      root.append(element('p', t('На роботе нет сохранённых карт.', 'No maps are saved on the robot.')))
      if (live === false) {
        root.append(element('p', t('Локальный план доступен только для просмотра. Для уборки по комнатам постройте новую карту.',
          'A local plan is for viewing only. Create a new map for room cleaning.')))
        if (supports('fastMap')) root.append(button(t('Перейти к заданиям', 'Open tasks'),
          () => $('[data-pane=jobs]').click()))
      }
      return
    }
    root.append(element('h4', t('Сохранённые карты', 'Saved maps')))
    const title = map => (map.name || t('Карта', 'Map')) + ' · #' + map.id
    for (const map of floors) {
      const active = live && floor === map.id
      const actions = section(root, title(map) + (active ? t(' · текущая', ' · current') : ''), 'floor-' + map.id, 'layers-2')
      if (live && active === false && data.floorSaved && supports('switchFloor')) {
        actions.append(button(t('Использовать эту карту', 'Use this map'), () => edit('switchFloor', map.id,
          title(map) + ' · ' + t('Убедитесь, что робот на этом этаже.', 'Make sure the robot is on this floor.'))))
      }
      const args = { floor, target: map.id, floors }
      if (supports('switchFloor') && (live ? data.floorSaved && map.id === floor : data.cloud && data.mapStamp == null)) {
        const load = { restore: true, floor: map.id, floors }
        actions.append(button(restore, () => edit('switchFloor', load,
          title(map) + ' · ' + t('Убедитесь, что робот на этом этаже. Он загрузит карту из своей памяти. Несохранённые изменения могут пропасть.',
            'Make sure the robot is on this floor. It will load the map from its memory. Unsaved changes may be lost.'))))
      }
      if (live === false) {
        if (!data.cloud || data.mapStamp != null)
          actions.append(element('p', t('Для повторной загрузки подключите карты Xiaomi Home.', 'Enable Xiaomi Home maps to reload.')))
        continue
      }
      if (data.floorSaved === false && floor !== map.id && supports('replaceMap'))
        actions.append(button(tools.replaceMap, () => edit('replaceMap', args,
          title(map) + ' · ' + t('Эта карта будет перезаписана текущей картой №', 'Overwrite this map with the current map #') + floor)))
      if (supports('deleteMap') || floors.length > 1 && supports('clearMapsExcept'))
        actions.append(element('h4', t('Удаление карт', 'Delete maps')))
      if (supports('deleteMap'))
        actions.append(button(tools.deleteMap, () => edit('deleteMap', args,
          title(map) + ' · ' + t('Карта и её настройки будут удалены с робота безвозвратно.', 'This permanently deletes the map and its settings from the robot.'))))
      if (floors.length > 1 && supports('clearMapsExcept')) {
        const removed = floors.filter(m => m.id !== map.id).map(title)
        actions.append(button(tools.clearMapsExcept, () => edit('clearMapsExcept', args,
          t('Оставить ', 'Keep ') + title(map) + t('. Безвозвратно удалить ', '. Permanently delete ') + removed.join(', '))))
      }
    }
  }
  function editor(scene, rooms) {
    const { width, height } = scene
    const cells = new Int16Array(width * height).fill(-1)
    const regions = new Map(rooms.map(room => [room.id, { ...room, path: '', area: 0 }]))
    for (const [x, y, w, h, id] of scene.blocks) {
      const room = regions.get(id)
      if (room == null) continue
      room.path += `M${x} ${y}h${w}v${h}h-${w}Z`
      if (w * h > room.area) {
        room.area = w * h
        room.center = [x + w / 2, y + h / 2]
      }
      for (let row = y; row < y + h; row++) {
        const start = row * width + x
        cells.fill(id, start, start + w)
      }
    }
    function connected(ids) {
      if (ids.length < 2 || ids.length > 15) return false
      const visited = new Set([ids[0]])
      for (const id of visited) {
        const neighbors = regions.get(id).neighbors
        if (Array.isArray(neighbors) === false) return false
        for (const other of ids) if (neighbors.includes(other)) visited.add(other)
      }
      return visited.size === ids.length
    }
    const inside = (id, [x, y]) => cells[y * width + x] === id
    function crosses(id, [[x, y], [u, v]]) {
      if (inside(id, [x, y]) || inside(id, [u, v])) return false
      const steps = Math.max(Math.abs(x - u), Math.abs(y - v))
      for (let i = 1; i < steps; i++) {
        const at = (a, b) => Math.round((a * (steps - i) + b * i) / steps)
        if (inside(id, [at(x, u), at(y, v)])) return true
      }
      return false
    }
    // Продлеваем штрих до первой ячейки за границей комнаты с каждой стороны.
    function extend(id, points) {
      return points.map(([x, y], i) => {
        const [u, v] = points[1 - i]
        const length = Math.max(Math.abs(x - u), Math.abs(y - v))
        let end = [x, y]
        for (let step = 1; length > 0 && inside(id, end); step++) {
          const a = Math.round(x + (x - u) * step / length)
          const b = Math.round(y + (y - v) * step / length)
          if (a < 0 || b < 0 || a >= width || b >= height) break
          end = [a, b]
        }
        return end
      })
    }
    return { regions, connected, crosses, extend }
  }
  window.deermaRooms = { recommended, presets, targets, roomLabel, result, maps, editor, categories, tools, restore }
})()
