;(() => {
  const t = (ru, en) => (bcLanguage === 'ru' ? ru : en)
  const care = {
    sideBrush: t('Снимайте намотанные волосы. Меняйте щётку каждые 3 месяца или раньше, если щетинки загнулись.',
      'Remove wrapped hair. Replace every 3 months or sooner if the bristles bend.'),
    rollBrush: t('Очищайте валик и торцы от волос. Рекомендуемый интервал замены — 6 месяцев.',
      'Clear hair from the roller and its ends. Replace every 6 months.'),
    filter: t('Очищайте фильтр контейнера от пыли. Меняйте его каждые 3 месяца или при снижении тяги.',
      'Clear dust from the bin filter. Replace every 3 months or if suction drops.'),
    mop: t('Меняйте салфетки каждые 3 месяца или раньше, если они износились и оставляют разводы.',
      'Replace pads every 3 months or sooner if worn pads leave streaks.'),
    dustbag: t('Проверьте заполнение мешка. Меняйте его примерно раз в 75 дней или по мере заполнения.',
      'Check the bag and replace it about every 75 days or when full.'),
    mopCleaningTrough: t('Раз в 2 недели удаляйте осадок и крупный мусор из поддона, чтобы не засорился слив.',
      'Clear debris from the tray every 2 weeks to prevent drain clogs.'),
    filterScreen: t('Ежемесячно очищайте сетку от мусора. Повреждённую сетку замените.',
      'Clean debris from the screen monthly. Replace a damaged screen.'),
    engineSensor: t('Ежемесячно протирайте окна датчиков мягкой сухой тканью.',
      'Wipe the sensor windows with a soft dry cloth monthly.'),
    baseStationOutlet: t('Раз в полгода проверяйте и очищайте отверстие подачи воды для мойки салфеток и поддона.',
      'Every 6 months, check and clean the water outlet used to wash the pads and tray.'),
  }
  function supplies(box, parts, names, { element, section, button, reset, send }) {
    box.append(element('h4', t('Ресурс расходников', 'Consumable life')))
    for (const [part, pct] of Object.entries(parts).sort((a, b) => a[1] - b[1])) {
      const card = section(box, names[part], part)
      const link = box.lastElementChild
      const meter = element('progress')
      meter.max = 100
      meter.value = pct
      meter.setAttribute('aria-label', names[part])
      if (pct <= 15) meter.className = 'low'
      link.insertBefore(meter, link.lastChild)
      link.insertBefore(element('strong', pct + '%'), link.lastChild)
      card.append(element('p', t('Осталось ', 'Remaining ') + pct + '%'), meter.cloneNode(),
        element('p', care[part]))
      if (supports('resetPart'))
        card.append(button(reset, () => send('resetPart', part, names[part] + ' · ' + pct + '% · ' +
          t('Подтвердите замену или обслуживание.', 'Confirm replacement or maintenance.'))))
    }
    if (!Object.keys(parts).length) box.append(element('p', t('Робот не передал данные о расходниках.', 'No consumable readings received.')))
  }

  const steps = [
    [t('Модуль подачи и слива', 'Refill and drain kit'),
      t('Модуль не обнаружен. Проверьте подключение его кабеля питания и перезапустите станцию.',
        'Kit not detected. Check the power cable to the kit and restart the dock.')],
    [t('Наполнение бака', 'Clean tank filling'),
      t('Проверьте подачу воды, запорный кран, тройник и направление установки редуктора давления.',
        'Check the water supply, shutoff valve, tee connection and pressure regulator direction.')],
    [t('Выпуск чистой воды', 'Clean water outlet'),
      t('Верх модуля должен быть вровень с верхом станции. Если он установлен правильно, обратитесь в сервис.',
        'The kit should sit flush with the top of the dock. Contact support if it is seated correctly.')],
    [t('Откачка грязной воды', 'Wastewater suction'),
      t('Проверьте трубку в поддоне, герметичность крышки бака и наличие обратного клапана.',
        'Check the tray suction tube, waste tank lid seal and check valve.')],
    [t('Слив грязной воды', 'Wastewater drainage'),
      t('Проверьте подключение шланга к сливу, отсутствие засора и направление обратного клапана.',
        'Check the drain hose connection, clear any blockage and check the valve direction.')],
    [t('Насос модуля', 'Kit pump'),
      t('Проверьте подключение питания станции и модуля. Если ошибка повторится, обратитесь в сервис.',
        'Check power to the dock and kit. If the error persists, contact support.')],
  ]
  const passed = t('Проверка пройдена', 'Check passed')
  const noDock = t('Нет связи со станцией', 'No dock connection')
  function reading(key) {
    if (key === 'plumbed' && wasRead(key) && typeof data.plumbed === 'boolean')
      return data.plumbed
        ? { text: t('Установлен', 'Installed'), level: 'available' }
        : { text: t('Не установлен', 'Not installed') }
    if (key === 'waterCheck' && wasRead(key) && typeof data.waterCheck === 'boolean')
      return data.waterCheck
        ? { text: t('Выполняется', 'Running'), level: 'listed' }
        : { text: t('Не выполняется', 'Idle') }
    if (key !== 'checkStep') return

    const report = data.waterReport
    if (report && report.code !== 0) {
      const problem = report.code === 249 ? noDock : steps[report.step - 1]?.[0]
      const error = t('Ошибка ', 'Error ') + report.code
      return { text: problem ? error + ' · ' + problem : error, level: 'pending' }
    }
    const step = report?.step
    if (step >= 1 && step <= steps.length) {
      const number = t('Этап ' + step + ' из ', 'Step ' + step + ' of ') + steps.length
      return { text: number + ' · ' + steps[step - 1][0], level: 'listed' }
    }
    if (wasRead('plumbed') && data.plumbed === false)
      return { text: t('Модуль не установлен', 'Module not installed') }
    if (step === 7) return { text: passed, level: 'available' }
    if (step === 0 && data.waterCheck !== true)
      return { text: t('Проверка не выполняется', 'No check in progress') }
  }

  let observed
  function plumbing(rows, element) {
    const report = data.waterReport
    if (!report || (report.step === 0 && report.code === 0)) {
      observed = null
      return
    }
    const { step, code } = report
    if (observed?.unit !== data.unit || observed.step !== step || observed.code !== code)
      observed = { unit: data.unit, step, code, since: Date.now() }
    const failed = code !== 0
    const complete = step === 7 && !failed
    const headline = failed ? t('Ошибка ', 'Error ') + code : complete
      ? passed : step + ' / ' + steps.length
    const state = element('dd', headline)
    if (failed) state.className = 'warning'
    rows.push(element('dt', t('Проверка воды', 'Water check')), state)
    if (step > 0 && (step < 7 || complete)) {
      steps.forEach(([label], i) => {
        const mark = i + 1 < step ? '✓' : i + 1 > step ? '—' : failed ? '×' : '…'
        const status = element('dd', mark)
        if (mark === '×') status.className = 'warning'
        rows.push(element('dt', (i + 1) + '. ' + label), status)
      })
    }
    let hint
    if (code === 249) hint = t('Нет связи со станцией. Верните робот на базу для зарядки.',
      'Dock communication failed. Return the robot to the dock to charge.')
    else if (failed) hint = steps[step - 1]?.[1]
    else if (!complete && Date.now() - observed.since > 210000)
      hint = t('Этап длится дольше 3,5 минут. Проверьте станцию, отмените проверку и повторите её.',
        'This step has taken over 3½ minutes. Check the dock, cancel the check and try again.')
    if (hint) {
      const advice = element('dd', hint)
      advice.style.gridColumn = '1 / -1'
      advice.style.textAlign = 'start'
      rows.push(advice)
    }
  }

  async function watchVoice(code, node, call, valid) {
    node.setAttribute('role', 'status')
    node.textContent = t('Ожидание голосового пакета…', 'Waiting for the voice pack…')
    const active = () => valid() && node.isConnected && node.closest('.servicePage')?.hidden === false
    const end = Date.now() + 120000
    while (active() && Date.now() < end) {
      await new Promise(resolve => setTimeout(resolve, 3000))
      if (!active()) return
      if (busy || authBusy || awaiting || !online) continue
      try {
        const { state } = await call('voiceInfo', {})
        if (!active()) return
        if (state.current === code) {
          node.textContent = t('Робот подтвердил установку.', 'The robot confirmed installation.')
          return
        }
        if (state.target === code) node.textContent = t('Пакет запрошен. Ожидаю установки…', 'Pack requested. Waiting for installation…')
      } catch {
        break
      }
    }
    if (active()) node.textContent = t('Установка не подтверждена. Проверьте голосовой пакет ещё раз.',
      'Installation unconfirmed. Check the voice pack again.')
  }
  window.deermaService = { supplies, plumbing, reading, watchVoice }
})()
