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
// Five cells for how many views, orange if it went far past its own followers.
export function bar(power, spread) {
  const cells = make('i', spread ? 'bar bar--spread' : 'bar')
  cells.style.setProperty('--n', power)
  return cells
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
