// The local overlay uses map coordinates. Panning and zoom never change the saved layout.
function createPlanEditor({ canvas, items, label, save, linked, valid }) {
  const t = phrase,
    ctx = canvas.getContext('2d'),
    dialog = $('#lab')
  const undo = [],
    redo = []
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  let frame, pins, photo, bounds, selected, tool, ghost, drag, palette
  let zoom = 1,
    panX = 0,
    panY = 0,
    x0,
    y0,
    scale,
    unit
  const size = (obj, map) => {
    const [, w, h] = items[obj.kind]
    const dim = (v, fallback) => (Number.isFinite(v) ? clamp(v, 100, 6000) : fallback) / (map.mm || 19)
    return [dim(obj.w, w), dim(obj.kind === 'plant' ? obj.w : obj.h, h)]
  }
  const metric = (obj) => size(obj, frame).map((n) => Math.round((n * frame.mm) / 10))
  const angle = (p) => (p.turn ? 1 : 0) + (p.flip ? 2 : 0)
  const footprint = (obj) => {
    if (obj.kind === 'pin') return [pinWidth(obj) / scale, (26 * unit) / scale]
    const dims = size(obj, frame)
    return obj.turn ? dims.reverse() : dims
  }
  function fitBounds() {
    let a = frame.width,
      b = frame.height,
      c = 0,
      d = 0
    const include = (x, y, w, h) => {
      a = Math.min(a, x)
      b = Math.min(b, y)
      c = Math.max(c, x + w)
      d = Math.max(d, y + h)
    }
    for (const [x, y, w, h, id] of frame.blocks || []) if (id >= 0) include(x, y, w, h)
    if (a >= c || b >= d) include(0, 0, frame.width, frame.height)
    for (const p of pins) {
      const [w, h] = p.kind === 'pin' ? [0, 0] : footprint(p)
      include(p.x - w / 2, p.y - h / 2, w, h)
    }
    return { x: (a + c) / 2, y: (b + d) / 2, w: c - a, h: d - b }
  }
  function fit() {
    bounds = fitBounds()
    zoom = 1
    panX = panY = 0
  }
  function start(map, entries, image) {
    frame = map
    pins = entries
    photo = image
    selected = tool = ghost = drag = palette = null
    undo.length = redo.length = 0
    fit()
  }
  function stop() {
    selected = tool = ghost = drag = palette = frame = pins = photo = bounds = null
    undo.length = redo.length = 0
  }
  function cancel() {
    if (drag?.before) restore(drag.before)
    drag = palette = ghost = selected = tool = null
    canvas.style.cursor = ''
  }
  const snapshot = () => ({ pins: pins.map((p) => ({ ...p })), index: pins.indexOf(selected) })
  function restore(state) {
    pins.splice(0, pins.length, ...state.pins)
    selected = pins[state.index]
    ghost = tool = null
  }
  function commit(before) {
    undo.push(before)
    if (undo.length > 50) undo.shift()
    redo.length = 0
    save()
    draw()
  }
  function travel(from, to) {
    if (!valid() || drag || !from.length) return
    to.push(snapshot())
    restore(from.pop())
    save()
    draw()
  }
  function rect(c, x, y, w, h, r, color) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  // Palette and map use the same top-down silhouettes.
  function shape(c, kind, w, h) {
    const r = Math.min(w, h) * 0.12
    c.save()
    c.translate(-w / 2, -h / 2)
    const box = (x, y, a, b, color, k = 1) => rect(c, x * w, y * h, a * w, b * h, r * k, color)
    c.shadowColor = '#182b4f35'
    c.shadowBlur = r * 0.9
    c.shadowOffsetY = r * 0.45
    box(
      0,
      0,
      1,
      1,
      { sofa: '#4b79b9', bed: '#8196b0', table: '#b18a62', plant: '#af835c' }[kind],
      kind === 'plant' ? 5 : 1,
    )
    c.shadowColor = 'transparent'
    if (kind === 'sofa') {
      box(0.02, 0.035, 0.96, 0.23, '#9cc1f7', 0.8)
      for (let n = 0; n < 3; n++) box(0.115 + n * 0.26, 0.29, 0.25, 0.65, '#bfdaff', 0.7)
      for (const x of [0.02, 0.895]) box(x, 0.27, 0.085, 0.68, '#94b9ed', 0.7)
    } else if (kind === 'bed') {
      box(0.025, 0.055, 0.95, 0.915, '#f7faff', 0.6)
      for (const x of [0.08, 0.52]) {
        box(x, 0.1, 0.4, 0.21, '#c6d6e8', 0.5)
        box(x, 0.09, 0.4, 0.19, '#e1ebf8', 0.5)
      }
      box(0.025, 0.38, 0.95, 0.59, '#90adce', 0.65)
      box(0.025, 0.34, 0.95, 0.13, '#c3d6ec', 0.35)
    } else if (kind === 'table') {
      box(0.032, 0.05, 0.936, 0.9, '#ebc797', 0.8)
      for (const y of [0.32, 0.66]) box(0.05, y, 0.9, 0.025, '#d7ad7b', 0)
    } else {
      box(0.07, 0.07, 0.86, 0.86, '#fff1d2', 5)
      c.translate(w / 2, h / 2)
      for (let n = 0; n < 7; n++) {
        c.rotate((Math.PI * 2) / 7)
        c.fillStyle = ['#238771', '#48ae86', '#7bcf94'][n % 3]
        c.beginPath()
        c.ellipse(0, -h * 0.23, w * 0.135, h * 0.305, 0, 0, Math.PI * 2)
        c.fill()
      }
    }
    c.restore()
  }
  const pinName = (p) => (p.name === label(p.id) ? p.name : t('Проверить', 'Check')).slice(0, 22)
  function pinWidth(p) {
    ctx.font = '600 ' + 12 * unit + 'px system-ui'
    return ctx.measureText(pinName(p)).width + 20 * unit
  }
  function paintItem(p) {
    ctx.save()
    ctx.translate(x0 + p.x * scale, y0 + p.y * scale)
    if (p === ghost) ctx.globalAlpha = 0.72
    if (p.kind === 'pin') {
      const width = pinWidth(p)
      rect(ctx, -width / 2, -13 * unit, width, 26 * unit, 13 * unit, p === selected ? '#1179fa' : '#17263de6')
      ctx.fillStyle = 'white'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(pinName(p), 0, 0)
    } else {
      const [w, h] = size(p, frame).map((v) => v * scale)
      ctx.rotate((angle(p) * Math.PI) / 2)
      shape(ctx, p.kind, w, h)
      if (p === selected || p === ghost) {
        const pad = 4 * unit
        ctx.strokeStyle = '#1577f7'
        ctx.lineWidth = 2 * unit
        ctx.beginPath()
        ctx.roundRect(-w / 2 - pad, -h / 2 - pad, w + 2 * pad, h + 2 * pad, 6 * unit)
        ctx.stroke()
      }
    }
    ctx.restore()
  }
  function draw() {
    if (!frame || !valid()) return
    const r = canvas.getBoundingClientRect()
    if (!r.width || !r.height) return
    const w = Math.round(r.width * 2),
      h = Math.round(r.height * 2)
    unit = 2
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    scale = zoom * Math.min((w - 68) / bounds.w, (h - 68) / bounds.h)
    const gap = 50 * unit
    panX = clamp(panX, gap - w / 2 - (bounds.w * scale) / 2, w / 2 + (bounds.w * scale) / 2 - gap)
    panY = clamp(panY, gap - h / 2 - (bounds.h * scale) / 2, h / 2 + (bounds.h * scale) / 2 - gap)
    x0 = w / 2 - bounds.x * scale + panX
    y0 = h / 2 - bounds.y * scale + panY
    ctx.clearRect(0, 0, w, h)
    const dark = document.documentElement.dataset.scheme === 'night'
    if (photo) ctx.drawImage(photo, x0, y0, frame.width * scale, frame.height * scale)
    else {
      const colors = dark
        ? ['#394c65', '#45586a', '#365766', '#4c4e6b', '#465f60']
        : ['#d7e8ff', '#e1eaf5', '#cee7ef', '#e2e2f6', '#d7ece6']
      for (const [x, y, a, b, id] of frame.blocks) {
        if (id < 0) continue
        ctx.fillStyle = colors[id % colors.length]
        ctx.fillRect(x0 + x * scale, y0 + y * scale, a * scale + 0.6, b * scale + 0.6)
      }
      ctx.fillStyle = dark ? '#9badc7' : '#6a83a1'
      for (const [x, y, a, b, id] of frame.blocks)
        if (id < 0) ctx.fillRect(x0 + x * scale, y0 + y * scale, a * scale + 0.6, b * scale + 0.6)
    }
    for (const p of pins) if (p !== selected) paintItem(p)
    if (selected) paintItem(selected)
    if (ghost) paintItem(ghost)
    controls()
  }
  function controls() {
    canvas.style.cursor = drag ? 'grabbing' : tool ? 'crosshair' : 'grab'
    $('#planZoom').textContent = Math.round(zoom * 100) + '%'
    $('#planPlus').disabled = zoom >= 5
    $('#planMinus').disabled = zoom <= 0.5
    $('#planUndo').disabled = !undo.length
    $('#planRedo').disabled = !redo.length
    $('#planCount').textContent = t('На плане · ', 'On plan · ') + pins.length
    $('#clearItems').disabled = !pins.length
    $('#planSelection').hidden = !selected
    for (const b of [...$$('[data-furn]'), $('#addPin')]) {
      const chosen = (b.dataset.furn || 'pin') === tool
      b.classList.toggle('picked', chosen)
      b.setAttribute('aria-pressed', String(chosen))
    }
    if (selected) {
      const pin = selected.kind === 'pin'
      $('#planObject').textContent = pin ? pinName(selected) : items[selected.kind][0]
      $('#turnItem').hidden = pin || selected.kind === 'plant'
      $('#cloneItem').hidden = pin
      $('#planSize').hidden = pin || !frame.mm
      if (!pin && frame.mm) {
        const [width, depth] = metric(selected)
        if (document.activeElement !== $('#planWidth')) $('#planWidth').value = width
        if (document.activeElement !== $('#planDepth')) $('#planDepth').value = depth
        $('#planDepth').parentNode.hidden = selected.kind === 'plant'
        $('#planWidth').previousElementSibling.textContent =
          selected.kind === 'plant' ? t('Диаметр, см', 'Diameter, cm') : t('Ширина, см', 'Width, cm')
      }
    }
    $('#labKey').textContent =
      tool || palette
        ? t('Укажите место на плане · Esc для отмены', 'Place on the plan · Esc to cancel')
        : selected
          ? t('Перетащите предмет или сдвиньте стрелками', 'Drag or use the arrow keys to move')
          : t(
              'Перетащите предмет на план или выберите его и нажмите на карту',
              'Drag an item here or select it and click the map',
            )
  }
  function position(e) {
    const r = canvas.getBoundingClientRect()
    const x = ((e.clientX - r.left) * canvas.width) / r.width,
      y = ((e.clientY - r.top) * canvas.height) / r.height
    return {
      x: (x - x0) / scale,
      y: (y - y0) / scale,
      inside: x >= 0 && x <= canvas.width && y >= 0 && y <= canvas.height,
    }
  }
  function move(obj, x, y) {
    const [w, h] = footprint(obj)
    const dx = Math.min(frame.width, w) / 2,
      dy = Math.min(frame.height, h) / 2
    obj.x = clamp(x, dx, frame.width - dx)
    obj.y = clamp(y, dy, frame.height - dy)
  }
  function at(p) {
    const hit = (obj) => {
      const [w, h] = footprint(obj)
      return (
        Math.abs(obj.x - p.x) <= Math.max((8 * unit) / scale, w / 2) &&
        Math.abs(obj.y - p.y) <= Math.max((8 * unit) / scale, h / 2)
      )
    }
    return selected && hit(selected) ? selected : pins.findLast(hit)
  }
  function preview(kind, p) {
    if (!p.inside || p.x < 0 || p.y < 0 || p.x > frame.width || p.y > frame.height) return null
    const obj = { kind }
    if (kind === 'pin') {
      const id = Number($('#labRoom').value)
      if (!linked() || !data.rooms.some((r) => r.id === id)) return null
      Object.assign(obj, { id, name: label(id) })
    }
    move(obj, p.x, p.y)
    return obj
  }
  function add(obj) {
    if (!obj) return
    const existing = obj.kind === 'pin' ? pins.findIndex((a) => a.kind === 'pin' && a.id === obj.id) : -1
    if (existing < 0 && pins.length >= 60) {
      $('#labKey').textContent = t('На плане уже 60 объектов.', 'The plan already has 60 items.')
      return
    }
    const before = snapshot()
    if (existing >= 0) pins.splice(existing, 1)
    pins.push(obj)
    selected = obj
    tool = ghost = null
    commit(before)
  }
  function change(fn) {
    if (!valid() || !selected || drag) return
    const before = snapshot()
    fn(selected)
    if (selected) move(selected, selected.x, selected.y)
    commit(before)
  }
  function magnify(target, point) {
    if (!valid() || drag) return
    const ratio = clamp(target, 0.5, 5) / zoom
    if (point) {
      panX += (1 - ratio) * (point.x - bounds.x) * scale
      panY += (1 - ratio) * (point.y - bounds.y) * scale
    } else {
      panX *= ratio
      panY *= ratio
    }
    zoom *= ratio
    ghost = null
    draw()
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!valid()) return
      e.preventDefault()
      magnify(zoom * Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -200, 200) * 0.003), position(e))
    },
    { passive: false },
  )
  canvas.addEventListener('pointerdown', (e) => {
    if (!valid() || drag || ![0, 1].includes(e.button)) return
    const p = position(e)
    const pan = e.button === 1 || e.shiftKey
    if (tool && !pan) return add(preview(tool, p))
    if (!pan) selected = at(p)
    const moving = !pan && selected
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      panX,
      panY,
      ...(moving ? { before: snapshot(), dx: selected.x - p.x, dy: selected.y - p.y } : {}),
    }
    canvas.setPointerCapture(e.pointerId)
    draw()
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!valid()) return
    const p = position(e)
    if (!drag) {
      if (tool) {
        ghost = preview(tool, p)
        draw()
      } else canvas.style.cursor = at(p) ? 'move' : 'grab'
      return
    }
    if (e.pointerId !== drag.id) return
    if (drag.before) move(selected, p.x + drag.dx, p.y + drag.dy)
    else {
      panX = drag.panX + (e.clientX - drag.x) * unit
      panY = drag.panY + (e.clientY - drag.y) * unit
    }
    draw()
  })
  canvas.addEventListener('pointerleave', () => {
    if (ghost && !palette && valid()) {
      ghost = null
      draw()
    }
  })
  function end(e) {
    if (!drag || drag.id !== e.pointerId || !valid()) return
    const { before } = drag
    drag = null
    if (before) {
      const old = before.pins[before.index]
      if (e.type !== 'pointerup') restore(before)
      else if (old.x !== selected.x || old.y !== selected.y) return commit(before)
    }
    draw()
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, end)
  const choose = (kind) => {
    if (!valid()) return
    selected = ghost = null
    tool = tool === kind ? null : kind
    draw()
  }
  for (const [kind, [name, w, h]] of Object.entries(items)) {
    const b = document.createElement('button')
    b.dataset.furn = kind
    const img = document.createElement('canvas')
    img.width = 222
    img.height = 117
    img.setAttribute('aria-hidden', 'true')
    const c = img.getContext('2d'),
      k = Math.min(192 / w, 93 / h)
    c.translate(111, 56)
    shape(c, kind, w * k, h * k)
    b.append(img, name)
    $('#labItems').append(b)
    b.onpointerdown = (e) => {
      if (!valid() || e.button !== 0 || drag) return
      palette = { x: e.clientX, y: e.clientY, id: e.pointerId }
      b.setPointerCapture(e.pointerId)
    }
    b.onpointermove = (e) => {
      if (!valid() || palette?.id !== e.pointerId) return
      if (!palette.moved && Math.hypot(e.clientX - palette.x, e.clientY - palette.y) < 5) return
      palette.moved = true
      ghost = preview(kind, position(e))
      draw()
    }
    b.onpointerup = (e) => {
      if (!valid() || palette?.id !== e.pointerId) return
      const moved = palette.moved
      palette = ghost = null
      if (!moved) return choose(kind)
      const obj = preview(kind, position(e))
      if (obj) add(obj)
      else draw()
    }
    b.onlostpointercapture = (e) => {
      if (valid() && palette?.id === e.pointerId) {
        palette = ghost = null
        draw()
      }
    }
    b.onclick = (e) => {
      if (e.detail === 0) choose(kind)
    }
  }
  $('#addPin').onclick = () => choose('pin')
  $('#turnItem').onclick = () =>
    change((obj) => {
      if (obj.turn) obj.flip = !obj.flip
      obj.turn = !obj.turn
    })
  $('#delItem').onclick = () =>
    change((obj) => {
      pins.splice(pins.indexOf(obj), 1)
      selected = null
    })
  $('#cloneItem').onclick = () => {
    if (!valid() || !selected || selected.kind === 'pin') return
    const obj = { ...selected }
    const offset = (22 * unit) / scale
    move(
      obj,
      obj.x + (obj.x > frame.width / 2 ? -offset : offset),
      obj.y + (obj.y > frame.height / 2 ? -offset : offset),
    )
    add(obj)
  }
  for (const [field, dim] of [
    [$('#planWidth'), 'w'],
    [$('#planDepth'), 'h'],
  ]) {
    field.onchange = () => {
      if (!selected || !frame.mm || selected.kind === 'pin') return
      if (!field.value || !field.checkValidity()) {
        field.value = metric(selected)[dim === 'w' ? 0 : 1]
        return
      }
      change((obj) => {
        obj[dim] = field.valueAsNumber * 10
      })
    }
    field.onkeydown = (e) => {
      if (e.key === 'Enter') field.blur()
    }
  }
  $('#clearItems').onclick = async () => {
    const original = pins
    if (
      !(await confirmAction(
        t('Удалить все метки и мебель?', 'Remove all pins and furniture?'),
        t('Карта робота останется прежней.', 'The robot’s map will stay unchanged.'),
      )) ||
      !valid() ||
      pins !== original
    )
      return
    const before = snapshot()
    pins.length = 0
    selected = tool = ghost = null
    commit(before)
  }
  $('#planUndo').onclick = () => travel(undo, redo)
  $('#planRedo').onclick = () => travel(redo, undo)
  $('#planPlus').onclick = () => magnify(zoom * 1.25)
  $('#planMinus').onclick = () => magnify(zoom / 1.25)
  $('#planFit').onclick = $('#planZoom').onclick = () => {
    fit()
    draw()
  }
  $('#planDepth').previousElementSibling.textContent = t('Глубина, см', 'Depth, cm')
  for (const [id, title] of [
    ['planUndo', t('Отменить', 'Undo')],
    ['planRedo', t('Повторить', 'Redo')],
    ['planPlus', t('Приблизить', 'Zoom in')],
    ['planMinus', t('Отдалить', 'Zoom out')],
    ['planZoom', t('Сбросить масштаб', 'Reset zoom')],
    ['planFit', t('Показать весь план', 'Fit plan')],
    ['cloneItem', t('Дублировать', 'Duplicate')],
  ]) {
    const b = $('#' + id)
    b.title = title
    b.setAttribute('aria-label', title)
  }
  dialog.addEventListener('keydown', (e) => {
    if (!valid() || e.target.matches('input,select') || e.defaultPrevented) return
    if (e.key === 'Escape' && (tool || drag || palette)) {
      e.preventDefault()
      cancel()
      draw()
      return
    }
    if (drag || palette) return
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ') {
      e.preventDefault()
      return e.shiftKey ? travel(redo, undo) : travel(undo, redo)
    }
    if (!selected) return
    if (['Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault()
      $('#delItem').click()
      return
    }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (delta) {
      e.preventDefault()
      const amount = (e.shiftKey ? 10 : 1) * (frame.mm ? 10 / frame.mm : unit / scale)
      change((obj) => {
        obj.x += delta[0] * amount
        obj.y += delta[1] * amount
      })
    }
  })
  new ResizeObserver(() => {
    if (valid()) draw()
  }).observe($('#labCanvasBox'))
  return { start, stop, cancel, draw, size }
}
