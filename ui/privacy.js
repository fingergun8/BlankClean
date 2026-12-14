const phrase = (ru, en) => (bcLanguage === 'ru' ? ru : en)
window.privacyUI = (() => {
  let stats,
    timer,
    saving = false,
    presented = false,
    request = 0
  const root = $('#macPanel'),
    local = $('#localOnly')
  const onOff = (v) => (v ? tr('Включено') : tr('Выключено'))
  const put = (id, text) => {
    $('#' + id).textContent = text
  }
  function paint() {
    const blocked = !!stats?.blocked,
      vendor = data.viaXiaomi ? 'Xiaomi Home' : isAccount(data.provider) && vendorName(data.provider)
    for (const node of [
      $('#easyQR'),
      $('#cardQR'),
      $('[data-tab=qr]'),
      $('[data-tab=dreame]'),
      $('[data-tab=mova]'),
      $('[data-tab=trouver]'),
      ...Object.keys(partnerNames).map((key) => $('[data-tab=' + key + ']')),
      $('[data-tab=roborock]'),
    ])
      node.hidden = blocked
    $('#tabs').classList.toggle('localMode', blocked)
    $('#localNote').hidden = blocked
    $('#blockedHint').hidden = !blocked
    if (!root.open || $('#privacyPane').hidden) return
    local.checked = blocked
    local.disabled = saving || !stats
    put(
      'privacyTitle',
      blocked
        ? phrase('Облако заблокировано', 'Cloud blocked')
        : vendor
          ? vendor + ' · Beta'
          : data.cloud && !demo
            ? phrase('Загрузка карт включена', 'Map updates enabled')
            : phrase('Прямое управление', 'Direct control'),
    )
    put(
      'privacyLead',
      blocked
        ? phrase('Доступна домашняя сеть', 'Home network only')
        : vendor
          ? data.provider === 'roborock'
            ? phrase(
                'Roborock может передавать команды через облако',
                'Roborock may route commands through the cloud',
              )
            : phrase('Команды передаются через облако ', 'Commands go through the cloud service ') + vendor
          : phrase('Команды идут по Wi-Fi прямо на робота', 'Commands go directly to the robot over Wi-Fi'),
    )
    put('privacyLink', demo ? tr('Демо') : online ? vendor || phrase('Локально', 'Local') : tr('Нет связи'))
    $('#privacyMap').previousElementSibling.textContent = mapLabel('Карта из Xiaomi Home')
    put('privacyMap', blocked ? phrase('Запрещено', 'Blocked') : onOff(!demo && data.cloud))
    put(
      'privacyPlan',
      demo
        ? '—'
        : offline.savedPlan
          ? phrase('На компьютере', 'On this computer')
          : phrase('Нет копии', 'No copy'),
    )
    put('privacyRoutes', onOff($('#recordMaps').checked))
    put(
      'privacyKey',
      demo
        ? '—'
        : savedLogin
          ? phrase('В хранилище ОС', 'System vault')
          : phrase('До выхода', 'This session'),
    )
    put(
      'requestCount',
      stats
        ? ['login', 'maps', 'xiaomi', 'mova', 'dreame', 'roborock', 'trouver', ...Object.keys(partnerNames)].reduce(
            (sum, key) => sum + (stats[key] || 0),
            0,
          )
        : '—',
    )
    put(
      'requestSplit',
      stats
        ? phrase('Вход ', 'Sign-in ') +
            stats.login +
            phrase('  ·  Карта ', '  ·  Maps ') +
            stats.maps +
            (stats.xiaomi ? '  ·  Xiaomi Home ' + stats.xiaomi : '') +
            (stats.mova ? '  ·  MOVAhome ' + stats.mova : '') +
            (stats.dreame ? '  ·  Dreamehome ' + stats.dreame : '') +
            (stats.roborock ? '  ·  Roborock ' + stats.roborock : '') +
            ['trouver', ...Object.keys(partnerNames)]
              .filter((k) => stats[k])
              .map((k) => '  ·  ' + vendorName(k) + ' ' + stats[k])
              .join('')
        : phrase('Счётчик недоступен', 'Counter unavailable'),
    )
  }
  async function refresh(blocked = null) {
    if (saving) return
    const action = blocked !== null,
      token = ++request
    if (action) {
      saving = true
      local.disabled = true
      put('macMsg', phrase('Применяем настройку…', 'Applying setting…'))
    }
    try {
      const result = await invoke('cloud_privacy', { blocked })
      if (token !== request) return
      if (typeof result?.blocked !== 'boolean') return
      const changed = result.blocked !== stats?.blocked
      stats = result
      window.updateUI?.privacy()
      $('#loadMap').hidden = result.blocked
      if (changed && !demo && !data.cloud) lanUI.localMap()
      if (action && result.blocked) {
        version++
        clearTimeout(loadTimer)
        mapBusy = false
        cancelQR()
        try {
          for (const k of Object.keys(localStorage))
            if (k.startsWith('bc6.map.')) {
              if (cloudSlot(k.slice('bc6.map.'.length))) localStorage.setItem(k, 'off')
              else localStorage.removeItem(k)
            }
        } catch {}
        if (isAccount(data.provider) || data.viaXiaomi) await disconnectRobot(true)
        if (data.xiaomiMode) data.xiaomiMode = 'local'
        if (!demo) {
          data.cloud = false
          if (roomsFromMap(profile())) {
            data.rooms = []
            delete data.mapStamp
            selected = []
            some = false
          }
          atlas.leave()
          atlas.reset()
          offline.reset()
          mapSrc = ''
          mapView()
          lanUI.localMap()
          offline.restore()
          update()
        }
      }
      if (action)
        put(
          'macMsg',
          result.blocked
            ? phrase('Облачные подключения остановлены.', 'Cloud connections stopped.')
            : phrase(
                'Доступ разрешён. Загрузку карты можно включить в подключении.',
                'Allowed. Enable map updates in Connection.',
              ),
        )
    } catch (e) {
      if (action) put('macMsg', localizedError(e))
    } finally {
      if (action) saving = false
      paint()
    }
  }
  function tab(privacy = false) {
    clearInterval(timer)
    const page = privacy === 'updates' ? 'updates' : privacy ? 'privacy' : 'general'
    for (const id of ['general', 'privacy', 'updates']) {
      const selected = page === id
      $('#' + id + 'Pane').hidden = !selected
      $('#' + id + 'Tab').classList.toggle('selected', selected)
      $('#' + id + 'Tab').setAttribute('aria-pressed', String(selected))
    }
    put('macMsg', '')
    root.scrollTop = 0
    if (page === 'updates') window.updateUI?.paint()
    if (page === 'privacy') {
      paint()
      refresh()
      timer = setInterval(() => refresh(), 2200)
    }
  }
  root.addEventListener('close', () => {
    clearInterval(timer)
    tab(false)
  })
  $('#generalTab').onclick = () => tab(false)
  $('#privacyTab').onclick = () => tab(true)
  $('#updatesTab').onclick = () => tab('updates')
  local.onchange = () => refresh(local.checked)
  const goQR = () => {
    if (stats?.blocked || authBusy) return
    changeTab('qr')
    $('#region').focus()
  }
  $('#easyQR').onclick = $('#cardQR').onclick = goQR
  function suggest(hits) {
    if (presented || current !== 'overview') return
    const match = hits.find((e) => models[e.model])
    const panel = $('#nearbyCard')
    const n = hits.length
    putCard(
      'strong',
      n > 1
        ? phrase('Устройств рядом · ', 'Nearby devices · ') + n
        : models[match?.model]?.name || tr('Устройство miIO'),
    )
    panel.querySelector('.devicePic')?.remove()
    if (n === 1) panel.prepend(ease.thumb(match?.model))
    putCard('em', phrase('Настроить подключение', 'Set up connection'))
    function putCard(t, v) {
      panel.querySelector(t).textContent = v
    }
    panel.hidden = false
    presented = true
    panel.onclick = () => openPanel()
    setTimeout(() => {
      panel.hidden = true
    }, 11000)
  }
  function validate() {
    const a = $('#ip')
      .value.trim()
      .split('.')
      .map((v) => (/^\d{1,3}$/.test(v) ? Number(v) : NaN))
    const good =
      a.length === 4 &&
      a.every((n) => n >= 0 && n <= 255) &&
      (a[0] === 10 ||
        (a[0] === 172 && a[1] >= 16 && a[1] <= 31) ||
        (a[0] === 192 && a[1] === 168) ||
        (a[0] === 169 && a[1] === 254))
    const ok = /^[a-f0-9]{32}$/i.test($('#token').value.trim())
    put(
      'localCheck',
      !good
        ? tr('Укажите локальный адрес в домашней сети.')
        : !ok
          ? tr('Нужен токен miIO из 32 шестнадцатеричных символов.')
          : phrase(
              'Формат верный. Проверим связь с роботом при подключении.',
              'Valid format. The connection is verified when you connect.',
            ),
    )
    $('#localCheck').classList.toggle('valid', good && ok)
    return good && ok
  }
  $('#token').oninput = validate
  $('#local').addEventListener('invalid', () => validate(), true)
  function hint(error) {
    if (/токен|модел[ьи]/i.test(String(error)) && !stats?.blocked)
      return phrase(
        'Попробуйте войти через Xiaomi Home в регионе владельца.',
        'Try Xiaomi Home with the owner’s region.',
      )
    if (/IP|сети|отве|Wi-Fi/i.test(String(error)))
      return phrase(
        'Обновите список «Рядом» и проверьте, что Wi-Fi не гостевой.',
        'Refresh Nearby and check that Wi-Fi is not a guest network.',
      )
    return ''
  }
  refresh()
  return {
    paint,
    tab,
    suggest,
    validate,
    hint,
    get ready() {
      return !!stats
    },
    get blocked() {
      return !!stats?.blocked
    },
  }
})()
