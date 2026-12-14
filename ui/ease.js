// Connection health is based on status requests, never on a guessed radio signal.
const ease = (() => {
  const t = (ru, en) => (bcLanguage === 'ru' ? ru : en)
  let samples = [],
    problem = '',
    relocated = false,
    editing
  function thumb(id) {
    const pic = document.createElement('span')
    pic.className = 'devicePic'
    pic.setAttribute('aria-hidden', 'true')
    if (!id) pic.classList.add('unknown')
    else if (id.startsWith('roborock.')) pic.classList.add('graphite')
    else if (id.startsWith('dreame.')) pic.classList.add('pearl')
    if (
      models[id]?.actions?.dust ||
      dreameModels[id] ||
      movaModels[id] ||
      trouverModels[id]?.layout === 'gen5'
    )
      pic.classList.add('tower')
    return pic
  }
  function tab(next) {
    const tray = $('#tabs')
    tray.dataset.step = next
    $('#modal').scrollTop = 0
    if (!$('#pairing').hidden)
      $('#modalTitle').textContent = {
        nearby: tr('Добавить робота'),
        local: t('Подключение по Wi-Fi', 'Connect over Wi-Fi'),
        qr: 'Xiaomi Home',
        dreame: 'Dreamehome',
        mova: 'MOVAhome',
        trouver: 'TROUVER',
        ...partnerNames,
        roborock: 'Roborock',
      }[next]
    $('#saveline').hidden = next === 'nearby'
  }
  function editName() {
    const input = $('#nicknameValue')
    editing = data.unit
    input.value = fleet.bots.get(editing)?.alias || ''
    input.placeholder = t('Имя робота', 'Robot name') + ' · ' + profile().name
    $('#modalTitle').textContent = input.value || profile().name
    $('#nickname').hidden = !editing
    $('#nickname button').disabled = true
  }
  function init() {
    $('#localNote').textContent = t(
      'Или выберите приложение, в котором уже есть робот',
      'Or choose the app your robot is paired with',
    )
    $('#manual span').textContent = t('Подключить вручную · IP и токен', 'Connect manually · IP and token')
    $('[data-tab=nearby] span').textContent = t('Все способы', 'All options')
    $('#nicknameValue').setAttribute(
      'aria-label',
      t('Имя робота на этом компьютере', 'Robot name on this computer'),
    )
    $('#nicknameValue').oninput = () => ($('#nickname button').disabled = false)
    $('#nickname button').textContent = t('Сохранить', 'Save')
    $('#nickname').onsubmit = (e) => {
      e.preventDefault()
      const bot = fleet.bots.get(editing)
      if (!bot || demo || data.unit !== editing || authBusy) return
      const value = $('#nicknameValue')
        .value.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '')
        .trim()
        .slice(0, 30)
      bot.alias = value || undefined
      const saved = fleet.persist()
      editName()
      fleet.paint()
      if (!saved && bot.slot) {
        response(
          t(
            'Не удалось записать имя на этом компьютере. Изменение действует до выхода.',
            'Could not save this name on your computer. The change applies until you quit.',
          ),
        )
        return
      }
      response(
        !value
          ? t('Возвращено название модели.', 'Model name restored.')
          : bot.slot
            ? t('Имя сохранено на этом компьютере.', 'Name saved on this computer.')
            : t(
                'Имя задано для текущего сеанса. Для сохранения включите автовход.',
                'Name set for this session. Save the connection to keep it.',
              ),
      )
    }
  }
  function advice(error, method) {
    const msg = String(error)
    if (/друго|изменил|different|mismatch/i.test(msg))
      return t(
        'Обновите поиск и сверьте модель. Подключение к другому устройству заблокировано.',
        'Refresh discovery and check the model. Connection to another device was blocked.',
      )
    if (/связке ключей|хранилищ|keychain|vault/i.test(msg))
      return t(
        'Разблокируйте системное хранилище и повторите вход.',
        'Unlock the system vault and sign in again.',
      )
    if (/ист[её]к|expired|авторизац/i.test(msg))
      return t(
        'Откройте «Добавить ещё робота» и войдите в аккаунт заново.',
        'Choose Add another robot and sign in again.',
      )
    if (/код из письма|verification code|письм|почт|email/i.test(msg))
      return t(
        'Проверьте адрес почты и используйте последний код из письма.',
        'Check your email address and use the latest code.',
      )
    if (/регион|region|паро[л]|password/i.test(msg))
      return t(
        'Выберите регион, в котором зарегистрирован аккаунт, и проверьте вход в приложении производителя.',
        'Use your account’s region and check that you can sign in to the vendor app.',
      )
    if (accountTab(method))
      return t(
        'Проверьте интернет и статус робота в приложении производителя.',
        'Check your internet connection and the robot in its mobile app.',
      )
    if (/токен|token/i.test(msg))
      return t(
        'Проверьте, что токен принадлежит этому роботу. После сброса Wi-Fi он может измениться.',
        'Check that the token belongs to this robot. Resetting Wi-Fi can change it.',
      )
    return ''
  }
  function begin(d) {
    samples = []
    relocated = !!d.relocated
    problem = ''
  }
  function record(ok, ms, manual, moved, err) {
    // Background vendor polls can be served entirely from an in-memory cache.
    if (!isAccount(data.provider) || manual || !ok)
      samples = [...samples.slice(-7), ok ? Math.max(1, Math.round(ms)) : null]
    if (moved) relocated = true
    problem = ok
      ? ''
      : advice(err, data.provider) ||
        t(
          'Проверьте питание робота и общую сеть Wi-Fi. BlankClean сам ищет новый IP по идентификатору робота.',
          'Check power and Wi-Fi on both devices. BlankClean looks for the same robot at a new IP automatically.',
        )
  }
  function paint() {
    if (demo) {
      $('#badge').removeAttribute('data-quality')
      $('#badge').title = ''
      return
    }
    const cloud = isAccount(data.provider) || data.viaXiaomi,
      good = samples.filter(Number.isFinite).sort((a, b) => a - b)
    const mid = Math.floor(good.length / 2)
    const median = good.length % 2 ? good[mid] : Math.round((good[mid - 1] + good[mid]) / 2),
      lost = samples.length - good.length
    const state = !online
      ? 'offline'
      : !good.length
        ? 'initial'
        : lost
          ? 'loss'
          : median > (cloud ? 3000 : 1000)
            ? 'slow'
            : 'good'
    const title = {
      offline: t('Нет связи', 'Offline'),
      initial: t('Есть связь', 'Connected'),
      loss: t('Есть пропуски', 'Intermittent'),
      slow: t('Долгий отклик', 'Slow response'),
      good: t('Стабильный отклик', 'Responsive'),
    }[state]
    const score =
      good.length && online ? median + t(' мс', ' ms') + ' · ' + good.length + '/' + samples.length : ''
    $('#badge').dataset.quality = state
    $('#badge').title = [title, score].filter(Boolean).join(' · ')
    if (!panel.open || $('#paired').hidden) return
    const quality = $('#quality')
    quality.dataset.state = state
    quality.querySelector('strong').textContent = title
    quality.querySelector('small').textContent = score
    quality.querySelector('p').textContent = !online
      ? problem || t('Проверяю подключение…', 'Checking connection…')
      : (relocated ? t('Новый IP подтверждён. ', 'New IP verified. ') : '') +
        (!good.length
          ? t('Нажмите ↻ для замера времени ответа.', 'Press ↻ to measure response time.')
          : state === 'loss'
            ? t('Часть проверок без ответа. Проверьте сеть.', 'Some checks failed. Check your network.')
            : state === 'slow'
              ? t(
                  'Ответ задерживается. Проверьте сеть и повторите замер.',
                  'Delayed response. Check your network and measure again.',
                )
              : cloud
                ? t(
                    'Время ручного обновления и число успешных проверок.',
                    'Manual refresh time and successful checks.',
                  )
                : t(
                    'Время ответа и число успешных проверок по Wi-Fi.',
                    'Response time and successful Wi-Fi checks.',
                  ))
  }
  function failure(error, method) {
    response(error)
    const hint = advice(error, method)
    if (hint) $('#response').textContent += ' ' + hint
  }
  return { failure, init, tab, thumb, paint, record, begin, advice, editName }
})()
