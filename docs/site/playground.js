// The iframe has an opaque origin. Keep preferences within this demo session.
;(() => {
  const values = Object.create(null)
  const storage = {
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = String(value)
    },
    removeItem: (key) => {
      delete values[key]
    },
    key: (i) => Object.keys(values)[i] ?? null,
    clear: () => {
      for (const k in values) delete values[k]
    },
    get length() {
      return Object.keys(values).length
    },
  }
  for (const key of ['localStorage', 'sessionStorage']) Object.defineProperty(window, key, { value: storage })
  const params = new URLSearchParams(location.search)
  storage.setItem('bc.language', params.get('lang') === 'ru' ? 'ru' : 'en')
  window.addEventListener('DOMContentLoaded', () => {
    const pairing = document.getElementById('modal')
    pairing.inert = true
    pairing.querySelectorAll('input,select,button').forEach((node) => {
      node.disabled = true
    })
    pairing.showModal = () => {}
    // Close the outer preview with Escape only if no app dialog is open.
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape' && !document.querySelector('dialog[open]'))
          parent.postMessage('demo-close', '*')
      },
      true,
    )
    const click = (selector) => document.querySelector(selector)?.click()
    window.addEventListener('message', (e) => {
      if (e.source !== parent || document.querySelector('dialog[open]')) return
      const pages = ['overview', 'map', 'insights']
      if (pages.some((k) => e.data === 'demo-' + k)) click('[data-page="' + e.data.slice(5) + '"]')
      if (e.data === 'demo-tilt') {
        click('[data-page=map]')
        click('#tilt:not([hidden])')
      }
      if (e.data === 'demo-go') {
        click('[data-page=map]')
        click('#go')
      }
    })
    setTimeout(() => {
      const model = params.get('model')
      if (model && /^[a-z0-9._-]{1,100}$/i.test(model)) {
        click('#myBots')
        click('#catalogTab')
        const match = document.querySelector('#modelList [data-model="' + model + '"]')
        if (match) {
          match.click()
          click('#tryModel')
        } else document.querySelector('#fleetPanel').close()
      }
      const section = params.get('view')
      const target = { map: 'map', overview: 'overview', activity: 'insights', health: 'insights' }[section]
      if (target) document.querySelector('[data-page="' + target + '"]')?.click()
      if (target === 'insights') document.querySelector('[data-lens="' + section + '"]')?.click()
      parent.postMessage('demo-ready', '*')
    }, 60)
  })
})()
