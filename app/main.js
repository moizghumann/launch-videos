import { Breakdown } from './breakdown.js'
import { Dock, Ruler } from './dock.js'
import { all, count, idle, one, plainClick, root, toast, typing } from './dom.js'
import { breakdown, films, moved, norm } from './film.js'
import { Filters } from './filters.js'
import { Flat } from './flat.js'
import { Gallery } from './gallery.js'
import { List } from './list.js'
import { roll } from './roll.js'
import { indexOf, search } from './search.js'
import { Stage } from './stage.js'

const everything = films.map(film => film.index)
const byPath = new Map(films.map(film => [film.path, film.index]))
for (const [old, now] of Object.entries(moved)) byPath.set('/videos/' + old, byPath.get('/videos/' + now))
let words = null // Made when there's time, or when someone starts typing.
const find = query => (query ? search((words ??= indexOf(films)), query) : null)
const input = one('[data-search]')
const status = one('[data-status]')
const siteTitle = document.title
let keyboard = false // Whether the last thing used was the keyboard.

history.scrollRestoration = 'manual'
const list = new List(films)

function build() {
  if (root.dataset.scene) {
    try { return new Gallery(films, one('[data-canvas]'), root.dataset.view, list) } catch (error) {
      console.warn('The wall can’t be drawn here, so the films are shown in a grid.', error)
      delete root.dataset.scene
      one('.wall__ring')?.remove()
    }
  }
  return new Flat(films, root.dataset.view)
}
const gallery = build()
const drawn = gallery instanceof Gallery

// The rows may still be catching up with a search.
function linkOf(film) {
  list.settle()
  return films[film].link
}

const ruler = new Ruler({ slide: index => gallery.slide(index), go: index => go(index) })
const stage = new Stage(films, gallery, { follow: reel => ruler.follow(reel), close: () => close(), go })
const told = new Breakdown(mark => stage.onpick(mark))
const dock = new Dock({
  onroom: room => {
    // Films on the wall keep clear of the dock.
    stage.measure()
    gallery.fit({ top: innerWidth < 600 ? 72 : 88, bottom: room, side: Math.min(40, Math.max(16, innerWidth * 0.028)) })
  },
  onopen: mode => {
    if (mode === 'stage') return told.show(films[stage.film])
    filters.build()
    filters.count(pool)
  },
})
// Moving along with the breakdown open shows the next film's.
stage.onfilm = film => { if (dock.open) told.show(film) }
stage.dismiss = () => {
  const { open } = dock
  dock.choose(false)
  return open
}
stage.measure()

// ---- Opening, moving along, closing

const addressOf = path => {
  const query = new URLSearchParams()
  if (input.value.trim()) query.set('q', input.value.trim())
  filters.write(query)
  const text = query.toString().replaceAll('%2C', ',')
  return path + (text ? '?' + text : '')
}

function name(film) {
  document.title = film ? film.name + ' · ' + siteTitle : siteTitle
}

let settling = 0
function present(film, options) {
  stage.show()
  dock.show('stage')
  idle(() => breakdown(films[film]))
  ruler.measure(gallery.order.length)
  gallery.open(film, options)
  announce()
  // Making the page inert restyles all of it, so the camera goes first.
  clearTimeout(settling)
  settling = setTimeout(() => {
    one('#main').inert = true
    one('#stage').focus({ preventScroll: true })
  }, drawn && !options?.instant ? 450 : 0)
}

function open(film) {
  history.pushState({ opened: true }, '', addressOf(films[film].path))
  present(film)
}

function announce() {
  const index = Math.round(gallery.reel.target)
  const film = films[gallery.filmAt(index)]
  if (!film) return
  const total = gallery.order.length
  const place = ((index % total) + total) % total
  ruler.say(place, film.name)
  one('[data-said]').textContent = `${film.name}, ${place + 1} of ${total}`
  name(film)
}

function go(index, speed) {
  if (!stage.open) return
  // The ruler counts from the first film, but the reel may have gone round a few times.
  gallery.go(index, speed)
  announce()
  const film = films[gallery.filmAt(index)]
  if (film && location.pathname !== film.path) history.replaceState(history.state, '', addressOf(film.path))
}

function leave() {
  if (!stage.open) return
  const film = gallery.filmAt(Math.round(gallery.reel.target))
  clearTimeout(settling)
  stage.hide()
  dock.show('browse')
  one('#main').inert = false
  name()
  gallery.close()
  const link = linkOf(film)
  if (gallery.view === 'list') {
    const { top, bottom } = link.getBoundingClientRect()
    if (top < 72 || bottom > innerHeight - 96) list.centre(film)
  }
  link.focus({ preventScroll: true })
}

function close() {
  if (!stage.open) return
  if (history.state?.opened) history.back()
  else history.pushState(null, '', addressOf('/'))
  leave()
}

addEventListener('popstate', () => {
  readFilters()
  const film = byPath.get(location.pathname)
  if (film === undefined) return leave()
  if (!stage.open) return present(film)
  const at = gallery.order.indexOf(film)
  const now = Math.round(gallery.reel.target)
  const total = gallery.order.length
  const around = total >= 5 ? now + ((((at - now) % total) + total + total / 2) % total) - total / 2 : at
  go(Math.round(around))
})

gallery.onopen = open
// Something that's true of a film shows every other film it's true of.
stage.onpick = mark => {
  history.pushState(null, '', '/')
  leave()
  input.value = ''
  filters.only(mark)
  filter()
}
list.el.addEventListener('click', event => {
  const link = event.target.closest('.row__link')
  if (!link || !plainClick(event)) return
  event.preventDefault()
  open(Number(link.dataset.film))
})

// ---- Gallery and list

function view(to) {
  if (to === root.dataset.view) return
  const wall = gallery.wall
  const home = drawn && (wall.grid || Math.hypot(wall.x.value, wall.y.value) < wall.cardW * 0.6)
  const middle = drawn && gallery.view === 'gallery' ? wall.at(wall.central() ?? { c: 0, r: 0 }) : list.central()
  const top = scrollY < 120
  gallery.to(to, () => {
    root.dataset.view = to
    list.map = null
    if (to === 'list') {
      list.settle()
      if (!home && middle >= 0) list.centre(middle)
      else scrollTo(0, 0)
      list.fill()
      list.arrive()
      return
    }
    list.rest()
    scrollTo(0, 0)
    if (!drawn || wall.grid) return
    const cell = top || middle === null ? null : wall.nearest(middle)
    const at = cell ? wall.place(cell) : { x: 0, y: 0 }
    wall.look(at.x, at.y)
  })
  press()
  try { localStorage.setItem('films:view', to) } catch {}
}

function press() {
  for (const button of all('[data-to]')) button.setAttribute('aria-pressed', String(button.dataset.to === root.dataset.view))
}
for (const button of all('[data-to]')) {
  button.addEventListener('click', () => view(button.dataset.to))
  // By the time the finger lifts, the rows are there.
  button.addEventListener('pointerdown', () => list.settle())
}
one('[data-skip]').addEventListener('click', event => {
  event.preventDefault()
  view('list')
  one('#films').focus()
})

// ---- Filters and search

let pool = films // What a search found, or everything.
const filters = new Filters(films, () => filter())

function fillSearch() {
  one('[data-search-form]').toggleAttribute('data-filled', Boolean(input.value))
  one('[data-search-clear]').textContent = input.value ? 'Clear' : 'Cancel'
}

let shown = ''
let still = false
function filter({ address = true } = {}) {
  const query = input.value.trim()
  const hits = find(query)
  const found = hits && new Map(hits.map(hit => [hit.film, hit]))
  pool = hits ? hits.map(hit => films[hit.film]) : films
  const order = filters.apply(pool).map(film => film.index)
  const narrowed = Boolean(hits) || filters.picked.size > 0

  filters.count(pool)
  const badge = one('[data-filter-count]')
  roll(badge.firstElementChild, filters.picked.size)
  badge.hidden = !filters.picked.size
  roll(one('[data-found]'), order.length === films.length ? count(films.length) : `${order.length} of ${count(films.length)}`)
  one('[data-types-clear]').classList.toggle('is-on', !filters.plain)
  roll(one('[data-search-count]'), query ? order.length : '')
  fillSearch()
  // A size chosen in the playbook changes what's below it. What's above stays, so nothing jumps.
  root.toggleAttribute('data-titled', still && (root.hasAttribute('data-titled') || !root.hasAttribute('data-narrowed')))
  root.toggleAttribute('data-narrowed', narrowed)
  one('[data-none]').hidden = order.length > 0
  one('[data-none-text]').textContent = query ? `Nothing here matches “${query}”${filters.picked.size ? ' with those filters' : ''}.` : 'No film matches all of that.'
  if (address && !stage.open) history.replaceState(history.state, '', addressOf(location.pathname))

  const key = [narrowed, filters.order, order].join()
  if (key === shown) return
  const first = !shown
  shown = key
  list.show(order, { hits: found && order.map(film => found.get(film)), ranked: Boolean(hits) || filters.order !== 'newest', measure: filters.order, choice: filters.choice(pool) })
  if (gallery.view === 'list' && !first && !still) scrollTo(0, 0)
  if (!first || narrowed || filters.order !== 'newest') gallery.find(order, { grid: narrowed })
  if (first && narrowed) gallery.title?.jump(0)
  if (!first) status.textContent = count(order.length)
}

function readFilters() {
  const query = new URLSearchParams(location.search)
  input.value = query.get('q') ?? ''
  filters.read(query)
  filter({ address: false })
}

function clearFilters() {
  filters.clear()
  input.value = ''
  filter()
}

// The letter shows first, then what it finds, once a frame at most.
let typed = 0
input.addEventListener('input', () => {
  fillSearch()
  typed ||= requestAnimationFrame(() => setTimeout(() => {
    typed = 0
    filter()
  }))
})
input.addEventListener('focus', () => dock.choose(false))
one('[data-search-form]').addEventListener('submit', event => {
  event.preventDefault()
  filter()
  if (!input.value.trim() || !one('[data-none]').hidden) return
  input.blur()
  open(gallery.order[0])
})
input.addEventListener('keydown', event => {
  if (event.key !== 'ArrowDown' || !gallery.order.length) return
  event.preventDefault()
  linkOf(gallery.order[0]).focus()
})
one('[data-search-clear]').addEventListener('mousedown', event => event.preventDefault())
one('[data-search-clear]').addEventListener('click', () => {
  if (!input.value) return input.blur()
  input.value = ''
  filter()
  input.focus()
})
one('[data-types-clear]').addEventListener('click', () => {
  filters.clear()
  filter()
})
list.playbook.onpick = (key, mark) => {
  still = true
  filters.choose(key, mark)
  still = false
}
// What worked for these is above the list, and here the best come first.
one('[data-see-playbook]').addEventListener('click', () => {
  dock.choose(false)
  filters.order = 'beat'
  filter()
  if (gallery.view !== 'list') view('list')
  const top = () => list.playbook.el.getBoundingClientRect().top + scrollY - 96
  requestAnimationFrame(() => scrollTo({ top: Math.max(0, top()), behavior: drawn ? 'smooth' : 'auto' }))
})
one('[data-none-clear]').addEventListener('click', clearFilters)
// On the way back to the start, the rocket you pressed takes off, and one comes up above the title as you arrive.
const [above, pressed] = document.querySelectorAll('.sign__strip')
above.addEventListener('animationend', () => { root.dataset.counted = 'true' }, { once: true })
const row = (y, steps, offset) => ({ transform: `translateY(${y}px)`, easing: `steps(${steps})`, offset })
function lift() {
  if (!drawn) return
  pressed.animate([row(0, 1), row(-1, 4, 0.08), row(-5, 8, 0.2), row(-13, 1, 0.36), row(13, 8, 0.36), row(5, 4, 0.64), row(1, 1, 0.87), row(0, 1)], 860)
  above.animate([row(13, 8), row(5, 4, 0.43), row(1, 1, 0.8), row(0, 1)], { duration: 540, delay: 360, fill: 'backwards' })
}
function home() {
  lift()
  clearFilters()
  if (gallery.view === 'list') scrollTo({ top: 0, behavior: drawn ? 'smooth' : 'auto' })
  else gallery.goHome()
}
one('[data-home]').addEventListener('click', home)
one('.mark').addEventListener('click', event => {
  if (!plainClick(event)) return
  event.preventDefault()
  if (stage.open) {
    history.pushState(null, '', '/')
    leave()
  }
  home()
})

// ---- Keyboard

for (const button of all('[data-step]')) button.addEventListener('click', () => stage.step(Number(button.dataset.step)))
// With the breakdown open, that's what this closes first.
one('[data-close]').addEventListener('click', () => (dock.open ? dock.choose(false) : close()))

list.el.addEventListener('focusin', event => {
  const film = event.target.closest('.row__link')?.dataset.film
  if (film !== undefined && keyboard) gallery.focus(Number(film))
})
list.el.addEventListener('focusout', event => { if (!list.el.contains(event.relatedTarget)) gallery.unfocus() })
addEventListener('pointerdown', () => { keyboard = false }, true)

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
document.addEventListener('keydown', event => {
  keyboard = true
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
  const { key } = event
  if (typing(event.target)) {
    if (key !== 'Escape') return
    if (input.value) {
      input.value = ''
      filter()
    } else input.blur()
    return
  }
  if (stage.open) {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[key]
    if (by) stage.step(by)
    else if (key === 'Home' || key === 'End') {
      const total = gallery.order.length
      go(Math.floor(Math.round(gallery.reel.target) / total) * total + (key === 'End' ? total - 1 : 0))
    } else if (key === 'Escape') close()
    else if (key === 'v') stage.visit.click()
    else if (key === 'c') stage.copy()
    else if (key === 'b' && films[stage.film]?.numbers) dock.choose(!dock.open)
    else return
    return event.preventDefault()
  }
  if (key === '/') {
    event.preventDefault()
    input.focus()
  } else if (key === 'Escape' && root.hasAttribute('data-narrowed')) clearFilters()
  else if (drawn && gallery.view === 'gallery' && ARROWS[key] && !event.target.closest('.dock')) {
    event.preventDefault()
    const film = gallery.toward(...ARROWS[key])
    if (film >= 0) linkOf(film).focus({ preventScroll: true })
    else if (film === -1) document.activeElement?.blur?.()
  }
})

// ---- The rest of the page

addEventListener('scroll', () => {
  if (root.dataset.view === 'list') list.fill()
  gallery.scrolled()
}, { passive: true })
addEventListener('resize', () => { if (root.dataset.view === 'list' || !drawn) list.fill() })
for (const type of ['wheel', 'touchmove']) addEventListener(type, () => gallery.hurry(), { passive: true })
const clock = one('[data-clock]')
const tell = () => roll(clock, new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date()))
tell()
setInterval(tell, 15000)

input.placeholder = `Search ${count(films.length)}…`
press()
dock.shape()
readFilters()
const first = byPath.get(location.pathname)
if (first !== undefined) present(first, { instant: true })
else {
  if (location.pathname !== '/') {
    history.replaceState(null, '', '/')
    toast('That film isn’t here any more.', 4000)
  }
  if (drawn && gallery.view === 'gallery') {
    await gallery.warm(1200)
    // Someone may already have moved on while the pictures loaded.
    if (!gallery.begun && gallery.view === 'gallery') gallery.arrive()
  }
}
root.dataset.ready = 'true'
// Everything else can wait for a quiet moment: the rows for the keyboard and screen readers, then what search needs.
idle(() => {
  list.settle()
  idle(() => {
    words ??= indexOf(films)
    norm()
    idle(() => filters.build())
  })
})
