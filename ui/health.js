window.healthUI = (() => {
  const t = phrase
  const parts = [
    ['brush', 'brush-cleaning', tr('Основная щётка')],
    ['side', 'fan', tr('Боковая щётка')],
    ['filter', 'wind', tr('Фильтр')],
    ['detergent', 'droplet', phrase('Моющее средство', 'Detergent')],
    ['mop', 'droplets', tr('Салфетки')],
  ]
  const days = 86400000
  const usable = (r) => r.whole && r.job !== 10 && r.time > 0 && r.area > 0 && r.id <= Date.now()
  const value = (n, limit = Infinity) => (Number.isFinite(n) && n >= 0 && n <= limit ? n : null)
  function dailyHours(rows) {
    const recent = rows.filter((r) => usable(r) && r.id > Date.now() - 30 * days && r.time <= days / 1000)
    if (recent.length < 3) return 0
    const first = new Date(Math.min(...recent.map((r) => r.id)))
    first.setHours(0, 0, 0, 0)
    const span = Math.min(30, Math.ceil((Date.now() - first.getTime()) / days))
    if (span < 3) return 0
    return recent.reduce((h, r) => h + r.time / 3600, 0) / span
  }
  function energy(rows) {
    // Compare only like-for-like runs. Exclude missing charge samples and tiny trips.
    const groups = new Map()
    for (const r of rows) {
      if (!usable(r) || r.area < 500 || !(r.used > 0) || r.used > 100) continue
      const key = JSON.stringify([r.mode, r.fan, r.job, r.roomKey || ''])
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push((r.used * 100) / r.area)
    }
    const list = [...groups.values()].sort((a, b) => b.length - a.length)[0] || []
    const median = (a) => a.slice().sort((x, y) => x - y)[1]
    if (list.length < 3) return null
    const rate = median(list.slice(0, 3))
    return {
      rate,
      series: list.slice(0, 12).reverse(),
      change: list.length < 6 ? null : Math.round(100 * (rate / median(list.slice(3, 6)) - 1)),
    }
  }
  const counters = () => parts.filter(([k]) => k in profile().read || k + 'Hours' in profile().read)
  function readings() {
    return counters()
      .map(([k, g, n]) => ({ k, g, n, pct: value(data[k], 100), hours: value(data[k + 'Hours']) }))
      .filter((v) => demo || !isAccount(data.provider) || v.pct != null || v.hours != null)
  }
  function paint(rows) {
    const supplies = profile().controls?.supplyReadings?.()
    const visible = supplies?.items ?? readings()
    const read = visible.filter((v) => v.pct != null)
    const avg = read.length ? Math.round(read.reduce((s, v) => s + v.pct, 0) / read.length) : null
    const low = visible.filter((v) => (v.pct != null && v.pct <= 10) || v.hours === 0)
    const next = visible.filter((v) => v.hours != null).sort((a, b) => a.hours - b.hours)[0]
    const daily = dailyHours(rows)
    const left = next && daily ? Math.ceil(next.hours / daily) : null
    const faults = activeFaultCodes()
    const issue = data.status === 15 || faults.length > 0
    $('#healthName').textContent =
      profile().name +
      ' · ' +
      (demo ? tr('Демо') : online ? t('На связи', 'Connected') : t('Последние данные', 'Last readings'))
    const life = data.provider === 'roborock' && data.lifetime
    const total = $('#rrLifetime')
    total.hidden = !life
    total.textContent = life
      ? [
          t('Всего уборок · ', 'Total cleans · ') + life.count,
          life.area != null && areaText(life.area, 0),
          life.seconds != null && Math.round(life.seconds / 3600).toLocaleString(bcLocale) + t(' ч', ' h'),
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
    const dial = $('#lifeDial')
    dial.style.setProperty('--arc', (avg || 0) + '%')
    dial.style.setProperty('--glow', low.length ? 'var(--warn)' : 'var(--ok)')
    $('#lifeDial strong').textContent = avg == null ? '—' : avg + '%'
    const headline = $('#healthText h2')
    headline.textContent = issue
      ? t('Проверьте робота', 'Check the robot')
      : low.length
        ? t('Пора обслужить', 'Service due')
        : next && left != null && left <= 3650
          ? t('До замены ≈ ', 'Replacement in ≈ ') + left + t(' дн.', ' days')
          : read.length
            ? t('Ресурс расходников', 'Remaining life')
            : supplies?.pending
              ? t('Читаю ресурс расходников…', 'Reading consumable life…')
              : t('Нет показаний ресурса', 'No supply readings')
    headline.style.color = issue ? 'var(--red)' : low.length ? 'var(--warn)' : 'var(--ink)'
    const first = next || [...read].sort((a, b) => a.pct - b.pct)[0]
    $('#healthText p').textContent = issue
      ? faults.length
        ? (profile().controls?.alerts ? '' : t('Коды ошибок · ', 'Fault codes · ')) + faultSummary(faults)
        : t('Робот сообщил об ошибке.', 'Robot reported an error.')
      : low.length
        ? low.map((r) => r.n).join(' · ')
        : first
          ? first.n +
            ' · ' +
            (first.hours != null ? first.hours + tr(' ч') : first.pct + '%') +
            t(' до замены', ' left')
          : visible.length || supplies?.pending
            ? t('Дождитесь следующего опроса.', 'Waiting for the next poll.')
            : supplies
              ? t('Робот не передал данные о расходниках.', 'No consumable readings received.')
              : t(
                  'Эта модель не передаёт ресурс в BlankClean.',
                  'No supply counters for this model in BlankClean.',
                )
    $('#healthText small').textContent = read.length
      ? t('Кольцо показывает средний остаток ресурса.', 'Ring shows average remaining life.') +
        (!issue && !low.length && left != null && left <= 3650
          ? t(' Прогноз по уборкам за 30 дней.', ' Estimate based on the last 30 days.')
          : '')
      : t('Оценка доступна при наличии данных.', 'An estimate requires readings.')
    $('#items').hidden = !visible.length
    $('#items').replaceChildren(
      ...visible.map(({ g, n, pct, hours, k }) => {
        const el = document.createElement('div')
        el.className = 'part'
        el.dataset.part = k
        el.innerHTML =
          '<div class="ring">' + icon(g) + '</div><div><h3></h3><strong></strong><small></small><p></p></div>'
        el.style.setProperty('--pct', (pct || 0) + '%')
        el.style.setProperty(
          '--color',
          pct == null ? 'var(--off)' : pct <= 10 ? 'var(--warn)' : 'var(--accent)',
        )
        el.querySelector('h3').textContent = n
        el.querySelector('strong').textContent = pct == null ? '—' : pct + '%'
        el.querySelector('small').textContent = hours == null ? '' : hours + tr(' ч')
        const due = hours != null && daily > 0 ? Math.ceil(hours / daily) : null
        el.querySelector('p').textContent =
          due != null && due < 3650
            ? t('Замена ≈ ', 'Replace ≈ ') +
              new Date(Date.now() + due * days).toLocaleDateString(bcLocale, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : pct == null
              ? t('Нет данных', 'No data')
              : pct <= 10
                ? t('Пора заменить', 'Replace soon')
                : t('По счётчику робота', 'Robot counter')
        return el
      }),
    )
    const charge = value(data.battery, 100),
      stats = energy(rows)
    $('#batteryCard h3').textContent = t('Заряд аккумулятора', 'Battery charge')
    $('#batteryCard span').textContent = charge == null ? '—' : charge + '%'
    $('#energyMeter').style.setProperty('--charge', (charge || 0) + '%')
    const trend = $('#batteryTrend')
    trend.replaceChildren()
    trend.hidden = !stats
    if (stats) {
      const max = Math.max(...stats.series)
      for (const rate of stats.series) {
        const bar = document.createElement('div')
        bar.style.height = (100 * rate) / max + '%'
        bar.title = (rate / areaFactor).toLocaleString(bcLocale, { maximumFractionDigits: 2 }) + (' %/' + areaUnit)
        trend.append(bar)
      }
      trend.setAttribute(
        'aria-label',
        t(
          'Расход заряда по похожим уборкам, от старых к новым',
          'Battery use on comparable runs, oldest to newest',
        ),
      )
    }
    $('#batteryCard p').textContent = stats
      ? t('Расход заряда · ', 'Battery use · ') +
        (stats.rate / areaFactor).toLocaleString(bcLocale, { maximumFractionDigits: 2 }) +
        (' %/' + areaUnit) +
        (stats.change == null
          ? t(' по трём похожим уборкам', ' across three similar runs')
          : '  ·  ' +
            (stats.change > 0 ? '+' : '') +
            stats.change +
            t('% к предыдущим трём уборкам', '% vs the previous three runs'))
      : t(
          'Для оценки расхода нужны три похожие полные уборки от ' + areaText(5) + '.',
          'Battery use requires three similar full runs of at least ' + areaText(5) + '.',
        )
    $('#device').textContent = demo
      ? t('Демонстрационные данные', 'Sample readings')
      : !online
        ? tr('Нет связи · последние показания')
        : t('Прошивка ', 'Firmware ') +
          (data.fw || '—') +
          ' · ' +
          (issue
            ? t('Ошибка', 'Fault')
            : wasRead('faults')
              ? t('Нет активных ошибок', 'No active faults')
              : t('Коды ошибок недоступны', 'Fault codes unavailable'))
  }
  $('#healthProfile').onclick = compatUI.show
  return { paint, dailyHours, readings, hasCounters: () => counters().length > 0 }
})()
