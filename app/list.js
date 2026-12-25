import { all, count, one } from './dom.js'
import { marked } from './search.js'

const monthName = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
// Short, as in "3d ago". Only the year where that's all we know.
export function ago(film, now = Date.now()) {
  if (film.month.endsWith('-00')) return film.month.slice(0, 4)
  const days = Math.max(0, Math.floor((now - new Date(film.date)) / 864e5))
  if (days < 1) return 'Today'
  if (days < 14) return days + 'd ago'
  if (days < 60) return Math.floor(days / 7) + 'w ago'
  return days < 365 ? Math.floor(days / 30.4) + 'mo ago' : Math.floor(days / 365) + 'y ago'
}

const make = (tag, className, ...inside) => {
  const element = document.createElement(tag)
  if (className) element.className = className
  element.append(...inside)
  return element
}

// The films as rows by month. It is also what screen readers and the keyboard use in the gallery.
export class List {
  el = one('#films')
  best = one('[data-best]')
  groups = []

  constructor(films) {
    this.films = films
    for (const film of films) {
      let group = this.groups.at(-1)
      if (group?.month !== film.month) {
        const undated = film.month.endsWith('-00')
        const total = make('span', 'month__count')
        const title = make('h3', 'month__title', make('span', '', undated ? 'Sometime in ' + film.month.slice(0, 4) : monthName.format(new Date(film.month + '-01T00:00:00Z'))), ' ', total)
        const rows = make('ol', 'month__films')
        rows.role = 'list'
        group = { month: film.month, total, rows, films: [], section: make('section', 'month', title, rows) }
        this.groups.push(group)
      }
      group.films.push(film)
      group.rows.append(this.row(film))
    }
    this.el.append(...this.groups.map(group => group.section))
  }

  row(film) {
    const image = make('img')
    Object.assign(image, { alt: '', loading: 'lazy', decoding: 'async', crossOrigin: 'anonymous', draggable: false })
    film.thumb = make('span', 'row__thumb', image)
    film.nameEl = make('span', 'row__name', film.name)
    film.noteEl = make('span', 'row__note', film.note)
    const tags = film.types.map(type => make('span', 'tag', type))
    if (film.founder) tags.unshift(make('span', 'tag badge', 'Founder-led'))
    const title = make('span', 'row__title', film.nameEl, ' ', make('span', 'row__types', ...tags.flatMap(tag => [tag, ' '])))
    const link = make('a', 'row__link', make('span', 'row__number', film.number), film.thumb, title, ' ', film.noteEl, ' ', make('span', 'row__when', ago(film)))
    link.href = film.path
    link.draggable = false
    link.dataset.film = film.index
    film.link = link
    film.row = make('li', 'row', link)
    return film.row
  }

  // `hits` come from a search, best first. Without them the months stay, minus the films left out.
  show(order, hits) {
    const kept = new Set(order)
    const found = new Map(hits?.map(hit => [hit.film, hit.hits]))
    for (const film of this.films) {
      film.row.hidden = !kept.has(film.index)
      const words = found.get(film.index)
      if (film.hits === words) continue
      film.hits = words
      for (const [element, text] of [[film.nameEl, film.name], [film.noteEl, film.note]]) {
        element.replaceChildren(...marked(text, words).map(([part, on]) => (on ? make('mark', '', part) : part)))
      }
    }
    this.best.hidden = !hits
    if (hits) this.best.append(...order.map(film => this.films[film].row))
    for (const { rows, films, section, total } of this.groups) {
      const left = films.filter(film => kept.has(film.index)).length
      section.hidden = Boolean(hits) || !left
      total.textContent = count(left)
      if (!hits && films.some(film => film.row.parentNode !== rows)) rows.append(...films.map(film => film.row))
    }
  }

  // Every waiting image is watched by the browser, so they only get their pictures once the list is used.
  fill() {
    if (this.filled) return
    this.filled = true
    const width = Math.max(...all('.row__thumb', this.el).slice(0, 8).map(thumb => thumb.clientWidth)) * devicePixelRatio
    for (const film of this.films) one('img', film.thumb).src = (width > 380 && film.shots[1]) || film.shots[0]
  }

  // Numbers the rows in sight, so that their words arrive one after the other.
  stagger() {
    let i = 0
    for (const { row } of this.films) {
      const { top, bottom, height } = row.getBoundingClientRect()
      const seen = height > 0 && bottom > 0 && top < innerHeight
      if (seen) row.style.setProperty('--i', i++)
      else row.style.removeProperty('--i')
    }
  }

  // The row nearest the middle of the window.
  central() {
    const middle = innerHeight / 2
    let found = null
    let least = Infinity
    for (const link of all('.row:not([hidden]) .row__link', this.el)) {
      const { top, height } = link.getBoundingClientRect()
      const far = Math.abs(top + height / 2 - middle)
      if (height && far < least) [least, found] = [far, Number(link.dataset.film)]
    }
    return found
  }
}
