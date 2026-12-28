export const one = (selector, root = document) => root.querySelector(selector)
export const all = (selector, root = document) => [...root.querySelectorAll(selector)]
export const root = document.documentElement
export const typing = target => Boolean(target?.closest?.('input, textarea, select, [contenteditable]'))
export const plainClick = event =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
export const idle = window.requestIdleCallback ?? (task => setTimeout(task, 40)) // Safari has no idle callback.
export const make = (tag, className, ...inside) => {
  const element = document.createElement(tag)
  if (className) element.className = className
  element.append(...inside)
  return element
}
// One bolt for every ten times more views, orange if it went far past its own followers.
export function bolts(power, spread, row = make('i')) {
  row.className = spread ? 'bolts bolts--spread' : 'bolts'
  row.style.setProperty('--n', power)
  return row
}
// Drawn with a line, like the bolts.
const ICONS = {
  like: 'M8 13.3C4.6 11 2.2 8.9 2.2 6.3a2.95 2.95 0 0 1 5.8-.9 2.95 2.95 0 0 1 5.8.9c0 2.6-2.4 4.7-5.8 7z',
  save: 'M4.2 2.6h7.6v10.8L8 10.6l-3.8 2.8z',
  reply: 'M8 2.7c3.2 0 5.7 2.1 5.7 4.8s-2.5 4.8-5.7 4.8c-.5 0-1-.1-1.5-.2L3.7 13.5l.3-2.7C2.9 9.9 2.3 8.8 2.3 7.5 2.3 4.8 4.8 2.7 8 2.7z',
  repost: 'M2.2 6.2l2.3-2.3 2.3 2.3M4.5 4.1v6.2c0 .8.6 1.4 1.4 1.4h2.5M13.8 9.8l-2.3 2.3-2.3-2.3M11.5 11.9V5.7c0-.8-.6-1.4-1.4-1.4H7.6',
}
export function icon(name) {
  const holder = make('span')
  holder.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`
  return holder.firstChild
}
export const count = n => n + (n === 1 ? ' film' : ' films')

let hide = 0
export function toast(text, time = 2400) {
  const note = one('.toast')
  note.textContent = text
  note.classList.add('is-on')
  clearTimeout(hide)
  hide = setTimeout(() => note.classList.remove('is-on'), time)
}
