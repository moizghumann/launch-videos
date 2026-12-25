import { count, one, root } from './dom.js'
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
  found = [] // By a search, best first.
  arriving = []
  calm = () => true // Whether nothing is moving, so there's time to measure.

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
    addEventListener('resize', () => {
      if (!this.width || this.el.clientWidth === this.width) return
      this.forget()
      this.measure(600)
    })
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
    this.found = hits ? order.map(film => this.films[film]) : []
    this.best.append(...this.found.map(film => film.row))
    if (this.watch) this.give(this.found)
    this.forget()
    this.measure(600)
    for (const { rows, films, section, total } of this.groups) {
      const left = films.filter(film => kept.has(film.index)).length
      section.hidden = Boolean(hits) || !left
      total.textContent = count(left)
      if (!hits && films.some(film => film.row.parentNode !== rows)) rows.append(...films.map(film => film.row))
    }
  }

  // The films in or near the window. Only these are ever measured or moved: asking about every row makes a phone stutter.
  near(margin = innerHeight) {
    const close = element => {
      const { top, bottom, height } = element.getBoundingClientRect()
      return height > 0 && bottom > -margin && top < innerHeight + margin
    }
    const found = this.groups.filter(({ section }) => !section.hidden && close(section)).flatMap(({ films }) => films)
    if (!this.best.hidden && close(this.best)) found.push(...this.found)
    return found.filter(film => !film.row.hidden)
  }

  // Thumbnails load once their month comes near.
  fill() {
    this.give(root.dataset.scene ? [...this.near(), ...this.found] : this.films)
    if (this.watch || !root.dataset.scene) return
    this.watch = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue
        this.watch.unobserve(target)
        this.give(this.groups.find(({ section }) => section === target).films)
      }
    }, { rootMargin: '100% 0px' })
    for (const { section } of this.groups) this.watch.observe(section)
  }

  give(films) {
    const empty = films.filter(film => !film.given)
    if (!empty.length) return
    const width = empty[0].thumb.clientWidth * devicePixelRatio
    for (const film of empty) {
      film.given = true
      one('img', film.thumb).src = (width > 380 && film.shots[1]) || film.shots[0]
    }
  }

  // Learns how tall each month is, a month at a time, so that those out of sight can be skipped without the page jumping.
  measure(wait = 60) {
    if (!root.dataset.scene) return
    clearTimeout(this.measuring)
    this.measuring = setTimeout(() => {
      if (!this.calm()) return this.measure(300)
      const width = this.el.clientWidth
      if (width !== this.width) this.forget()
      this.width = width
      const next = this.groups.find(({ section }) => !section.hidden && !section.classList.contains('is-measured'))
      if (!next) return
      const { section } = next
      section.style.contentVisibility = 'visible'
      section.style.setProperty('--tall', section.getBoundingClientRect().height + 'px')
      section.style.contentVisibility = ''
      section.classList.add('is-measured')
      this.measure()
    }, wait)
  }

  forget() {
    for (const { section } of this.groups) section.classList.remove('is-measured')
  }

  // The words of the rows in sight arrive one row after the other.
  arrive() {
    this.settle()
    if (this.el.clientWidth !== this.width) {
      this.forget()
      this.measure(1500)
    }
    const seen = element => {
      const { top, bottom, height } = element.getBoundingClientRect()
      return height > 0 && bottom > 0 && top < innerHeight
    }
    const near = this.near(0)
    const rows = near.map(film => film.row).filter(seen)
    rows.forEach((row, i) => row.style.setProperty('--i', i))
    const titles = this.groups.filter(({ films }) => films.some(film => near.includes(film))).map(({ section }) => one('.month__title', section))
    this.arriving = [...rows, ...titles]
    for (const element of this.arriving) element.classList.add('is-arriving')
  }

  settle() {
    for (const element of this.arriving) element.classList.remove('is-arriving')
    this.arriving = []
  }

  // The row nearest the middle of the window.
  central() {
    let found = null
    let least = Infinity
    for (const film of this.near()) {
      const { top, height } = film.row.getBoundingClientRect()
      const far = Math.abs(top + height / 2 - innerHeight / 2)
      if (height && far < least) [least, found] = [far, film.index]
    }
    return found
  }
}
