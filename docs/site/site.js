'use strict'

const one = (selector) => document.querySelector(selector)
const all = (selector) => [...document.querySelectorAll(selector)]
const ru = document.documentElement.lang === 'ru'
const t = (en, russian) => (ru ? russian : en)
const langLink = one('.lang')
const anchors = ['#main', '#features', '#models', '#downloads', '#history', '#community', '#guides', '#help']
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
