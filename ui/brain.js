// Device-scoped, on-Mac estimates. Never mix the demonstration with measured history.
window.brain = (() => {
  const now = () => Date.now(),
    day = 86400000,
    num = (n, unit = '', digits = 1) =>
      Number.isFinite(n) ? Number(n.toFixed(digits)).toLocaleString(bcLocale) + unit : '—'
  const paceText = pace => num(pace == null ? null : pace * areaFactor, ' ' + areaUnit + phrase('/ч', '/h'))
  const usageText = usage => num(usage == null ? null : usage / areaFactor, ' %/' + areaUnit, areaFactor === 1 ? 2 : 3)
  const date = (t) => new Date(t).toLocaleDateString(bcLocale, { day: 'numeric', month: 'short' })
  const median = (values) => {
    const a = values.filter(Number.isFinite).sort((a, b) => a - b)
    return a.length ? (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2 : null
  }
  const line = (parent, tag, text, cl) => {
    const n = document.createElement(tag)
    n.textContent = text
    if (cl) n.className = cl
    parent.append(n)
    return n
  }
  let anchor = null,
    progress = null
  let unit = '',
    ledger = [],
    samples = [],
    active = null,
    lens = 'activity',
    prev = null,
    drawKey = '',
    lastRead = 0,
    latestGeo,
    diag = []
  const key = () => 'bc4.runs.' + unit
  const wearKey = () => data.unit && demo === false ? 'bc6.wear.' + modelId() + '.' + data.unit : null
  function localDay(at) {
    const date = new Date(at)
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / day
  }
  function wearHistory() {
    try {
      const storage = wearKey()
      const history = storage && JSON.parse(localStorage.getItem(storage))
      if (history == null || typeof history !== 'object' || Array.isArray(history)) return {}
      const today = localDay(now())
      for (const [part, readings] of Object.entries(history)) {
        if (Array.isArray(readings) === false || readings.length > 31 || readings.some((row, i) =>
          Array.isArray(row) === false || Number.isInteger(row[0]) === false || row[0] > today ||
          Number.isInteger(row[1]) === false || row[1] < 0 || row[1] > 100 ||
          (i > 0 && (row[0] <= readings[i - 1][0] || row[1] > readings[i - 1][1])))) {
          delete history[part]
          continue
        }
        history[part] = readings.filter(([date]) => date >= today - 30)
        if (history[part].length === 0) delete history[part]
      }
      return history
    } catch {}
    return {}
  }
  function clearWear(part) {
    const storage = wearKey()
    if (storage == null) return
    try {
      if (part == null) localStorage.removeItem(storage)
      else {
        const history = wearHistory()
        delete history[part]
        localStorage.setItem(storage, JSON.stringify(history))
      }
    } catch {}
  }
  function recordWear(snapshot) {
    const storage = wearKey()
    if (storage == null || snapshot.unit !== data.unit || snapshot.items.length === 0) return
    const history = wearHistory()
    const today = localDay(snapshot.at)
    let changed = false
    for (const { k, pct } of snapshot.items) {
      const readings = history[k] ?? []
      const last = readings.at(-1)
      if (last?.[0] === today && last[1] === pct) continue
      // Рост остатка начинает новый цикл обслуживания только для этой детали.
      history[k] = last && pct > last[1] ? [] : readings.filter(([date]) => date < today)
      history[k].push([today, pct])
      changed = true
    }
    if (changed) {
      try { localStorage.setItem(storage, JSON.stringify(history)) } catch {}
    }
  }
  function replacementDate(readings, pct) {
    if (readings == null || readings.length < 3 || pct === 0) return null
    const first = readings[0], last = readings.at(-1)
    const span = last[0] - first[0], used = first[1] - pct
    if (last[1] !== pct || span < 7 || span > 30 || used < 2) return null
    const due = last[0] + Math.ceil(pct * span / used)
    return new Date(due * day).toLocaleDateString(bcLocale, {
      timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric',
    })
  }
  const demoRows = () =>
    Array.from({ length: 12 }, (_, i) => ({
      id: now() - day * (i + 1),
      area: [2702, 2681, 2750, 1942, 2722, 2654][i % 6],
      time: [2340, 2040, 2460, 1800, 2150, 2400][i % 6],
      used: [21, 15, 22, 17, 14, 24][i % 6],
      mode: [3, 1, 3, 2, 1, 3][i % 6],
      job: 1,
      visited: supports('rooms') ? [[12], [10, 12], [12, 13], [11], [10, 13], [12, 14]][i % 6] : [],
      whole: true,
      route: i === 0,
    }))
  function save() {
    if (demo) return
    try {
      localStorage.setItem(
        key(),
        JSON.stringify({ ledger, active }, (k, v) => (k === 'stopPoints' ? undefined : v)),
      )
      return true
    } catch {
      toast(tr('Не удалось сохранить историю на Mac.'))
    }
  }
  function storeMap(id, op, value) {
    return new Promise((ok, no) => {
      const open = indexedDB.open('BlankCleanRoutes', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('routes')
      open.onerror = () => no(open.error)
      open.onsuccess = () => {
        const db = open.result,
          t = db.transaction('routes', op === 'get' ? 'readonly' : 'readwrite'),
          s = t.objectStore('routes')
        const req = op === 'put' ? s.put(value, id) : op === 'delete' ? s.delete(id) : s.get(id)
        t.oncomplete = () => {
          db.close()
          ok(req.result)
        }
        t.onabort = () => {
          db.close()
          no(t.error)
        }
      }
    })
  }
  function reset() {
    const next = demo ? 'sample' + modelId() : 'unit' + (data.unit || 'default')
    if (next === unit) return
    unit = next
    anchor = progress = null
    active = prev = latestGeo = null
    lastRead = 0
    ledger = []
    samples = []
    diag = []
    drawKey = ''
    if (demo) {
      ledger = demoRows()
      samples = Array.from({ length: 26 }, (_, j) => ({
        at: now() - (25 - j) * 41000,
        battery: 100 - Math.round((18 * j) / 25),
        area: Math.round(1640 * (j / 25) ** 1.11),
        time: Math.round((1092 * j) / 25),
        fan: j < 8 ? 1 : 2,
        water: 2,
        status: j === 25 ? 5 : 16,
      }))
      diag = [120, 130, 115, 157, 129, 130, 150, 119, 135, 138, 122, 126].map((delay, i) => ({
        delay,
        ok: i === 6 ? 40 : 42,
        at: now() - 15000 * (11 - i),
      }))
    } else {
      try {
        const item = JSON.parse(localStorage.getItem(key()) || '{}')
        ledger = item.ledger || []
        active = item.active || null
      } catch {}
    }
  }
  function closeRun(complete) {
    if (!active) return
    // The robot keeps cumulative counters through gaps in our battery samples.
    // Only uninterrupted runs qualify for consumption estimates.
    active.completed = complete && active.job !== 10
    if (active.completed && demo === false) profile().controls?.supplyReadings?.({ refresh: true })
    active.whole =
      active.completed && active.fromStart && !active.interrupted && active.time > 60 && active.area > 15
    const scene = latestGeo
    latestGeo = null
    if (active.area > 0 || active.time > 0) {
      const row = { ...active }
      delete row.stopPoints
      ledger.unshift(row)
      if (scene?.path?.length > 1 && localStorage.getItem('bc.record') === 'on') {
        const scope = unit
        const id = scope + '.' + row.id
        storeMap(id, 'put', { ...scene, stopPoints: active.stopPoints || [] })
          .then(() => {
            if (scope === unit && ledger.includes(row)) {
              row.route = true
              save()
              drawKey = ''
              update()
            } else if (scope === unit) storeMap(id, 'delete').catch(() => {})
          })
          .catch(() => toast(tr('Для маршрута не хватило места. Сводка сохранена.')))
      }
      for (const old of ledger.slice(20))
        if (old.route) {
          storeMap(unit + '.' + old.id, 'delete').catch(() => {})
          old.route = false
        }
      ledger = ledger.slice(0, 250)
    }
    active = null
    save()
  }
  function sample(d) {
    reset()
    const t = now()
    const { status, battery, area, time, mode, fan, water, job } = d
    const point = { at: t, status, battery, area, time, fan, water }
    const moving = [4, 16, 17].includes(status)
    if (!moving || !d.cloud || !active) anchor = null
    if (active && (t - active.last > 4 * 3600000 || (moving && time + 15 < active.time))) closeRun(false)
    if (moving && !active && Number.isFinite(time) && Number.isFinite(area)) {
      active = {
        id: t,
        last: t,
        fromStart: time <= 45,
        mode,
        job: job || 0,
        fan,
        area: 0,
        time: 0,
        used: 0,
        roomKey: some ? selected.join(',') : '',
        stops: 0,
      }
      latestGeo = null
      if (!demo && d.cloud && profile().mapIntervalMs == null)
        setTimeout(() => {
          if (!demo && running()) refreshMap()
        }, 400)
    }
    // With no map available, use two independent clocks. Ignore pauses, stale
    // telemetry, missing areas and any gap longer than a few device polls.
    if (
      !active ||
      d.cloud ||
      !moving ||
      job === 10 ||
      !Number.isFinite(time) ||
      !Number.isFinite(area) ||
      area < 0
    ) {
      progress = null
    } else {
      if (
        !progress ||
        progress.run !== active.id ||
        progress.area !== area ||
        t - progress.at > 45000 ||
        time < progress.time
      ) {
        progress = { run: active.id, area, start: t, time, fired: false }
      } else if (!progress.fired && t - progress.start >= 180000 && time - progress.time >= 180) {
        progress.fired = true
        const msg = phrase(
          'Три минуты без прироста площади. Проверьте, не застрял ли робот.',
          'No area progress for three minutes. Check whether the robot is stuck.',
        )
        window.macUI?.trouble(msg)
        toast(msg, 5500)
      }
      progress.at = t
    }
    if (active) {
      const ending = [1, 2, 6, 9, 19, 21].includes(status)
      if (t - active.last > 95000 || (moving && mode != null && active.mode !== mode))
        active.interrupted = true
      if (job === 10) active.job = job
      // Pausing and docking can clear one or both counters. Keep the last
      // measured values. Only accept a final pair from the same run.
      if ((moving || status === 5) && Number.isFinite(area) && area > active.area) active.area = area
      if ((moving || status === 5) && Number.isFinite(time) && time > active.time) active.time = time
      if (
        ending &&
        Number.isFinite(time) &&
        Number.isFinite(area) &&
        time >= active.time &&
        area >= active.area &&
        time - active.time <= (t - active.last) / 1000 + 60
      ) {
        active.time = time
        active.area = area
      }
      if (moving || status === 5) {
        if (
          prev &&
          [4, 16, 17].includes(prev.status) &&
          prev.battery != null &&
          battery != null &&
          t - prev.at < 95000
        )
          active.used += Math.max(0, prev.battery - battery)
        active.last = t
      }
      if (status === 15 && prev?.status !== 15) active.stops++
      if (ending) {
        closeRun(status !== 1 && d.job !== 10)
      } else save()
    }
    lastRead = t
    prev = point
    samples.push(point)
    samples = samples.slice(-480)
    drawKey = ''
  }
  function track(scene) {
    if (!active) return
    const p = scene.bot
    if (p && running() && scene.mm > 0) {
      const t = now()
      const here =
        anchor && t - anchor.at < 52000 && Math.hypot(p[0] - anchor.x, p[1] - anchor.y) * scene.mm < 120
      if (here) {
        active.stillSince ??= now()
        if (now() - active.stillSince > 85000 && !active.stalled) {
          active.stalled = true
          window.macUI?.trouble()
          active.stops++
          if (localStorage.getItem('bc.record') === 'on') {
            active.stopPoints ??= []
            active.stopPoints.push(p.slice(0, 2))
          }
          toast(tr('Положение на карте долго не меняется. Проверьте пылесос и актуальность карты.'))
        }
      } else {
        active.stillSince = t
        anchor = { x: p[0], y: p[1] }
        active.stalled = false
      }
      anchor.at = t
    } else anchor = null
    if (scene.path?.length) latestGeo = scene
  }
  function diagnose(s) {
    reset()
    diag.push({ at: now(), delay: s.durationMs, ok: s.rows.filter((r) => r.state === 'ok').length })
    diag = diag.slice(-200)
    drawKey = ''
  }
  function chart(parent, values, color = '#187af5', timeLabels = []) {
    const valid = values.filter(Number.isFinite)
    if (!valid.length) {
      line(parent, 'p', tr('Появится после первого замера'), 'noData')
      return
    }
    const high = Math.max(...valid),
      low = Math.min(...valid),
      n = values.length
    const pts = values.map((v, i) => [
      n === 1 ? 290 : 5 + (570 * i) / (n - 1),
      high === low ? 56 : 101 - (87 * (v - low)) / (high - low),
    ])
    const ns = 'http://www.w3.org/2000/svg',
      svg = document.createElementNS(ns, 'svg')
    const node = (name, attrs) => {
      const a = document.createElementNS(ns, name)
      for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v)
      svg.append(a)
      return a
    }
    svg.setAttribute('viewBox', '0 0 580 114')
    svg.setAttribute('preserveAspectRatio', 'none')
    for (const y of [14, 57, 101])
      node('path', { d: 'M0 ' + y + 'H580', stroke: 'var(--line)', 'stroke-dasharray': '4 4' })
    for (let i = 0; i < n; i++)
      if (Number.isFinite(values[i])) {
        const [x, y] = pts[i]
        if (i && Number.isFinite(values[i - 1])) {
          const [a, b] = pts[i - 1]
          node('path', {
            d: 'M' + a + ' ' + b + 'L' + x + ' ' + y + 'V112H' + a + 'Z',
            fill: color,
            opacity: '.08',
          })
          node('line', {
            x1: a,
            x2: x,
            y1: b,
            y2: y,
            stroke: color,
            'stroke-width': 3,
            'stroke-linecap': 'round',
          })
        }
        if (n < 50 || i === n - 1) node('circle', { cx: x, cy: y, r: 4, fill: color })
      }
    parent.append(svg)
    let legend = line(parent, 'div', '', 'chartLegend')
    line(legend, 'span', timeLabels[0] || '')
    const hint = line(legend, 'span', num(low) + ' – ' + num(high))
    line(legend, 'span', timeLabels.at(-1) || '')
    svg.onmousemove = (e) => {
      const i = Math.max(0, Math.min(n - 1, Math.round((e.offsetX / svg.clientWidth) * (n - 1))))
      hint.textContent = (timeLabels[i] || '') + ' · ' + num(values[i])
    }
    svg.onmouseleave = () => (hint.textContent = num(low) + ' – ' + num(high))
  }
  function supplySummary(wear, supplies) {
    if (supplies.items.length === 0) {
      line(wear, 'p', supplies.pending
        ? phrase('Читаю ресурс расходников…', 'Reading consumable life…')
        : phrase('Робот не передал данные о расходниках.', 'No consumable readings received.'), 'note')
      return
    }
    const history = wearHistory()
    let learning = false, estimated = false
    for (const { k, n, pct } of supplies.items) {
      const row = line(wear, 'div', '', 'partTime wearRow')
      row.dataset.part = k
      row.classList.toggle('low', pct <= 10)
      line(row, 'span', n)
      const bar = line(row, 'div', '', 'paceBar')
      line(bar, 'b', '').style.width = pct + '%'
      line(row, 'strong', pct + '%')
      const due = replacementDate(history[k], pct)
      if (pct <= 10) line(row, 'small', phrase('Пора обслужить', 'Service due'))
      else if (due) {
        line(row, 'small', '≈ ' + due)
        estimated = true
      } else learning = true
    }
    if (learning) line(wear, 'p', phrase(
      'Для прогноза нужны замеры в три разных дня, минимум неделя наблюдений и снижение ресурса хотя бы на 2 п. п.',
      'Estimates need readings on three days spanning at least a week and a drop of two percentage points.',
    ), 'note')
    else if (estimated) line(wear, 'p', phrase('Оценка по износу за последние 30 дней.', 'Estimated from wear over the last 30 days.'), 'note')
  }
  function summary() {
    const past = ledger.filter((r) => r.whole),
      rate = (r) => (r.time ? (36 * r.area) / r.time : null),
      eff = (r) => (r.area > 0 ? (100 * r.used) / r.area : null)
    const filtered = past.filter(
      (r) =>
        r.mode === data.mode &&
        r.job === (data.job || 0) &&
        (r.roomKey || '') === (active?.roomKey ?? (some ? selected.join(',') : '')),
    )
    const peer = filtered.slice(0, 12)
    const area = median(peer.map((r) => r.area))
    const speed = median(peer.map(rate)),
      use = median(peer.map(eff)),
      pace = rate(data)
    const stats = $('#scores')
    stats.replaceChildren()
    for (const [k, v] of [
      [tr('Завершено'), String(past.length)],
      [tr('Площадь'), areaText(ledger.reduce((a, r) => a + r.area, 0) / 100)],
      [tr('Темп сейчас'), paceText(pace)],
      [tr('Расход заряда'), usageText(active?.area > 100 ? eff(active) : use)],
    ]) {
      const tile = line(stats, 'div', '', 'tile')
      line(tile, 'p', k)
      line(tile, 'strong', v)
    }
    const has = peer.length >= 2 && area && speed
    const doing = running() || data.status === 5
    const predicted = has
      ? Math.round(
          (Math.max(0, area - (doing ? data.area : 0)) * 0.6) /
            (doing && pace && data.time > 120 ? (speed + pace) / 2 : speed),
        )
      : null
    $('#estimate').textContent = has
      ? (doing ? tr('Осталось ≈ ') : tr('Обычно ≈ ')) + Math.max(1, predicted) + tr(' мин')
      : tr('Собираю данные')
    $('#forecast').textContent = has
      ? tr('По похожим уборкам (') +
        peer.length +
        tr('). Типичная площадь ') +
        areaText(area / 100) +
        tr('. Линия показывает длительность в минутах.')
      : tr('Для прогноза нужны две полные уборки того же типа и режима. Оставьте приложение открытым.')
    $('#spark').replaceChildren()
    if (peer.length)
      chart(
        $('#spark'),
        peer
          .slice()
          .reverse()
          .map((r) => r.time / 60),
        '#167bfc',
        peer
          .slice()
          .reverse()
          .map((r) => date(r.id)),
      )
    const notes = $('#advice')
    notes.replaceChildren()
    const note = (title, body) => {
      const row = line(notes, 'div', '', 'hintRow')
      line(row, 'h3', title)
      line(row, 'p', body)
    }
    if (active?.stalled)
      note(
        tr('Положение не меняется'),
        tr('Проверьте, не застрял ли робот. Карта может обновляться с задержкой.'),
      )
    if (data.faults?.length && data.status === 15) note(tr('Ошибка устройства'), faultSummary(data.faults))
    if (
      doing &&
      has &&
      use &&
      data.battery != null &&
      (use * Math.max(0, area - data.area)) / 100 > data.battery - 15
    )
      note(tr('Возможна подзарядка'), tr('По прошлым уборкам до конца маршрута может не хватить заряда.'))
    if (has && pace && data.time > 90)
      note(
        tr('Темп уборки'),
        Math.abs(Math.round((pace / speed - 1) * 100)) +
          '% ' +
          (pace >= speed ? tr('выше') : tr('ниже')) +
          tr(' обычного для этого режима.'),
      )
    if (past.length >= 3) {
      const stats = [1, 2, 3, 4]
        .map((m) => {
          const a = past.filter((r) => r.mode === m && r.job === data.job)
          return [m, a.length >= 2 ? median(a.map(eff)) : null]
        })
        .filter((a) => a[1] > 0)
        .sort((a, b) => a[1] - b[1])
      if (stats.length >= 2)
        note(
          tr('Меньший расход заряда'),
          modes[stats[0][0] - 1][1] + ' · ' + usageText(stats[0][1]) + tr(' по истории.'),
        )
    }
    const stops = ledger.slice(0, 10).reduce((n, r) => n + (r.stops || 0), 0)
    if (stops)
      note(tr('Возможные задержки'), tr('За последние сеансы отмечено остановок или ошибок · ') + stops)
    if (!notes.children.length)
      note(
        tr('Наблюдение'),
        online
          ? tr('Оценки появятся по мере накопления данных на Mac.')
          : tr('Показаны последние данные до потери связи.'),
      )
    const cmp = $('#modesCompare')
    cmp.replaceChildren()
    const all = modes.map((m, i) => past.filter((r) => r.mode === i + 1)),
      speeds = all.map((a) => median(a.map(rate))),
      max = Math.max(1, ...speeds)
    all.forEach((list, i) => {
      const row = line(cmp, 'div', '', 'compareRow')
      line(row, 'span', modes[i][1])
      const bar = line(row, 'div', '', 'paceBar')
      line(bar, 'b', '').style.width = ((speeds[i] || 0) / max) * 100 + '%'
      line(row, 'strong', paceText(speeds[i]))
      line(row, 'small', usageText(median(list.map(eff))))
    })
    const wear = $('#wear')
    wear.replaceChildren()
    const supplies = profile().controls?.supplyReadings?.()
    if (supplies) return supplySummary(wear, supplies)
    const daily = healthUI.dailyHours(past)
    for (const [k, name] of [
      ['brush', tr('Основная щётка')],
      ['side', tr('Боковая щётка')],
      ['filter', tr('Фильтр')],
      ['mop', tr('Салфетки')],
    ]) {
      if (!(k + 'Hours' in profile().read)) continue
      const row = line(wear, 'div', '', 'between partTime')
      const h = data[k + 'Hours']
      line(row, 'span', name)
      line(
        row,
        'strong',
        num(h, tr(' ч')) +
          (Number.isFinite(h) && h >= 0 && daily > 0 && h / daily < 3650
            ? ' · ≈ ' + date(now() + day * Math.ceil(h / daily))
            : ''),
      )
    }
    line(
      wear,
      'p',
      wear.children.length
        ? tr('Оценка по часам ресурса и частоте уборок за последние 30 дней.')
        : phrase(
            'У этого профиля нет счётчиков ресурса в часах.',
            'This model profile has no remaining-hour counters.',
          ),
      'note',
    )
  }
  function importRoborock(expectedUnit, records) {
    reset()
    if (demo || data.provider !== 'roborock' || expectedUnit !== data.unit || unit !== 'unit' + expectedUnit)
      throw tr('Сеанс подключения завершён.')
    const next = [...ledger]
    const added = new Set()
    for (const { id, time, area } of records.slice(0, 20)) {
      if (
        ![id, time, area].every(Number.isSafeInteger) ||
        id < 946684800000 ||
        id > now() ||
        time <= 0 ||
        time > 86400 ||
        id + time * 1000 > now() + 90000 ||
        area <= 0 ||
        area > 1000000
      )
        continue
      // The robot timestamps the actual start. Local recording may have begun
      // later. Preserve local telemetry, route keys and the active session.
      const same = (r) =>
        r.id === id ||
        (r.source !== 'roborock' &&
          ((r.id >= id - 30000 &&
            r.id < id + time * 1000 &&
            Math.abs((r.last || r.id + r.time * 1000) - (id + time * 1000)) < 120000) ||
            (Math.abs(r.id - id) < 90000 && Math.abs(r.time - time) < 90 && Math.abs(r.area - area) < 100)))
      if (active && same(active)) continue
      const match = next.find(same)
      if (match) {
        if (match.source !== 'roborock' && match.job !== 10 && !activityUI.valid(match, now())) {
          const fixed = { ...match, time, area, completed: true, source: 'roborock', robotStart: id }
          next[next.indexOf(match)] = fixed
          added.add(fixed)
        }
        continue
      }
      if (next.length >= 250 || next.some((r) => r.robotStart === id)) continue
      const row = {
        id,
        last: id + time * 1000,
        time,
        area,
        job: 1,
        whole: false,
        completed: true,
        source: 'roborock',
        stops: 0,
      }
      next.push(row)
      added.add(row)
    }
    const kept = next.sort((a, b) => b.id - a.id).slice(0, 250)
    const count = kept.filter((r) => added.has(r)).length
    if (!count) return 0
    const old = ledger
    ledger = kept
    if (!save()) {
      ledger = old
      throw tr('Не удалось сохранить историю на Mac.')
    }
    drawKey = ''
    update()
    return count
  }
  function history() {
    const list = $('#runs')
    list.replaceChildren()
    $('#clearHistory').disabled = demo || (ledger.length === 0 && Object.keys(wearHistory()).length === 0)
    if (!ledger.length) line(list, 'p', tr('Нет записанных уборок. Записи появятся после завершения сеанса.'))
    for (const r of ledger) {
      const row = line(list, 'div', '', 'runRow')
      line(
        row,
        'strong',
        date(r.id) +
          ' · ' +
          new Date(r.id).toLocaleTimeString(bcLocale, { hour: '2-digit', minute: '2-digit' }),
      )
      line(
        row,
        'span',
        (modes[r.mode - 1]?.[1] || tr('Уборка')) +
          (r.source === 'roborock'
            ? ' · Roborock'
            : r.whole
              ? ''
              : activityUI.valid(r, now())
                ? phrase(' · по счётчикам', ' · robot counters')
                : tr(' · фрагмент')) +
          (r.stops ? tr(' · задержки ') + r.stops : ''),
      )
      line(row, 'span', areaText(r.area / 100, 2))
      line(row, 'span', num(r.time / 60, tr(' мин'), 0))
      line(row, 'span', num(r.used, ' %'))
      if (r.route) {
        const b = line(row, 'button', tr('▶ Повтор'))
        b.onclick = async () => {
          try {
            const g = demo ? atlas.sample : await storeMap(unit + '.' + r.id, 'get')
            if (g) atlas.history(g)
            else toast(tr('Маршрут недоступен.'))
          } catch {
            toast(tr('Не удалось прочитать запись.'))
          }
        }
      } else line(row, 'small', tr('Без карты'))
    }
  }
  function live() {
    const plot = $('#charts')
    plot.replaceChildren()
    const time = (at) => new Date(at).toLocaleTimeString(bcLocale)
    $('#liveTime').textContent = online
      ? tr('Последний замер · ') +
        time(Math.max(lastRead, diag.at(-1)?.at || 0, samples.at(-1)?.at || 0) || now())
      : tr('Нет связи')
    for (const [label, k, m, u, series] of [
      [tr('Заряд'), 'battery', 1, ' %', samples],
      [tr('Убрано'), 'area', 0.01 * areaFactor, ' ' + areaUnit, samples],
      [tr('Мощность'), 'fan', 1, ' / 4', samples],
      [tr('Подача воды'), 'water', 1, ' / 3', samples],
      [tr('Время диагностики'), 'delay', 1, tr(' мс'), diag],
      [
        tr('Ответы диагностики'),
        'ok',
        1,
        ' / ' +
          (modelId() === baseModel
            ? 44
            : profile().kind === 'miio'
              ? 5
              : Object.keys(profile().read).filter((k) => !['object', 'rooms'].includes(k)).length),
        diag,
      ],
    ]) {
      const tile = line(plot, 'div', '', 'tile'),
        hdr = line(tile, 'div', '', 'between'),
        values = series.slice(-120).map((s) => (s[k] == null ? null : s[k] * m))
      line(hdr, 'h3', label)
      line(hdr, 'strong', num(values.at(-1), u, 2))
      chart(
        tile,
        values,
        k === 'battery' || k === 'ok' ? '#19a674' : '#1683fa',
        series.slice(-120).map((s) => time(s.at)),
      )
    }
  }
  function refreshHealth(snapshot) {
    recordWear(snapshot)
    if (lens !== 'health' && lens !== 'summary') return
    drawKey = ''
    update()
  }
  function update() {
    reset()
    if (current !== 'insights') return
    const key = [
      unit,
      lens,
      lastRead,
      online,
      ledger.length,
      diag.length,
      data.mode,
      new Date().toDateString(),
    ].join('/')
    if (drawKey === key) return
    drawKey = key
    $('#brainSub').textContent = demo
      ? tr('Демо · примеры данных')
      : online
        ? tr('Расчёт на Mac · только записанные сеансы')
        : tr('Нет связи · последние показания')
    for (const b of $$('[data-lens]')) {
      const on = b.dataset.lens === lens
      b.classList.toggle('selected', on)
      b.setAttribute('aria-pressed', String(on))
      $('#' + b.dataset.lens).hidden = !on
    }
    ;({
      activity: () => activityUI.paint(ledger, unit),
      health: () => healthUI.paint(ledger),
      summary,
      ledger: history,
      live,
    })[lens]()
  }
  $('#clearHistory').onclick = async () => {
    if (
      demo ||
      !(await window.confirmAction(
        tr('Очистить историю?'),
        tr(
          'Сводки, маршруты и история износа этого устройства будут удалены. Отдельно сохранённый план останется на Mac. Это действие необратимо.',
        ),
      ))
    )
      return
    for (const row of ledger) if (row.route) await storeMap(unit + '.' + row.id, 'delete')
    ledger = []
    clearWear()
    offline.clearHistory()
    save()
    drawKey = ''
    update()
  }
  for (const b of $$('[data-lens]'))
    b.onclick = () => {
      lens = b.dataset.lens
      $('#insights .scrollBody').scrollTop = 0
      drawKey = ''
      update()
    }
  $('#liveButton').onclick = () => {
    lens = 'live'
    tabTo('insights')
  }
  reset()
  async function lastPlan() {
    if (demo || unit !== 'unit' + data.unit) return
    const row = ledger.find((r) => r.route)
    if (!row) return
    const scene = await storeMap(unit + '.' + row.id, 'get')
    if (scene?.blocks?.length) return { scene, at: row.last || row.id, history: true }
  }
  function routes() {
    reset()
    const scope = unit
    return ledger
      .filter((row) => row.route)
      .slice(0, 20)
      .map((row) => ({
        at: row.last || row.id,
        whole: row.whole,
        job: row.job,
        read: () => storeMap(scope + '.' + row.id, 'get'),
      }))
  }
  return { sample, update, refreshHealth, clearWear, track, diagnose, storeMap, lastPlan, routes, importRoborock }
})()
