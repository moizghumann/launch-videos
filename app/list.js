import { all, one } from './dom.js'
import { marked } from './search.js'

const monthName = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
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
        const title = make('h3', 'month__name', undated ? 'Earlier in ' + film.month.slice(0, 4) : monthName.format(new Date(film.month + '-01T00:00:00Z')))
        const rows = make('ol', 'month__films')
        rows.role = 'list'
        group = { month: film.month, rows, films: [], section: make('section', 'month', title, rows) }
        this.groups.push(group)
      }
      group.films.push(film)
      group.rows.append(this.row(film))
    }
    this.el.append(...this.groups.map(group => group.section))
  }

  row(film) {
    const image = make('img')
    Object.assign(image, { alt: '', loading: 'lazy', decoding: 'async', crossOrigin: 'anonymous', draggable: false, src: film.shots[0] })
    film.thumb = make('span', 'row__thumb', image)
    film.nameEl = make('span', 'row__name', film.name)
    film.noteEl = make('span', 'row__note', film.note)
    const title = make('span', 'row__title', film.nameEl)
    if (film.founder) title.append(' ', make('span', 'badge', 'Founder-led'))
    const link = make('a', 'row__link', film.thumb, make('span', 'row__words', title, ' ', film.noteEl), ' ', make('span', 'row__types', film.types.join(', ')), ' ', make('span', 'row__number', film.number))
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
    for (const { rows, films, section } of this.groups) {
      section.hidden = Boolean(hits) || !films.some(film => kept.has(film.index))
      if (!hits && films.some(film => film.row.parentNode !== rows)) rows.append(...films.map(film => film.row))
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
