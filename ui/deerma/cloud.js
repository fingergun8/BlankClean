const deermaCloud = (() => {
  const t = (ru, en) => (bcLanguage === 'ru' ? ru : en)
  const modes = [
    tr('Уборка'), t('Вся квартира', 'Full clean'), t('Зоны', 'Zones'), t('Комнаты', 'Rooms'),
    t('Точечная уборка', 'Spot clean'), t('Построение карты', 'Mapping'),
    t('По настройкам комнат', 'Room preferences'), t('По расписанию', 'Scheduled'),
    tr('Ковры'), t('Вдоль стен', 'Edges'), t('Уборка с ИИ', 'AI cleaning'),
  ]

  function recordLabel(entry) {
    const parts = [entry.date + ' ' + entry.time, modes[entry.mode] || modes[0]]
    if (entry.area != null) parts.push(areaText(entry.area))
    if (entry.seconds != null) {
      const seconds = Math.floor(entry.seconds)
      parts.push(Math.floor(seconds / 60) + t(' мин ', ' min ') + seconds % 60 + t(' с', ' s'))
    }
    if (entry.result != null)
      parts.push(entry.result === 0 ? t('Завершено', 'Completed') : t('Прервано', 'Interrupted'))
    return parts.join(' · ')
  }

  function firmwareLabel(info) {
    const parts = []
    const current = info.current || data.fw
    if (current) parts.push(t('Установлена ', 'Installed ') + current)
    if (info.latest) parts.push(t('Последняя версия ', 'Latest version ') + info.latest)
    if (info.catalog) parts.push(t('В каталоге Xiaomi ', 'Xiaomi catalog ') + info.catalog)
    if (info.available === true)
      parts.push(t('Обновление доступно. Установите его в Xiaomi Home.', 'Update available. Install it in Xiaomi Home.'))
    else if (info.available === false)
      parts.push(t('Обновлений для устройства нет.', 'No updates for this device.'))
    else
      parts.push(t('Проверьте доступность для робота в Xiaomi Home.', 'Check availability for this robot in Xiaomi Home.'))
    return parts.join(' · ')
  }

  function service(root, { section, element, button, valid }) {
    const panel = section(root, 'Xiaomi Home', 'cloud', 'cloud')
    panel.id = 'deermaHistory'
    if (window.privacyUI?.blocked)
      return panel.append(element('p', t('Включён режим «Только локальная сеть».', 'Local network only is on.')))
    if (data.hasCloud !== true)
      return panel.append(element('p', t('Войдите в Xiaomi Home по QR-коду.', 'Sign in to Xiaomi Home with a QR code.')))

    const unit = data.unit
    const stream = element('p')
    stream.id = 'deermaEvents'
    stream.textContent = deermaEvents.label()
    const status = element('p'), preview = element('div'), list = element('div')
    status.setAttribute('role', 'status')
    async function read(op, key, show) {
      if (valid() === false || panel.inert) return
      panel.inert = true
      status.textContent = t('Загрузка из Xiaomi Home…', 'Loading from Xiaomi Home…')
      preview.replaceChildren()
      try {
        const action = { floors: 'getMapList', floor: 'getMapData' }[op]
        const response = await engineering.request(action, 'deerma_cloud', { unit, op, key })
        if (valid() === false || window.privacyUI?.blocked || (['history', 'record', 'floors', 'floor'].includes(op) && data.cloud !== true)) return
        status.textContent = ''
        show(response)
      } catch (error) {
        if (valid()) status.textContent = localizedError(error)
      } finally {
        panel.inert = false
        if (valid()) status.scrollIntoView({ block: 'nearest' })
      }
    }

    function showMap(label, { png, scene }) {
      status.textContent = label
      const image = element('img')
      image.alt = label
      image.style.width = '100%'
      image.src = 'data:image/png;base64,' + png
      preview.append(image)
      if (scene?.path?.length > 1)
        preview.append(button(tr('▶ Повтор'), () => {
          if (valid() === false) return
          $('#advancedPanel').close()
          atlas.history(scene)
        }))
    }

    function showList(entries, history) {
      list.replaceChildren()
      if (entries.length === 0) status.textContent = history
        ? t('История уборок пуста.', 'No cleaning records.')
        : t('В Xiaomi Home нет сохранённых этажей для этого робота.', 'Xiaomi Home lists no saved floors for this robot.')
      for (const entry of entries) {
        const label = history ? recordLabel(entry) : entry.name || t('Этаж ', 'Floor ') + entry.id
        const row = element('div'), key = history ? entry.key : String(entry.id)
        row.className = 'serviceRow'
        row.append(element('span', label))
        if (key)
          row.append(button(t('Карта', 'Map'), () => read(history ? 'record' : 'floor', key, result => showMap(label, result))))
        else row.append(element('small', tr('Без карты')))
        list.append(row)
      }
    }

    function showMessages({ messages }) {
      list.replaceChildren()
      if (messages.length === 0) status.textContent = tr('Нет данных')
      for (const { code, timestamp } of messages) {
        const date = timestamp && new Date(timestamp < 1e12 ? timestamp * 1000 : timestamp)
        const when = date && Number.isFinite(date.getTime()) ? date.toLocaleString(bcLocale) + ' · ' : ''
        list.append(element('p', when + (deermaAlerts.notice(code) || deermaAlerts.fault(code))))
      }
    }

    function action(glyph, label, load) {
      const row = button(label, load)
      row.className = 'serviceLink'
      row.insertAdjacentHTML('afterbegin', icon(glyph))
      row.insertAdjacentHTML('beforeend', icon('chevron-right'))
      return row
    }
    panel.append(action('bell', t('Сообщения робота', 'Robot messages'), () => read('messages', '', showMessages)))
    if (data.cloud) {
      panel.append(
        action('history', t('История уборок', 'Cleaning history'), () => read('history', '', result => showList(result.records, true))),
        action('layers-2', t('Просмотр этажей без переключения', 'Preview floors without switching'), () => read('floors', '', result => showList(result.floors, false))),
      )
    } else panel.append(element('p', t('Для истории и этажей включите загрузку карт.', 'Enable map downloads for history and floors.')))
    panel.append(
      action('refresh-cw', t('Проверить обновления прошивки', 'Check for firmware updates'), () => read('firmware', '', info => {
        status.textContent = firmwareLabel(info)
      })),
      status, preview, list, stream,
    )
  }
  return { service }
})()
