// The native updater owns the endpoint, signature checks and the verified download.
// The UI schedules checks only while the application is open.
window.updateUI = (() => {
  const t = phrase,
    settings = $('#macPanel'),
    alert = $('#updateAlert')
  const checkMinutes = 30,
    checkInterval = checkMinutes * 60 * 1000,
    native = window.__TAURI__?.app
  const get = (k) => {
    try {
      return localStorage.getItem('updates.' + k)
    } catch {
      return null
    }
  }
  function set(k, v) {
    try {
      localStorage.setItem('updates.' + k, String(v))
    } catch {
      toast(t('Не удалось сохранить настройку.', 'Could not save setting.'))
    }
  }
  const automatic = $('#autoUpdate'),
    prefetch = $('#prefetchUpdate')
  automatic.checked = get('auto') !== 'off'
  prefetch.checked = get('prefetch') === 'on'
  let versionLabel = document.title.replace(/^BlankClean v?/, '')
  let item = null,
    phase = '',
    problem = '',
    checked = 0,
    progress = 0,
    epoch = 0
  let intent = 0,
    next = 0,
    timer,
    dismissedVersion = '',
    wasBlocked,
    started = false,
    retry = false,
    background = false
  const blocked = () => !privacyUI.ready || privacyUI.blocked
  const idle = () =>
    !busy &&
    !armed &&
    !awaiting &&
    !authBusy &&
    !mapBusy &&
    (demo || (!running() && (!online || [1, 2, 9].includes(data.status))))
  const snoozed = () => item && get('deferred') === item.version && Number(get('until')) > Date.now()
  const pending = () => !!item && !blocked() && !snoozed()
  const text = (id, value) => {
    const el = $(id)
    if (el.textContent !== value) el.textContent = value
  }
  const time = (ts) => new Date(ts).toLocaleTimeString(t('ru', 'en'), { hour: '2-digit', minute: '2-digit' })
  const messages = {
    blocked: t(
      'Обновления отключены в режиме «Только локальная сеть».',
      'Updates are disabled in local network only mode.',
    ),
    unavailable: t(
      'Список обновлений пока недоступен на GitHub.',
      'The update feed is not available on GitHub yet.',
    ),
    invalid: t(
      'Неверные данные релиза. Повторите проверку позже.',
      'Invalid release information. Check again later.',
    ),
    network: t(
      'Нет ответа от GitHub. Проверьте подключение к интернету.',
      'GitHub did not respond. Check your internet connection.',
    ),
    signature: t(
      'Подпись или версия пакета не совпадает. Установка отменена.',
      'Signature or version mismatch. Installation cancelled.',
    ),
    stale: t('Пакет изменился. Проверьте обновления заново.', 'Package changed. Check for updates again.'),
    install: t(
      'Не удалось установить обновление. Проверьте права доступа и свободное место.',
      'Installation failed. Check permissions and free space.',
    ),
    save: t(
      'Не удалось сохранить RPM. Проверьте доступ к папке загрузок и свободное место.',
      'Could not save the RPM. Check your Downloads folder permissions and free space.',
    ),
    unsupported: t(
      'Для этого формата установки нужно обновление вручную.',
      'This installation format requires manual updates.',
    ),
    busy: t('Дождитесь завершения текущей операции.', 'Wait for the current operation to finish.'),
  }
  text('#updatesTab span', t('Обновления', 'Updates'))
  text('#checkUpdate span', t('Проверить', 'Check now'))
  text('#reviewUpdate', t('Посмотреть', 'Review'))
  text('#updateLater', t('Завтра', 'Tomorrow'))
  for (const [id, title] of [
    ['#snoozeUpdate', t('Напомнить завтра', 'Remind me tomorrow')],
    ['#hideUpdate', t('Закрыть', 'Close')],
  ]) {
    $(id).title = title
    $(id).setAttribute('aria-label', title)
  }
  automatic.previousElementSibling.textContent = t('Проверять автоматически', 'Check automatically')
  prefetch.previousElementSibling.textContent = t('Загружать в фоне', 'Download in the background')
  text(
    '#scheduleHint',
    t(
      `При запуске и каждые ${checkMinutes} минут, пока BlankClean открыт.`,
      `At launch and every ${checkMinutes} minutes while BlankClean is open.`,
    ),
  )
  const installHint = t(
    'Пакет хранится до выхода из приложения. Установку нужно подтвердить. Во время уборки она отложена.',
    'Downloads are held until you quit. Installation requires your approval after cleaning.',
  )
  const rpmHint = t(
    'BlankClean проверит подпись Tauri и сохранит RPM в папку загрузок. Установка через DNF выполняется вручную.',
    'BlankClean will verify the Tauri signature and save the RPM to Downloads. Install it manually with DNF.',
  )
  text(
    '#updateSource span',
    t('GitHub Releases · Проверка цифровой подписи', 'GitHub Releases · Digital signature verification'),
  )
  function paint() {
    const working = !!phase,
      offline = blocked(),
      available = !!item && !offline
    $('#mac').classList.toggle('hasUpdate', pending())
    $('#updatesTab').classList.toggle('hasUpdate', pending())
    // A refresh, a cleaning job or another dialog can temporarily obscure an unread offer.
    if (pending() && settings.open && !$('#updatesPane').hidden && !document.hidden)
      dismissedVersion = item.version
    if (!available || snoozed() || settings.open || !idle()) alert.hidden = true
    text('#buildLabel', t('Версия ', 'Version ') + versionLabel + ' · ' + platform.name)
    $('#macPanel .dismiss').disabled = phase === 'install'
    $('#settingsTabs').inert = phase === 'install'
    $('#checkUpdate').disabled = working || offline
    $('#checkUpdate').classList.toggle('checking', phase === 'check')
    automatic.disabled = offline || phase === 'install'
    prefetch.disabled = automatic.disabled || !automatic.checked
    $('#releaseCard').hidden = !available
    let report = offline
      ? messages.blocked
      : problem
        ? messages[problem]
        : phase === 'check'
          ? t('Проверяю GitHub…', 'Checking GitHub…')
          : phase === 'download'
            ? t('Загрузка · ', 'Downloading · ') + progress + '%'
            : phase === 'install'
              ? t('Устанавливаю обновление…', 'Installing update…')
              : available
                ? !idle()
                  ? t(
                      'Установка будет доступна после завершения работы робота.',
                      'Installation will be available when the robot is idle.',
                    )
                  : item.ready
                    ? t('Подпись проверена. Можно установить.', 'Signature verified. Ready to install.')
                    : snoozed()
                      ? t('Напоминание отложено до завтра.', 'Reminder set for tomorrow.')
                      : t('Доступно обновление', 'Update available')
                : checked
                  ? t('Новых стабильных версий нет', 'No newer stable releases')
                  : t('Обновления BlankClean', 'BlankClean updates')
    const rpm = available && item.manualRpm
    const saved = rpm && !!item.rpmFile
    text('#installHint', rpm ? rpmHint : installHint)
    if (rpm && !problem) {
      if (phase === 'install') report = t('Сохраняю RPM…', 'Saving RPM…')
      else if (!working && saved) report = t('RPM сохранён в папку загрузок', 'RPM saved to Downloads')
      else if (!working && idle() && item.ready)
        report = t('Подпись Tauri проверена', 'Tauri signature verified')
    }
    if (!native) report = t('Откройте приложение BlankClean.', 'Open the BlankClean app.')
    else if (!privacyUI.ready) report = t('Проверка настроек сети…', 'Checking network preferences…')
    text('#updateReport span', report)
    text(
      '#updateReport small',
      checked && !working && !problem && !offline ? t('Проверено в ', 'Checked at ') + time(checked) : '',
    )
    if (!available) return
    text('#nextVersion', 'BlankClean ' + item.version)
    text(
      '#packageSize',
      (item.size / 1048576).toLocaleString(t('ru', 'en'), { maximumFractionDigits: 1 }) + t(' МБ', ' MB'),
    )
    text(
      '#releaseNotes',
      item.notes || t('Новая стабильная версия BlankClean.', 'A new stable BlankClean release.'),
    )
    $('#downloadProgress').hidden = phase !== 'download'
    $('#downloadProgress').value = progress
    $('#updateLater').disabled = phase === 'install' || snoozed()
    $('#rpmGuide').hidden = !rpm
    $('#rpmGuide code').hidden = !saved
    text(
      '#rpmGuide p',
      saved
        ? t(
            'Скопируйте команду и закройте BlankClean. Откройте терминал в папке загрузок и выполните команду.',
            'Copy the command and quit BlankClean. Run it in a terminal in Downloads.',
          )
        : t(
            'Установите RPM вручную через DNF. BlankClean не запросит пароль.',
            'Install the RPM manually with DNF. BlankClean will not ask for your password.',
          ),
    )
    text('#rpmGuide code', saved ? 'sudo dnf install ./' + item.rpmFile : '')
    text(
      '#rpmGuide small',
      t(
        'Если система требует подпись OpenPGP, не отключайте проверку. Используйте AppImage или дождитесь подписанного RPM.',
        'If your system requires an OpenPGP signature, keep verification enabled. Use AppImage or wait for a signed RPM.',
      ),
    )
    $('#applyUpdate').disabled = working || !idle()
    $('#applyUpdate').hidden = !!saved
    $('#copyRpm').hidden = !saved
    text('#copyRpm', t('Скопировать команду', 'Copy command'))
    text(
      '#applyUpdate',
      rpm
        ? t('Сохранить RPM', 'Save RPM')
        : item.ready
          ? t('Установить и перезапустить', 'Install and restart')
          : t('Обновить сейчас', 'Update now'),
    )
  }
  function announce() {
    if (!background || !pending() || dismissedVersion === item.version || !idle() || $('dialog[open]')) return
    if (!alert.hidden && alert.dataset.version === item.version) return
    alert.dataset.version = item.version
    text('#updateAlert strong', t('Доступна версия ', 'BlankClean update · ') + item.version)
    text('#updateAlert p', t('Откройте список изменений.', 'See what’s new in this version.'))
    alert.hidden = false
    if ($('#alerts').checked && get('notified') !== item.version) {
      set('notified', item.version)
      invoke('desktop', {
        message: { kind: 'notice', text: $('#updateAlert strong').textContent, language: bcLanguage },
      }).catch(() => {})
    }
  }
  function schedule() {
    clearTimeout(timer)
    if (blocked() || !native) return
    let at = automatic.checked ? next : Infinity
    if (snoozed()) at = Math.min(at, Number(get('until')))
    if (Number.isFinite(at))
      timer = setTimeout(wake, Math.max(1000, Math.min(checkInterval, at - Date.now())))
  }
  function wake() {
    if (blocked() || !native) return
    if (automatic.checked && Date.now() >= next && !phase) return check(false)
    paint()
    announce()
    schedule()
  }
  function error(code) {
    problem = Object.hasOwn(messages, code) ? code : 'network'
    if (['invalid', 'signature', 'stale'].includes(problem)) item = null
  }
  async function check(manual) {
    if (phase || blocked() || !native || (!manual && !automatic.checked)) return
    const id = epoch
    phase = 'check'
    problem = ''
    paint()
    let success = false
    try {
      const latest = await invoke('check_update')
      if (epoch !== id) return
      if (latest && (!latest.version || !Number.isFinite(latest.size))) throw 'invalid'
      // Keep the command visible across automatic checks, without fetching a second copy.
      if (!manual && latest?.manualRpm && item?.rpmFile && latest.version === item.version)
        latest.rpmFile = item.rpmFile
      item = latest || null
      checked = Date.now()
      retry = false
      success = true
      background = automatic.checked
      if (manual && item) set('until', 0)
    } catch (e) {
      if (epoch !== id) return
      error(e)
      retry = problem === 'network'
    } finally {
      if (epoch === id) {
        phase = ''
        next = Date.now() + checkInterval
        paint()
        announce()
        schedule()
      }
    }
    if (success && background && item && !item.ready && !item.rpmFile && prefetch.checked) await download()
  }
  async function download() {
    if (!item || phase || blocked()) return false
    const id = epoch,
      selected = item
    phase = 'download'
    progress = 0
    problem = ''
    paint()
    try {
      await invoke('download_update', { version: selected.version })
      if (id !== epoch || item !== selected) return false
      selected.ready = true
      return true
    } catch (e) {
      if (id === epoch) error(e)
      return false
    } finally {
      if (id === epoch) {
        phase = ''
        paint()
        schedule()
      }
    }
  }
  $('#applyUpdate').onclick = async () => {
    if (!item || item.rpmFile || phase || blocked() || !idle()) return
    const selected = item,
      approval = ++intent
    const yes = await confirmAction(
      selected.manualRpm
        ? t('Сохранить RPM?', 'Save the RPM?')
        : t('Обновить BlankClean?', 'Update BlankClean?'),
      'BlankClean ' +
        selected.version +
        ' · ' +
        (selected.manualRpm
          ? rpmHint
          : t(
              'После проверки подписи приложение установит обновление и перезапустится.',
              'After verification, BlankClean will install the update and restart.',
            )),
    )
    if (!yes || selected !== item || !idle() || blocked() || phase) return
    if (!selected.ready && !(await download())) return
    // A user may close Settings, start cleaning or enable local-only during download.
    if (
      approval !== intent ||
      !settings.open ||
      $('#updatesPane').hidden ||
      !idle() ||
      blocked() ||
      selected !== item ||
      phase ||
      !selected.ready
    )
      return
    phase = 'install'
    problem = ''
    paint()
    try {
      const result = await invoke('install_update', { version: selected.version })
      if (selected.manualRpm && selected === item) {
        if (typeof result !== 'string' || !/^BlankClean-\d+\.\d+\.\d+(-\d+)?\.rpm$/.test(result))
          throw 'invalid'
        selected.rpmFile = result
        selected.ready = false
        phase = ''
        paint()
        schedule()
        $('#rpmGuide code').focus()
      }
    } catch (e) {
      selected.ready = false
      phase = ''
      error(e)
      paint()
    }
  }
  $('#copyRpm').onclick = async () => {
    const code = $('#rpmGuide code')
    if (!item?.rpmFile || code.hidden || blocked()) return
    const range = document.createRange()
    range.selectNodeContents(code)
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    try {
      if (!document.execCommand('copy')) await navigator.clipboard.writeText(code.textContent)
      toast(t('Команда скопирована', 'Command copied'))
    } catch {
      toast(t('Нажмите Ctrl+C, чтобы скопировать команду.', 'Press Ctrl+C to copy the command.'))
    }
  }
  function snooze() {
    if (!item) return
    intent++
    set('deferred', item.version)
    set('until', Date.now() + 86400000)
    dismissedVersion = ''
    background = true
    paint()
    schedule()
  }
  $('#snoozeUpdate').onclick = $('#updateLater').onclick = snooze
  $('#hideUpdate').onclick = () => {
    if (item) dismissedVersion = item.version
    alert.hidden = true
  }
  $('#reviewUpdate').onclick = () => {
    if ($('dialog[open]') || busy || armed || authBusy) return
    alert.hidden = true
    settings.showModal()
    privacyUI.tab('updates')
  }
  $('#checkUpdate').onclick = () => check(true)
  automatic.onchange = () => {
    set('auto', automatic.checked ? 'on' : 'off')
    if (!automatic.checked) {
      background = false
      alert.hidden = true
      set('until', 0)
    } else next = 0
    wake()
  }
  prefetch.onchange = () => {
    set('prefetch', prefetch.checked ? 'on' : 'off')
    if (prefetch.checked && automatic.checked && item && !item.rpmFile && !item.ready) download()
  }
  function privacy() {
    if (!privacyUI.ready || !native) return
    if (wasBlocked === privacyUI.blocked && started) return
    wasBlocked = privacyUI.blocked
    started = true
    epoch++
    item = null
    phase = ''
    problem = ''
    checked = 0
    dismissedVersion = ''
    next = 0
    retry = false
    clearTimeout(timer)
    paint()
    if (!wasBlocked && automatic.checked) timer = setTimeout(wake, 2500)
  }
  window.addEventListener('online', () => {
    if (retry) next = 0
    wake()
  })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wake()
  })
  settings.addEventListener('close', () => intent++)
  document.addEventListener('close', announce, true)
  settings.addEventListener('cancel', (e) => {
    if (phase === 'install') e.preventDefault()
  })
  $('#settingsTabs').addEventListener('click', () => {
    intent++
  })
  if (native) {
    native
      .getVersion()
      .then((s) => {
        versionLabel = s
        paint()
      })
      .catch(() => {})
    window.__TAURI__.event
      ?.listen('update-progress', (e) => {
        if (phase === 'download') {
          progress = e.payload
          paint()
        }
      })
      .catch(() => {})
  }
  paint()
  privacy()
  return {
    paint,
    privacy,
    wake,
    stateChanged() {
      if (item) {
        if (!idle()) intent++
        paint()
        announce()
      }
    },
    get notified() {
      return pending()
    },
  }
})()
