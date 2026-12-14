// Map access and command routing are independent. Session credentials stay native.
window.xiaomiUI = (() => {
  const t = phrase
  const labels = {
    auto: t('Авто', 'Auto'),
    local: 'Wi-Fi',
    cloud: t('Облако', 'Cloud'),
  }
  const descriptions = {
    auto: t(
      'Дома команды идут по Wi-Fi. Если робот недоступен в сети, BlankClean подключится через Xiaomi Home.',
      'Uses Wi-Fi at home and switches to Xiaomi Home when the robot is out of reach.',
    ),
    local: t('Команды идут напрямую по домашней сети.', 'Commands stay on the home network.'),
    cloud: t(
      'Управление через Xiaomi Home из любой сети. Пульт и инженерный режим доступны только по Wi-Fi.',
      'Control from any network through Xiaomi Home. Manual driving and engineering mode require Wi-Fi.',
    ),
  }
  const modes = Object.keys(labels)
  const qr = $('#qrRoute'),
    connected = $('#xiaomiRoute')
  let qrMode = 'auto',
    switching = false
  function select(root, mode) {
    for (const b of root.querySelectorAll('button')) {
      const match = b.dataset.route === mode
      b.classList.toggle('selected', match)
      b.setAttribute('aria-pressed', String(match))
    }
    root.querySelector('p').textContent = descriptions[mode]
  }
  for (const root of [qr, connected]) {
    const title = t('Управление', 'Control')
    root.querySelector('strong').textContent = title
    const group = root.querySelector('.seg')
    group.setAttribute('aria-label', title)
    for (const mode of modes) {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.route = mode
      b.textContent = labels[mode]
      b.onclick = () => {
        if (root === connected) return change(mode)
        qrMode = mode
        select(qr, qrMode)
        for (const ip of $$('#devices input[data-cloud]')) ip.hidden = mode === 'cloud'
      }
      group.append(b)
    }
  }
  $('#qr > p').textContent = t(
    'Выберите регион Xiaomi Home и подтвердите вход по QR-коду на телефоне. Совместимыми роботами можно управлять через интернет.',
    'Select your Xiaomi Home region and scan the QR code on your phone. Compatible robots support control over the internet.',
  )
  function choices(devices) {
    qr.hidden = !devices.some((d) => d.cloudControl)
    qrMode = 'auto'
    select(qr, qrMode)
  }
  function paint() {
    connected.hidden = !data.xiaomiMode || demo || !!window.privacyUI?.blocked
    if (connected.hidden) return
    select(connected, data.xiaomiMode)
    for (const b of connected.querySelectorAll('button'))
      b.disabled =
        switching || polling || authBusy || busy || armed || awaiting || mapBusy || engineering.reading
  }
  function sync(previous) {
    if (data.viaXiaomi && ['remote', 'engineering'].includes(current)) {
      current = 'overview'
      engineering.show(current)
    }
    if (!!previous !== !!data.viaXiaomi) {
      ease.begin(data)
      $('#advancedPanel').close()
      $('#stationPanel').close()
    }
  }
  async function change(mode) {
    if (
      switching ||
      polling ||
      authBusy ||
      busy ||
      armed ||
      awaiting ||
      mapBusy ||
      engineering.reading ||
      demo ||
      window.privacyUI?.blocked ||
      !data.xiaomiMode ||
      data.xiaomiMode === mode
    )
      return
    const unit = data.unit,
      epoch = version
    switching = true
    pausePanel(true)
    response(t('Проверяю подключение…', 'Checking connection…'))
    try {
      const result = await invoke('xiaomi_mode', { unit, mode })
      if (epoch !== version || data.unit !== unit || result.unit !== unit || result.model !== data.model)
        return
      const previous = data.viaXiaomi
      data = normalizeRooms(result)
      version++
      online = true
      lanUI.resetRetry()
      selected = selected.filter((id) => data.rooms?.some((r) => r.id === id))
      if (!data.rooms?.length) some = false
      sync(previous)
      clearTimeout(loadTimer)
      atlas.reset()
      mapSrc = ''
      mapView()
      if (data.cloud) refreshMap(true)
      else {
        lanUI.localMap()
        offline.restore()
      }
      response(
        result.saveFailed
          ? t(
              'Режим изменён до выхода. Сохранить его не удалось.',
              'Mode changed for this session only. Could not save it.',
            )
          : data.viaXiaomi
            ? t('Подключено через Xiaomi Home', 'Connected through Xiaomi Home')
            : tr('Подключён по Wi-Fi'),
      )
    } catch (e) {
      response(e)
    } finally {
      switching = false
      pausePanel(false)
      update()
    }
  }
  return {
    paint,
    sync,
    choices,
    descriptions,
    get qrMode() {
      return qrMode
    },
  }
})()
