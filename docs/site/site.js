'use strict'

const one = (selector) => document.querySelector(selector)
const all = (selector) => [...document.querySelectorAll(selector)]
const ru = document.documentElement.lang === 'ru'
const t = (en, russian) => (ru ? russian : en)
const langLink = one('.lang')
const anchors = ['#main', '#features', '#models', '#downloads', '#help']
function matchSection() {
  langLink.hash = anchors.includes(location.hash) ? location.hash : ''
}
matchSection()
window.addEventListener('hashchange', matchSection)
try {
  const preferred = localStorage.getItem('blankclean-language') || navigator.language
  if (!ru && preferred.startsWith('ru')) location.replace(langLink.href)
  langLink.addEventListener('click', () => {
    localStorage.setItem('blankclean-language', ru ? 'en' : 'ru')
  })
} catch {
  /* The language links also work without storage. */
}

const menu = one('#hamburger')
function toggleMenu(open) {
  one('header').classList.toggle('open', open)
  menu.setAttribute('aria-expanded', String(open))
}
menu.addEventListener('click', () => toggleMenu(menu.getAttribute('aria-expanded') !== 'true'))
document.addEventListener('click', (e) => {
  if (!menu.contains(e.target)) toggleMenu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    toggleMenu(false)
    menu.focus()
  }
})
one('header').addEventListener('focusout', (e) => {
  if (!e.currentTarget.contains(e.relatedTarget)) toggleMenu(false)
})

function platform() {
  const ua = navigator.userAgent
  if (/android|mobile|iphone|ipad|ipod|CrOS/i.test(ua) || (/Mac/i.test(ua) && navigator.maxTouchPoints > 1))
    return null
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac'
  if (/Windows/.test(ua)) return 'win'
  if (/Linux/.test(ua)) return 'linux'
  return null
}
const os = platform()
if (os) {
  const system = document.getElementById(os)
  system.classList.add('detected')
  one('#primary').href = system.querySelector('.get').href
  one('#primary span').textContent =
    t('Download for ', 'Скачать для ') + system.querySelector('h3').textContent
  one('#platform').textContent = system.querySelector('p').textContent + t(' · Free', ' · Бесплатно')
} else {
  one('#secondary').href = '#features'
  one('#secondary').firstChild.textContent = t('Explore ', 'Возможности ')
}

const tabs = all('[data-screen]')
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    for (const other of tabs) other.setAttribute('aria-pressed', String(other === tab))
    const path = t('./', '../') + tab.dataset.screen + t('.png', '-ru.png')
    one('#description').textContent = tab.dataset.desc
    one('#preview').href = path
    one('#screen').alt = 'BlankClean · ' + tab.textContent.trim()
    one('#screen').src = path
  })
}

const input = one('#search')
const results = one('#results')
const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/роборок/g, 'roborock')
    .replace(/сяоми|ксяоми|ксиаоми/g, 'xiaomi')
    .replace(/дирма|деерма/g, 'deerma')
    .replace(/дрими|дрим/g, 'dreame')
    .replace(/мова/g, 'mova')
    .replace(/трувер|тровер/g, 'trouver')
    .replace(/эковакс/g, 'ecovacs')
    .replace(/туя/g, 'tuya')
    .replace(/robot vacuum|робот-пылесос/g, '')
    .replace(/[^a-z0-9+а-яё]/g, '')
const entries = JSON.parse(one('#catalog').textContent).map(([name, id, type, basic, xiaomi]) => ({
  name,
  id,
  type,
  basic,
  xiaomi,
  label: normalize(name),
  key: normalize(id),
}))
const examples = all('.examples button')
const local = t('Local Wi-Fi · IP and miIO token', 'Локальная сеть · IP и токен miIO')
const beta = t('Beta', 'Бета')
const accountGuide = one('#models .inline').href
const newGuide = one('#accounts').href
const homeGuide = one('.guides a').href

function element(tag, value) {
  const el = document.createElement(tag)
  el.textContent = value
  return el
}
function row(name, details, link, url) {
  const line = element('div', '')
  line.className = 'result'
  const a = element('a', link + ' ↗')
  a.href = url
  line.append(element('strong', name), element('span', details), a)
  results.append(line)
}
function renderResults() {
  const q = normalize(input.value)
  results.replaceChildren()
  results.scrollTop = 0
  examples.forEach((b) => b.classList.toggle('active', !!q && q === normalize(b.textContent)))
  if (!q) {
    const count = (type) => entries.filter((e) => e.type === type).length
    results.append(
      element('p', t('Local profiles', 'Локальные профили') + ' · ' + count('local')),
      element('p', 'Dreamehome · ' + count('dreame') + ' · ' + beta),
      element('p', 'MOVAhome · ' + count('mova') + ' · ' + beta),
      element('p', 'TROUVER · ' + count('trouver') + ' · ' + beta),
      element(
        'p',
        t('Checked after sign-in', 'Проверка после входа') +
          ' — Roborock, ECOVACS HOME, Eufy Clean, Smart Life / Tuya.',
      ),
    )
    return
  }
  for (const [pattern, name, details] of [
    [
      /^(ecovacs|deebot)/,
      'ECOVACS HOME',
      t('Compatible DEEBOT models with MQTT.', 'Совместимые DEEBOT с MQTT.'),
    ],
    [/^eufy/, 'Eufy Clean', t('Requires the newer MQTT protocol.', 'Нужен новый протокол MQTT.')],
    [
      /^(tuya|smartlife)/,
      'Smart Life / Tuya',
      t('User code and QR sign-in.', 'Вход по коду пользователя и QR-коду.'),
    ],
  ]) {
    if (pattern.test(q))
      row(
        name + ' · ' + beta,
        details + t(' Check after sign-in. No maps.', ' Проверка после входа. Без карт.'),
        t('How to connect', 'Как подключить'),
        newGuide,
      )
  }
  const exact = entries.filter((e) => e.label === q || e.key === q)
  const found = exact.length ? exact : entries.filter((e) => e.label.includes(q) || e.key.includes(q))
  if (
    q.startsWith('roborock') ||
    /^q(7|10)/.test(q) ||
    found.some((e) => e.key.startsWith('roborock') && e.label.includes(q))
  ) {
    row(
      'Roborock · ' + beta,
      t(
        'Check your robot after email sign-in. V1 and selected Q7/Q10 variants with B01 can connect. Maps require V1.',
        'Проверьте модель после входа по почте. Поддерживаются V1 и отдельные варианты Q7 и Q10 с B01. Для карт нужен V1.',
      ),
      t('Roborock setup', 'Подключение Roborock'),
      accountGuide,
    )
  }
  const groups = new Map()
  for (const e of found) {
    const key = e.type + '/' + e.name + '/' + e.basic + '/' + e.xiaomi
    if (!groups.has(key)) groups.set(key, { ...e, ids: [] })
    groups.get(key).ids.push(e.id)
  }
  for (const e of groups.values()) {
    if (e.ids.includes('deerma.vacuum.a2505')) {
      row(
        e.name + ' · ' + beta,
        e.ids.join(' · ') + t(' · Local Wi-Fi controls', ' · Управление по Wi-Fi'),
        t('Maps via Xiaomi Home', 'Карты через Xiaomi Home'),
        one('#deerma').href,
      )
      continue
    }
    if (e.xiaomi) {
      row(
        e.name,
        e.ids.join(' · ') + t(' · Local Wi-Fi', ' · По Wi-Fi'),
        t('Xiaomi Home cloud', 'Облако Xiaomi Home') + ' · ' + beta,
        one('#xiaomi').href,
      )
      continue
    }
    const cloud = { dreame: 'Dreamehome', mova: 'MOVAhome', trouver: 'TROUVER' }[e.type]
    const details =
      (e.basic ? t('Basic controls only · ', 'Только базовые команды · ') : '') + e.ids.join(' · ')
    row(
      e.name,
      details,
      cloud ? cloud + ' · ' + beta : local,
      e.type === 'trouver' ? newGuide : cloud ? homeGuide : '#help',
    )
  }
  if (!results.childElementCount)
    results.append(
      element(
        'p',
        t(
          'No profile found. Try the model ID from your vacuum’s mobile app. Roborock, ECOVACS, Eufy and Tuya are checked after sign-in.',
          'Профиль не найден. Попробуйте код модели из мобильного приложения. Roborock, ECOVACS, Eufy и Tuya проверяются после входа.',
        ),
      ),
    )
}
input.addEventListener('input', renderResults)
for (const example of examples)
  example.addEventListener('click', () => {
    input.value = example.textContent
    renderResults()
  })
renderResults()
