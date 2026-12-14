// Home geometry and recorded runs stay on this computer. Nothing here issues a device command.
window.coverageUI = (() => {
  const txt = phrase,
    dialog = $('#lab'),
    canvas = $('#labCanvas'),
    ctx = canvas.getContext('2d')
  const day = 86400000
  const items = {
    sofa: [txt('Диван', 'Sofa'), 1950, 900, '#8aafe4'],
    bed: [txt('Кровать', 'Bed'), 1650, 2050, '#b3c2d8'],
    table: [txt('Стол', 'Table'), 1350, 800, '#c7a781'],
    plant: [txt('Растение', 'Plant'), 490, 490, '#51b899'],
  }
  let frame,
    photo,
    mode,
    unit,
    epoch,
    key,
    pins = [],
    scope = 0,
    grid,
    loaded = [],
    runs = [],
    sizes = [],
    skip = 0,
    choice = new Set()
  const prefs = () => 'bc.layout.' + (demo ? 'demo' : data.unit)
  const layout = (f) =>
    JSON.stringify([
      f.width,
      f.height,
      f.mm,
      f.bounds || null,
      ...new Set(
        (f.blocks || [])
          .map((b) => b[4])
          .filter((k) => k > 0)
          .sort((a, b) => a - b),
      ),
    ])
  const valid = () => dialog.open && unit === (demo ? 'demo' : data.unit) && epoch === version
  const label = (id) => data.rooms?.find((r) => r.id === id)?.name || txt('Комната ', 'Room ') + id
  const names = () =>
    JSON.stringify((data.rooms || []).map((r) => [r.id, r.name]).sort((a, b) => a[0] - b[0]))
  let roomStamp = ''
  const linked = () => supports('rooms') && data.rooms?.length && roomStamp === names()
  const read = (id) => {
    try {
      return (JSON.parse(localStorage.getItem(prefs()) || '{}')[id] || []).filter(
        (p) =>
          (p.kind === 'pin' || Object.hasOwn(items, p.kind)) && Number.isFinite(p.x) && Number.isFinite(p.y),
      )
    } catch {
      return []
    }
  }
  function save() {
    if (!valid()) return
    try {
      const obj = JSON.parse(localStorage.getItem(prefs()) || '{}')
      delete obj[key]
      if (pins.length) obj[key] = pins
      localStorage.setItem(prefs(), JSON.stringify(Object.fromEntries(Object.entries(obj).slice(-5))))
    } catch {
      $('#labFoot').textContent = txt(
        'Свободного места для сохранения меток нет.',
        'Could not save markers locally.',
      )
    }
  }
  const editor = createPlanEditor({
    canvas, items, label, save, linked, valid: () => mode === 'edit' && valid(),
  })
  function erase(plan) {
    const obj = JSON.parse(localStorage.getItem(prefs()) || '{}')
    delete obj[plan.scene ? layout(plan.scene) : 'image.' + plan.at]
    localStorage.setItem(prefs(), JSON.stringify(obj))
  }
  function decorate(f, { cub, cylinder, u }) {
    if (!f.mm) return
    for (const p of read(layout(f))) {
      if (p.kind === 'pin') continue
      const color = items[p.kind][3]
      const [w, h] = editor.size(p, f)
      const direction = p.flip ? -1 : 1
      if (p.kind === 'plant') {
        cylinder(p.x, p.y, w * 0.39, 17 * u, '#dcd5c9')
        cylinder(p.x, p.y, w * 0.5, 12 * u, color, 16 * u)
      } else {
        const piece = (x, y, b, d, z, c, base = 0) =>
          cub(
            p.x + direction * (p.turn ? -y : x),
            p.y + direction * (p.turn ? x : y),
            p.turn ? d : b,
            p.turn ? b : d,
            z * u,
            c,
            base * u,
            2 * u,
          )
        if (p.kind === 'table') {
          piece(0, 0, w, h, 4, color, 22)
          for (const x of [-0.41, 0.41])
            for (const y of [-0.36, 0.36]) piece(w*x, h*y, w*0.06, h*0.09, 22, '#a48161')
          continue
        }
        piece(0, 0, w, h, 15, color)
        if (p.kind === 'sofa') {
          piece(0, -h * 0.4, w, h * 0.2, 13, '#6f8db4', 15)
          for (const x of [-0.45, 0.45]) piece(w*x, h*0.08, w*0.1, h*0.82, 8, '#7697c4', 15)
        }
        if (p.kind === 'bed')
          for (const sign of [-1, 1]) piece(sign * w * 0.235, -h * 0.32, w * 0.4, h * 0.21, 4, '#edf4ff', 15)
      }
    }
  }
  // A visit counts once per cell and session. Travel-only segments and missing telemetry are excluded.
  function makeGrid(f) {
    const cell = Math.max(Math.round(280 / f.mm), Math.ceil(Math.max(f.width, f.height) / 140), 1)
    const w = Math.ceil(f.width / cell),
      h = Math.ceil(f.height / cell)
    const rooms = new Int32Array(w * h).fill(-1)
    for (const [x, y, a, b, k] of f.blocks) {
      const x0 = Math.max(0, Math.ceil(x / cell - 0.5)),
        x1 = Math.min(w, Math.ceil((x + a) / cell - 0.5))
      if (x1 <= x0) continue
      for (
        let row = Math.max(0, Math.ceil(y / cell - 0.5));
        row < Math.min(h, Math.ceil((y + b) / cell - 0.5));
        row++
      )
        rooms.fill(k, row * w + x0, row * w + x1)
    }
    return { cell, w, h, rooms, mm: f.mm }
  }
  function visits(g, path, cells = new Set(), start = 1, end = path.length) {
    for (let j = start; j < end; j++) {
      const [a, b, t] = path[j - 1],
        [x, y, s] = path[j]
      if (t || s) continue
      const distance = Math.hypot(x - a, y - b) * g.mm
      if (distance > 12000) continue
      const steps = Math.max(1, Math.min(450, Math.ceil((distance / g.mm / g.cell) * 2)))
      for (let n = 0; n <= steps; n++) {
        const i = Math.floor((a + ((x - a) * n) / steps) / g.cell),
          row = Math.floor((b + ((y - b) * n) / steps) / g.cell)
        const pos = row * g.w + i
        if (i >= 0 && i < g.w && row >= 0 && row < g.h && g.rooms[pos] >= 0) cells.add(pos)
      }
    }
    return cells
  }
  // One hit per room per run. Ignore isolated cells on room boundaries.
  function visitedRooms(scene) {
    if (!scene?.blocks?.length || !scene.path?.length || !(scene.mm > 0)) return []
    const g = makeGrid(scene)
    const counts = new Map()
    for (const i of visits(g, scene.path)) {
      const id = g.rooms[i]
      if (id > 0) counts.set(id, (counts.get(id) || 0) + 1)
    }
    return [...counts].filter(([, n]) => n >= 3).map(([id]) => id)
  }
  function simulate() {
    const list = []
    for (let n = 0; n < 6; n++) {
      const path = []
      for (const [x, y, w, h, k] of frame.blocks) {
        if (k < 1 || (n % 3 === 0 && k === 11)) continue
        const edge = [13, 21, 15, 19, 12, 24][n]
        path.push([x + edge, y + edge, 1])
        for (let row = 0; row < (h - edge * 2) / 22; row++) {
          const v = y + edge + row * 22
          const len = k === 10 && row < 6 ? w - 45 - 18 * (n % 3) : w
          path.push([x + (row % 2 ? len - edge : edge), v, 0], [x + (row % 2 ? edge : len - edge), v, 0])
        }
      }
      list.push({ at: Date.now() - (n * 4 + 1) * day, path, whole: true, job: 1 })
    }
    return list
  }
  let scale, ox, oy
  const isDark = () => document.documentElement.dataset.scheme === 'night'
  const brush = (x, y, w, h, c, r = 0) => {
    ctx.fillStyle = c
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  const ink = (x, y, t, c, s = 24) => {
    ctx.fillStyle = c
    ctx.font = '600 ' + s + 'px -apple-system,system-ui,sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(t, x, y)
  }
  function route(r, col) {
    if (!r) return
    ctx.lineWidth = 4.2
    ctx.strokeStyle = col
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let i = 0; i < r.path.length; i++) {
      const [x, y, t] = r.path[i]
      if (
        !i ||
        t ||
        r.path[i - 1][2] ||
        Math.hypot(x - r.path[i - 1][0], y - r.path[i - 1][1]) * frame.mm > 12000
      )
        ctx.moveTo(x * scale, y * scale)
      else ctx.lineTo(x * scale, y * scale)
    }
    ctx.stroke()
  }
  function paint() {
    if (mode === 'edit') return editor.draw()
    if (canvas.width !== 1300 || canvas.height !== 920) {
      canvas.width = 1300
      canvas.height = 920
    }
    const { width: w, height: h } = frame
    const dark = isDark()
    scale = Math.min(1220 / w, 830 / h)
    ox = (1300 - w * scale) / 2
    oy = (920 - h * scale) / 2
    ctx.clearRect(0, 0, 1300, 920)
    ctx.save()
    ctx.translate(ox, oy)
    if (photo) ctx.drawImage(photo, 0, 0, w * scale, h * scale)
    else {
      for (const [x, y, a, b, k] of frame.blocks)
        if (k >= 0)
          brush(
            x * scale,
            y * scale,
            a * scale + 0.55,
            b * scale + 0.55,
            (dark ? ['#303e53', '#374859', '#324757'] : ['#d5e0ee', '#d3deeb', '#c7d7e8'])[k % 3],
          )
      if (mode === 'compare') {
        route(runs[+$('#runA').value], '#168dff')
        route(runs[+$('#runB').value], '#f59d31')
      }
      if (grid && sizes.length && (mode === 'heat' || mode === 'miss')) {
        const size = grid.cell * scale,
          gutter = Math.min(1.7, size * 0.05)
        for (let i = 0; i < sizes.length; i++) {
          const n = sizes[i]
          if (grid.rooms[i] < 0) continue
          let c
          if (mode === 'heat') {
            if (!n) continue
            c = ['#3688f4', '#1fb9cc', '#48d4a0'][Math.min(2, Math.floor((n / runs.length) * 3))]
          } else {
            if (runs.length < 2) continue
            c = n === 0 ? '#f5785e' : n / runs.length < 0.5 ? '#f6b650' : '#42b9a255'
          }
          brush(
            (i % grid.w) * size + gutter,
            Math.floor(i / grid.w) * size + gutter,
            size - 2 * gutter,
            size - 2 * gutter,
            c,
            1.4,
          )
        }
      }
      for (const [x, y, a, b, k] of frame.blocks)
        if (k < 0) brush(x * scale, y * scale, a * scale + 0.6, b * scale + 0.6, dark ? '#9badc7' : '#637e9c')
    }
    if (!photo) {
      const byRoom = new Map()
      frame.blocks.forEach(([x, y, a, b, k]) => {
        if (k > 0 && a * b > (byRoom.get(k)?.area || 0))
          byRoom.set(k, { x: x + a / 2, y: y + b / 2, area: a * b })
      })
      for (const [id, p] of byRoom) {
        if (pins.some((pin) => pin.id === id) || byRoom.size > 8 || p.area * scale * scale < 10000) continue
        const x = p.x * scale,
          y = p.y * scale,
          name = label(id).slice(0, 20)
        ctx.font = '600 25px -apple-system,system-ui,sans-serif'
        const a = ctx.measureText(name).width + 44
        brush(x - a / 2, y - 24, a, 48, choice.has(id) ? '#1179fa' : '#101b30df', 24)
        ink(x, y, name, 'white', 25)
      }
    }
    for (const p of pins) {
      if (p.kind !== 'pin') continue
      ctx.save()
      ctx.translate(p.x * scale, p.y * scale)
      const name = (p.name === label(p.id) ? p.name : txt('Проверить', 'Check'))?.slice(0, 22)
      ctx.font = '600 25px -apple-system,system-ui,sans-serif'
      const a = ctx.measureText(name).width + 44
      brush(-a / 2, -25, a, 50, choice.has(p.id) ? '#1179fa' : '#17263de6', 25)
      ink(0, 0, name, 'white', 25)
      ctx.restore()
    }
    ctx.restore()
  }
  function legend(pairs) {
    const root = $('#labKey')
    root.replaceChildren()
    for (const [color, text] of pairs) {
      const span = document.createElement('span')
      const dot = document.createElement('b')
      dot.style.background = color
      span.append(dot, document.createTextNode(text))
      root.append(span)
    }
  }
  const date = (at) =>
    new Date(at).toLocaleString(bcLocale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  function stats() {
    const rows = $('#labRows')
    rows.replaceChildren()
    const compare = mode === 'compare',
      miss = mode === 'miss'
    const roomStats = new Map()
    sizes = grid ? new Uint8Array(grid.rooms.length) : []
    for (const r of runs) for (const j of r.visit) sizes[j]++
    if (grid)
      grid.rooms.forEach((id, j) => {
        if (id < 1) return
        if (!roomStats.has(id)) roomStats.set(id, { total: 0, hit: 0, a: 0, b: 0 })
        const s = roomStats.get(id)
        s.total++
        if (sizes[j]) s.hit++
        if (compare) {
          if (runs[+$('#runA').value]?.visit.has(j)) s.a++
          if (runs[+$('#runB').value]?.visit.has(j)) s.b++
        }
      })
    const ready = runs.length >= (compare || miss ? 2 : 1)
    if (photo) $('#labTitle').textContent = tr('Комнаты')
    $('#labCompare').hidden = !compare || !ready
    $('#labTitle').textContent = compare
      ? txt('Две уборки', 'Two runs')
      : miss
        ? txt('Без проходов', 'No recorded passes')
        : txt('Охват по комнатам', 'Room coverage')
    for (const [id, s] of roomStats) {
      const row = document.createElement('button')
      const name = document.createElement('span'),
        value = document.createElement('strong')
      name.textContent = label(id)
      const pct = (v) => Math.round((100 * v) / s.total) + '%'
      value.textContent = !ready
        ? '—'
        : compare
          ? pct(s.a) + ' / ' + pct(s.b)
          : pct(miss ? s.total - s.hit : s.hit)
      const fill = document.createElement('div')
      const bar = document.createElement('b')
      bar.style.width = ready ? pct(miss ? s.total - s.hit : compare ? s.b : s.hit) : '0%'
      fill.append(bar)
      row.append(name, value, fill)
      row.disabled = !linked() || !data.rooms.some((r) => r.id === id)
      row.classList.toggle('picked', choice.has(id))
      row.onclick = () => pick(id)
      rows.append(row)
    }
    for (const p of pins.filter((p) => p.kind === 'pin' && !roomStats.has(p.id))) {
      const row = document.createElement('button')
      row.textContent = p.name
      row.disabled = !linked() || !data.rooms.some((r) => r.id === p.id && r.name === p.name)
      row.classList.toggle('picked', choice.has(p.id))
      row.onclick = () => pick(p.id)
      rows.append(row)
    }
    $('#labNote').textContent =
      mode === 'edit'
        ? ''
        : photo
          ? txt(
              'На снимке можно связать метки с комнатами робота во вкладке «Мой план».',
              'Use My plan to link markers on this image to rooms.',
            )
          : !ready
            ? miss
              ? txt('Нужны две записи полных уборок всей квартиры.', 'Record two complete whole-home runs.')
              : compare
                ? txt(
                    'Нужны две записи с совпадающими планами.',
                    'Record two runs with matching floor plans.',
                  )
                : txt(
                    'Включите запись маршрутов в настройках. Для записи нужна актуальная карта.',
                    'Enable route recording in Settings. Recording requires a live map.',
                  )
            : miss
              ? txt(
                  'Только полные уборки. Пробелы возможны из-за мебели или задержек карты.',
                  'Complete runs only. Gaps can be caused by furniture or delayed maps.',
                )
              : txt(
                  'Доля ячеек с записанным проходом. Нажмите на комнату, чтобы выбрать её для уборки.',
                  'Share of cells with a recorded pass. Click a room to select it for cleaning.',
                )
    $('#useRooms').hidden = !choice.size || mode === 'edit'
    $('#useRooms').textContent = txt('Выбрать комнат · ', 'Select rooms · ') + choice.size
    $('#labSource').textContent =
      (demo ? txt('Демо · ', 'Demo · ') : '') +
      (photo
        ? txt('Снимок', 'Snapshot')
        : txt('Маршрутов · ', 'Routes · ') + runs.length)
    legend(
      mode === 'edit' || photo
        ? []
        : compare
          ? [
              ['#168dff', txt('Маршрут A', 'Route A')],
              ['#f59d31', txt('Маршрут B', 'Route B')],
            ]
          : miss
            ? [
                ['#f5785e', txt('Нет проходов', 'No passes')],
                ['#f6b650', txt('Реже 50%', 'Under 50%')],
              ]
            : [
                ['#3688f4', txt('Редко', 'Rare')],
                ['#1fb9cc', txt('Иногда', 'Sometimes')],
                ['#48d4a0', txt('Часто', 'Often')],
              ],
    )
    $('#labFoot').textContent =
      (photo || mode === 'edit'
        ? txt(
            'Метки не меняют карту в роботе. Уборка запускается отдельно.',
            'Markers do not alter the robot’s map. Start cleaning separately.',
          )
        : txt(
            'Оценка по записям на этом устройстве. Серые участки без данных.',
            'Estimates from local recordings. Gray indicates no data.',
          )) + (skip ? txt(' Другой план · ', ' Other layouts · ') + skip : '')
    paint()
  }
  function pick(id) {
    if (!linked() || !data.rooms.some((r) => r.id === id)) return
    if (choice.has(id)) choice.delete(id)
    else choice.add(id)
    stats()
  }
  function render() {
    const period = Number($('#labPeriod').value)
    runs = loaded.filter(
      (r) => (!period || Date.now() - r.at <= period * day) && (mode !== 'miss' || (r.whole && r.job === 1)),
    )
    for (const node of $$('[data-lab]')) {
      node.classList.toggle('selected', node.dataset.lab === mode)
      node.setAttribute('aria-pressed', String(node.dataset.lab === mode))
    }
    const editing = mode === 'edit'
    dialog.classList.toggle('editingPlan', editing)
    $('#labTools').hidden = !editing
    $('#labTop').hidden = $('#labNote').hidden = editing
    $('#labPeriod').hidden = editing || !!photo
    $('#labMetrics').hidden = mode === 'edit'
    for (const node of $$('[data-lab=miss],[data-lab=compare]')) node.hidden = !!photo
    $('[data-lab=heat]').textContent = photo ? tr('Комнаты') : tr('Проходы')
    $('#labTabs').classList.toggle('two', !!photo)
    $('#labEditor').hidden = mode !== 'edit'
    for (const sel of [$('#runA'), $('#runB')]) {
      sel.replaceChildren(...runs.map((r, i) => new Option(date(r.at), i)))
      if (runs.length > 1) sel.selectedIndex = sel.id === 'runA' ? 0 : 1
    }
    stats()
  }
  async function open(initialMode) {
    if (armed || busy || authBusy || atlas.editing || atlas.showingHistory || dialog.open) return
    const opening = ++scope
    epoch = version
    unit = demo ? 'demo' : data.unit
    roomStamp = names()
    frame = atlas.floorPlan
    photo = null
    grid = null
    loaded = []
    skip = 0
    choice.clear()
    if (!frame && offline.shown?.src) {
      const plan = offline.shown
      const img = new Image()
      img.src = plan.src
      try {
        await img.decode()
      } catch {
        return
      }
      if (opening !== scope || epoch !== version || plan !== offline.shown) return
      photo = img
      frame = { width: img.naturalWidth, height: img.naturalHeight }
      key = 'image.' + plan.at
    } else if (frame?.blocks?.length && frame.mm > 0) {
      key = layout(frame)
      grid = makeGrid(frame)
    } else return toast(txt('Откройте план квартиры.', 'Open a floor plan.'))
    pins = read(key)
    editor.start(frame, pins, photo)
    mode = photo || initialMode === 'edit' ? 'edit' : 'heat'
    $('#labRoom').replaceChildren(...(data.rooms || []).map((r) => new Option(r.name, r.id)))
    $('#labRoom').disabled = $('#addPin').disabled = !linked()
    if (!linked()) $('#labRoom').add(new Option(txt('Комнаты недоступны', 'Rooms unavailable'), ''))
    dialog.showModal()
    render()
    const records = photo ? [] : demo ? simulate() : brain.routes()
    for (const record of records) {
      const scene = demo ? frame : await record.read().catch(() => null)
      if (!valid() || opening !== scope) return
      if (!grid || !scene || layout(scene) !== key) {
        skip++
        continue
      }
      const path = demo ? record.path : scene.path
      if (path?.length > 1) loaded.push({ ...record, path, visit: visits(grid, path) })
    }
    if (valid() && opening === scope) render()
  }
  function coords(e) {
    const r = canvas.getBoundingClientRect()
    return {
      x: Math.min(frame.width, Math.max(0, (((e.clientX - r.left) * 1300) / r.width - ox) / scale)),
      y: Math.min(frame.height, Math.max(0, (((e.clientY - r.top) * 920) / r.height - oy) / scale)),
    }
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!valid() || mode === 'edit') return
    const p = coords(e)
    const hit = pins.findLast((a) =>
      a.kind === 'pin' && Math.abs(a.x - p.x) * scale < 112 && Math.abs(a.y - p.y) * scale < 31)
    if (hit && hit.name === label(hit.id)) return pick(hit.id)
    const k = grid && grid.rooms[Math.floor(p.y / grid.cell) * grid.w + Math.floor(p.x / grid.cell)]
    if (k > 0) pick(k)
  })
  $('#useRooms').onclick = () => {
    if (
      !valid() ||
      !linked() ||
      !choice.size ||
      !online ||
      (!photo && layout(atlas.floorPlan || {}) !== key) ||
      !Array.from(choice).every((id) => data.rooms.some((r) => r.id === id))
    ) {
      $('#labNote').textContent = txt(
        'Обновите список комнат и откройте план заново.',
        'Refresh rooms and reopen the plan.',
      )
      return
    }
    some = true
    selected = Array.from(choice)
    dialog.close()
    mapView()
    update()
  }
  for (const b of $$('[data-lab]'))
    b.onclick = () => {
      editor.cancel()
      mode = b.dataset.lab
      render()
    }
  for (const s of ['runA', 'runB'])
    $('#' + s).onchange = () => {
      if ($('#runA').value === $('#runB').value)
        $(s === 'runA' ? '#runB' : '#runA').selectedIndex = $('#' + s).selectedIndex ? 0 : 1
      stats()
    }
  $('#labPeriod').onchange = render
  $('#roomLab').onclick = open
  dialog.onclose = () => {
    scope++
    editor.stop()
    photo = grid = frame = null
    loaded = runs = pins = []
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    atlas.invalidate()
  }
  const grids = new WeakMap()
  return {
    decorate,
    erase,
    visitedRooms,
    covered(f, path, n) {
      // Extend the coverage mask during replay. Start over on seek or a new route.
      if (!grids.has(f)) grids.set(f, { grid: makeGrid(f) })
      const state = grids.get(f)
      if (state.path !== path || state.end > n) {
        state.path = path
        state.cells = new Set()
        state.end = 1
      }
      visits(state.grid, path, state.cells, Math.max(1, state.end), n)
      state.end = n
      return state
    },
    furnish: () => open('edit'),
  }
})()
