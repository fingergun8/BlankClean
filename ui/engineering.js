const engineering = (() => {
  // Only translate the built-in profile. Device-reported values stay intact.
  for (const rows of [catalog.fields, catalog.actions]) {
    for (const entry of rows) {
      entry[1] = tr(entry[1])
      if (rows === catalog.fields) {
        entry[2] = tr(entry[2])
        if (entry[4] && typeof entry[4] === 'object')
          for (const k of Object.keys(entry[4])) entry[4][k] = tr(entry[4][k])
        else if (typeof entry[4] === 'string') entry[4] = tr(entry[4])
      } else if (typeof entry[3] === 'string') entry[3] = tr(entry[3])
    }
  }
  let fields = catalog.fields,
    actions = catalog.actions
  const clock = (iso) => new Date(iso).toLocaleTimeString(bcLocale, { hour12: false })
  const now = () => new Date().toISOString()
  const table = $('#eng-lines'),
    filter = $('#eng-group'),
    search = $('#eng-search'),
    box = $('#gridbox')
  const notices = {
    error: tr('Код ошибки'),
    empty: tr('Пустой ответ'),
    missing: tr('Нет поля'),
    invalid: tr('Неверный формат'),
    failed: tr('Нет ответа'),
    skipped: tr('Пропущено'),
    waiting: tr('Нет замера'),
  }
  let view = 'props',
    snapshot = null,
    events = [],
    acks = {},
    changes = new Set(),
    pending = false,
    lastError = '',
    timer,
    generation = 0
  const demoExtras = {
    charging: 2,
    pads: true,
    sleep: false,
    positioning: true,
    faults: [0],
    phase: 0,
    job: 1,
    resumeAfter: true,
    route: 2,
    avoid: 0,
    padSwing: true,
    brushSwing: true,
    boost: true,
    skipCarpet: false,
    showCarpet: true,
    carpet: 0,
    deep: false,
    detect: true,
    first: false,
    alarm: true,
    volume: 55,
    lock: false,
    locked: false,
    dnd: true,
    quiet: false,
    switchMap: 1,
    noUploads: false,
    brushHours: 264,
    sideHours: 148,
    filterHours: 93,
    mopHours: 164,
  }
  function fixture() {
    const example = { ...demoExtras, ...data }
    return {
      model: modelId(),
      firmware: 'DEMO',
      hardware: 'DEMO',
      rssi: null,
      durationMs: null,
      rows: fields.map(([id, , , key]) =>
        key === 'voltage'
          ? { id, state: 'empty' }
          : key === 'switchMap'
            ? { id, state: 'missing' }
            : { id, state: 'ok', value: example[key] },
      ),
    }
  }
  function textNode(tag, text, cls = '') {
    const n = document.createElement(tag)
    n.textContent = text
    n.className = cls
    return n
  }
  function log(event, message) {
    events.unshift({ at: now(), event, message })
    events.length = Math.min(120, events.length)
  }
  function valueString(v) {
    return Array.isArray(v) ? '[' + v.join(', ') + ']' : String(v)
  }
  function format(field, row) {
    if (row.state !== 'ok') return notices[row.state] || tr('Нет данных')
    const [, , , key, unit] = field,
      v = row.value
    if (key === 'charging' && v === 5) return tr('Едет на зарядку')
    if (key === 'charging' && v === 4) return tr('Заряжен')
    if (key === 'status') return states[v] || tr('Код ') + v
    const label = profile().controls?.values?.[key]?.[v]
    if (label) return label
    if (unit === 'bool')
      return v === 1 || v === true ? tr('Да') : v === 0 || v === false ? tr('Нет') : tr('Код ') + v
    if (unit === 'area') return areaText(v / 100, 2)
    if (unit === 'time') return Math.floor(v / 60) + tr(' мин ') + (v % 60) + tr(' с')
    if (unit === 'codes') {
      const active = v.filter((n) => n !== 0 && (modelId() !== baseModel || n !== 100027))
      return active.length
        ? tr('События · ') + active.length
        : v.includes(100027)
          ? tr('Код станции¹')
          : tr('Нет ошибок')
    }
    if (typeof unit === 'object') return unit[v] || tr('Код ') + v
    return valueString(v) + (unit ? ' ' + unit : '')
  }
  function mode(next) {
    view = next
    search.value = ''
    box.dataset.view = view
    box.scrollTop = 0
    const choices =
      view === 'props'
        ? [tr('Все параметры'), ...new Set(fields.map((f) => f[2])), tr('Без данных'), tr('Изменились')]
        : view === 'actions'
          ? [tr('Все команды'), tr('С историей'), tr('Ответ получен'), tr('Без подтверждения'), tr('В приложении'), tr('По спецификации')]
          : [tr('Все события'), tr('Опрос'), tr('Изменение'), tr('Команда'), tr('Связь')]
    filter.replaceChildren(...choices.map((c) => textNode('option', c)))
    search.placeholder = view === 'events' ? tr('Поиск по событиям') : tr('Поиск по названию или адресу')
    render()
  }
  function paintRows() {
    const active = filter.selectedIndex > 0 ? filter.value : ''
    const q = search.value.toLowerCase().trim()
    const headers =
      view === 'props'
        ? [
            profile().kind === 'miio' ? tr('Поле') : 'SIID.PIID',
            tr('Параметр'),
            tr('Значение'),
            modelId() === baseModel ? tr('Ответ') : tr('В приложении'),
          ]
        : view === 'actions'
          ? [
              profile().kind === 'miio' ? tr('Метод') : 'SIID.AIID',
              tr('Команда'),
              tr('Последний вызов'),
              tr('Вызовов'),
              tr('Результат'),
            ]
          : [tr('Время'), tr('Событие'), tr('Описание')]
    const head = document.createElement('tr')
    head.append(...headers.map((h) => textNode('th', h)))
    $('#eng-columns').replaceChildren(head)
    const fragment = document.createDocumentFragment()
    function line(parts, classes = [], changed = false, extra = '') {
      if (q && !parts.concat(extra).join(' ').toLowerCase().includes(q)) return
      const tr = document.createElement('tr')
      if (changed) tr.classList.add('diff')
      parts.forEach((v, i) => tr.append(textNode('td', v, classes[i] || '')))
      fragment.append(tr)
      return tr
    }
    if (view === 'props')
      for (const field of fields) {
        const [id, name, group, key] = field
        const r = snapshot?.rows.find((r) => r.id === id) || { id, state: 'waiting' }
        const ok = r.state === 'ok',
          changed = changes.has(id)
        if (
          active &&
          active !== group &&
          !(active === tr('Без данных') && !ok) &&
          !(active === tr('Изменились') && changed)
        )
          continue
        const warn =
          key === 'faults' &&
          Array.isArray(r.value) &&
          r.value.some((v) => v !== 0 && (modelId() !== baseModel || v !== 100027))
        line(
          [id, name, format(field, r), ok ? valueString(r.value) : (r.code ?? '—')],
          ['', '', '' + (warn || !ok ? 'alert' : 'response'), 'raw'],
          changed,
          key + ' ' + group,
        )
      }
    if (view === 'actions') {
      const sorted = [...actions].sort((a, b) =>
        (history.latest[b[2]]?.at ?? '').localeCompare(history.latest[a[2]]?.at ?? ''))
      for (const [id, name, key, tab] of sorted) {
        const ack = history.latest[key]
        if (
          (active === tr('В приложении') && key == null) ||
          (active === tr('По спецификации') && key != null) ||
          (active === tr('С историей') && ack == null) ||
          (active === tr('Без подтверждения') && ack?.ok !== false) ||
          (active === tr('Ответ получен') && ack?.ok !== true)
        ) continue
        const status = key == null ? tr('Не проверялась')
          : ack == null ? tr('Нет данных об отправке')
          : ack.ok === false ? tr('Не подтверждена')
          : key === 'currentMap' ? tr('Карта получена') : tr('Принята')
        const source = tab || tr('Спецификация')
        const error = ack?.ok === false ? localizedError(safeError(ack.error)) : ''
        const row = line(
          [id, name, ack ? dateTime(ack.at) : '—', ack?.count ?? '—', status],
          ['', '', 'raw', 'raw', ack ? (ack.ok ? 'response' : 'alert') : 'raw'],
          false, source + ' ' + error,
        )
        if (row) {
          row.cells[1].append(textNode('span', source, 'sub'))
          row.cells[3].dataset.label = tr('Вызовов')
          if (error) row.cells[4].append(textNode('span', error, 'sub'))
        }
      }
    }
    if (view === 'events')
      for (const item of active === tr('Команда') ? history.recent.map(commandEvent) : journal()) {
        if (active && active !== item.event) continue
        line([dateTime(item.at), item.event, item.message], ['', 'response', ''])
      }
    table.replaceChildren(fragment)
    $('#notfound').hidden = !!table.childElementCount
    $('#notfound').textContent =
      q || active ? tr('Нет совпадений. Измените поиск или фильтр.') : tr('В этом сеансе ещё нет записей.')
  }
  function render() {
    const live = snapshot,
      good = live?.rows.filter((v) => v.state === 'ok').length || 0,
      total = fields.length
    const stamp = live ? tr('Замер в ') + clock(live.at) : tr('Нет замеров')
    const outdated = !demo && (!online || lastError)
    $('#measurement').classList.toggle('warning', !!outdated)
    $('#measurement').textContent = pending
      ? tr('Запрашиваю параметры по Wi-Fi…')
      : outdated
        ? stamp + ' · ' + (lastError || tr('Нет связи. Показаны прошлые данные.'))
        : demo
          ? tr('Демо · Пример ответов, без подключения')
          : stamp + tr(' · Только локальный опрос')
    $('#read').disabled = pending
    $('#read span').textContent = pending ? tr('Опрос…') : tr('Обновить')
    $('#read').classList.toggle('waiting', pending)
    $('#report').disabled = !live || pending
    $('#source').textContent = demo ? tr('Демонстрация') : online ? tr('По Wi-Fi') : tr('Связь потеряна')
    $('#source').classList.toggle('sim', demo || !online)
    const meta = [
      [tr('Модель'), live?.model || modelId()],
      [tr('Прошивка'), live?.firmware || (demo ? 'DEMO' : data.fw) || '—'],
      [tr('Аппаратная версия'), live?.hardware || '—'],
      ['Wi-Fi · RSSI', live?.rssi != null ? live.rssi + tr(' дБм') : '—'],
    ]
    $('#specs').replaceChildren(
      ...meta.map(([label, v]) => {
        const row = document.createElement('div')
        row.append(textNode('dt', label), textNode('dd', v))
        return row
      }),
    )
    $('#received').textContent = live ? good + ' / ' + total : '—'
    $('#valid').textContent = live ? good : '—'
    $('#missing').textContent = live ? total - good : '—'
    $('#delay').textContent = live?.durationMs != null ? live.durationMs + tr(' мс') : '—'
    $('#bars').replaceChildren(
      ...fields.map(([id, name]) => {
        const row = live?.rows.find((r) => r.id === id)
        const b = textNode('b', '', row ? (row.state === 'ok' ? 'good' : 'bad') : '')
        b.title = id + ' · ' + name
        return b
      }),
    )
    const counts = { props: total, actions: actions.length, events: journal().length }
    $$('.tabs button[data-view]').forEach((b) => {
      b.classList.toggle('selected', view === b.dataset.view)
      b.querySelector('span').textContent = counts[b.dataset.view]
    })
    let info = ''
    if (view === 'actions')
      info = tr(
        'Вызовы с этого устройства. «Принята» означает подтверждение команды, а не завершение работы. Для карты учитываются и фоновые запросы.',
      )
    if (view === 'events')
      info = tr(
        'Фильтр «Команда» показывает последние 120 вызовов для этого робота. Опросы и изменения показаны за текущий сеанс.',
      )
    if (
      modelId() === baseModel &&
      view === 'props' &&
      live?.rows.find((r) => r.id === '2.66')?.value?.includes(100027)
    )
      info = tr('¹ Служебный код 100027 относится к баку станции. У штатной базы S40 Pro такого бака нет.')
    if (view !== 'props' && demo === false && (storageFailed || historyKey === '')) info += ' ' + tr('История доступна только до отключения робота.')
    $('#eng-notice').hidden = !info
    $('#eng-notice').textContent = info
    paintRows()
  }
  function capture(result) {
    const next = { ...result, at: now() }
    changes.clear()
    const obtained = next.rows.filter((r) => r.state === 'ok').length
    log(
      tr('Опрос'),
      (demo ? tr('Демо · ') : '') +
        tr('Получено ') +
        obtained +
        tr(' из ') +
        fields.length +
        tr(' параметров'),
    )
    if (snapshot)
      for (const field of fields) {
        const [id, name] = field
        const a = snapshot.rows.find((x) => x.id === id),
          b = next.rows.find((x) => x.id === id)
        if (a && b && JSON.stringify(a) !== JSON.stringify(b)) {
          changes.add(id)
          const show = (r) => (r.state === 'ok' ? valueString(r.value) : (r.code ?? notices[r.state]))
          log(tr('Изменение'), name + ' · ' + show(a) + ' → ' + show(b))
        }
      }
    window.brain?.diagnose(next)
    snapshot = next
    lastError = ''
  }
  function reschedule() {
    clearTimeout(timer)
    if (current === 'engineering' && $('#autoScan').checked)
      timer = setTimeout(() => {
        if (document.hidden || panel.open || $('#reportView').open) reschedule()
        else read()
      }, 15000)
  }
  async function read() {
    if (pending || authBusy || current !== 'engineering' || armed || busy || awaiting) return
    const runId = generation
    pending = true
    clearTimeout(timer)
    render()
    try {
      const next = demo ? fixture() : await invoke('diagnose', { unit: data.unit })
      if (runId !== generation) return
      capture(next)
      if (!demo) {
        online = true
        const status = next.rows.find((r) => r.id === fields.find((f) => f[3] === 'status')?.[0])
        if (status?.state === 'ok') data.status = status.value
        update()
      }
    } catch (err) {
      if (runId !== generation) return
      lastError = tr('Не удалось обновить. ') + localizedError(err)
      log(tr('Связь'), tr('Нет свежих данных. Повторите опрос.'))
    } finally {
      if (runId === generation) {
        pending = false
        render()
        reschedule()
      }
    }
  }
  function show(name) {
    clearTimeout(timer)
    if (name === 'engineering') read()
  }
  function reset() {
    fields = catalog.fields
    actions = catalog.actions
    if (modelId() !== baseModel) {
      const p = profile()
      fields = catalog.fields
        .filter((f) =>
          p.kind === 'miio' ? ['status', 'battery', 'time', 'area', 'faults'].includes(f[3]) : f[3] in p.read,
        )
        .map((f) => [p.read[f[3]]?.join('.') || f[3], ...f.slice(1)])
      for (const [key, title] of Object.entries(p.controls?.labels ?? {})) {
        const id = p.read[key]
        if (Array.isArray(id) && fields.some((f) => f[3] === key) === false)
          fields.push([id.join('.'), title, p.name, key, p.bools.includes(key) ? 'bool' : ''])
      }
      const dock = dockCommands(p)
      const names = { ...dock, ...p.controls?.jobs, ...p.controls?.labels, ...p.controls?.tools }
      actions = Object.entries(p.actions).map(([key, id]) => {
        if (key === 'currentMap') return [id.join('.'), tr('Обновить карту'), key, tr('Карта')]
        const item = catalog.actions.find((a) => a[2] === key)
        return [
          Array.isArray(id) ? id.join('.') : id,
          item?.[1] || names[key] || key,
          key,
          item?.[3] || (dock?.[key] ? tr('Станция') : p.controls?.jobs?.[key] ? tr('Задания') : tr('Расширенное управление')),
        ]
      })
    }
    historyKey = demo || Boolean(data.unit) === false ? '' : 'bc6.commands.' + modelId() + '.' + data.unit
    history = emptyHistory()
    storageFailed = false
    loadHistory()
    ++generation
    pending = false
    snapshot = null
    acks = {}
    events = []
    lastError = ''
    changes.clear()
    clearTimeout(timer)
    $('#autoScan').checked = false
    $('#reportText').value = ''
    mode('props')
  }
  const settingNames = { fan: tr('Мощность'), water: tr('Подача воды'), times: tr('Проходы'), mode: tr('Режим уборки') }
  const actionName = key => actions.find(row => row[2] === key)?.[1] || (Object.hasOwn(settingNames, key) ? settingNames[key] : null)
  function dateTime(at) {
    const date = new Date(at)
    const year = date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric'
    return date.toLocaleDateString(bcLocale, { day: 'numeric', month: 'short', year }) + ' · ' + clock(at)
  }
  const emptyHistory = () => ({ latest: {}, recent: [] })
  let historyKey = '', history = emptyHistory(), storageFailed = false

  // В журнал попадают только известные сообщения и числовые коды, без аргументов и сырых ответов.
  function safeError(error) {
    const message = String(error)
    if (Object.hasOwn(english, message) || ['dock.wait', 'remote.unconfirmed'].includes(message) ||
      /^Ошибка miIO -?\d{1,10}\. Проверьте состояние робота\.$/.test(message) ||
      /^Команда отклонена, код -?\d{1,10}\.$/.test(message)) return message
    return 'Не удалось получить подтверждение. Проверьте связь и состояние робота.'
  }
  function loadHistory() {
    if (historyKey === '' || storageFailed) return
    try {
      const stored = JSON.parse(localStorage.getItem(historyKey) || 'null')
      const valid = entry => entry && typeof entry.key === 'string' && typeof entry.ok === 'boolean' &&
        typeof entry.at === 'string' && Number.isFinite(Date.parse(entry.at)) && actionName(entry.key) &&
        Number.isSafeInteger(entry.count) && entry.count > 0
      history = emptyHistory()
      for (const entry of Object.values(stored?.latest ?? {})) {
        if (valid(entry)) history.latest[entry.key] = entry
      }
      if (Array.isArray(stored?.recent)) history.recent = stored.recent.filter(valid).slice(0, 120)
    } catch {
      storageFailed = true
    }
  }
  function commandEvent(entry) {
    const status = entry.ok ? tr('принята') : localizedError(safeError(entry.error))
    return { at: entry.at, event: tr('Команда'), message: actionName(entry.key) + ' · ' + status }
  }
  function journal() {
    return events.filter(item => item.event !== tr('Команда')).concat(history.recent.map(commandEvent))
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 120)
  }
  function refreshHistory() {
    if (current === 'engineering' && view !== 'props') render()
  }
  window.addEventListener('storage', event => {
    if (historyKey && (event.key === historyKey || event.key === null)) {
      loadHistory()
      refreshHistory()
    }
  })
  function forget() {
    if (historyKey) {
      try { localStorage.removeItem(historyKey) } catch {}
    }
    historyKey = ''
    history = emptyHistory()
    acks = {}
    events = events.filter(item => item.event !== tr('Команда'))
    refreshHistory()
  }
  async function record(key, at, ok, error, session) {
    const save = () => {
      if (session !== generation) return
      loadHistory()
      const previous = history.latest[key]
      const entry = { key, at, ok, count: (previous?.count ?? 0) + 1 }
      if (ok === false) entry.error = safeError(error)
      history.latest[key] = previous && previous.at > at ? { ...previous, count: entry.count } : entry
      acks[key] = { at, ok }
      // Фоновое обновление карты не должно вытеснять действия пользователя каждые пять секунд.
      if (key !== 'currentMap') {
        history.recent.unshift(entry)
        history.recent.length = Math.min(history.recent.length, 120)
        events.unshift(commandEvent(entry))
        events.length = Math.min(events.length, 120)
      }
      if (historyKey && storageFailed === false) {
        try { localStorage.setItem(historyKey, JSON.stringify(history)) } catch { storageFailed = true }
      }
      refreshHistory()
    }
    if (historyKey && navigator.locks) {
      let started = false
      try {
        await navigator.locks.request(historyKey, () => {
          started = true
          save()
        })
        return
      } catch {
        if (started) return
      }
    }
    save()
  }
  function request(key, name, args) {
    return track(key, () => invoke(name, args))
  }
  async function track(key, send) {
    if (demo || key == null || actionName(key) == null) return send()
    const session = generation, at = now()
    let ok = false, failure
    try {
      const reply = await send()
      failure = reply?.commandError
      ok = failure == null
      return reply
    } catch (error) {
      failure = error
      throw error
    } finally {
      // Ошибка журнала не должна менять результат команды или вызывать её повтор.
      await record(key, at, ok, failure, session).catch(() => { storageFailed = true })
    }
  }
  function connection(back) {
    log(tr('Связь'), back ? tr('Связь восстановлена') : tr('Робот недоступен'))
    if (current === 'engineering') render()
  }
  $('.tabs').onclick = (e) => {
    const b = e.target.closest('button')
    if (b) mode(b.dataset.view)
  }
  filter.onchange = search.oninput = () => {
    box.scrollTop = 0
    paintRows()
  }
  $('#read').onclick = read
  $('#autoScan').onchange = reschedule
  $('#report').onclick = () => {
    if (!snapshot) return
    const report = {
      application: document.title,
      source: demo ? 'simulation' : 'device',
      lastReadFailed: !!lastError || !online,
      ...snapshot,
      rows: snapshot.rows.map((r) => ({ ...r, parameter: fields.find((f) => f[0] === r.id)?.[1] })),
      commands: acks,
      events,
    }
    $('#reportText').value = JSON.stringify(report, null, 2)
    $('#copied').textContent = ''
    $('#reportView').showModal()
  }
  $('#exitReport').onclick = () => $('#reportView').close()
  $('#reportView').onclose = () => {
    $('#reportText').value = ''
  }
  $('#copyReport').onclick = async () => {
    const text = $('#reportText')
    text.focus()
    text.select()
    try {
      if (!document.execCommand('copy')) await navigator.clipboard.writeText(text.value)
      $('#copied').textContent = tr('Отчёт скопирован')
    } catch {
      $('#copied').textContent = tr('Текст выделен. Нажмите ⌘C, чтобы скопировать.')
    }
  }
  mode('props')
  return {
    show,
    reset,
    request,
    track,
    forget,
    connection,
    get reading() {
      return pending
    },
  }
})()
