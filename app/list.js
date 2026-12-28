import { bolts, count, idle, make, one, root } from './dom.js'
import { grid, norm, sheet } from './film.js'
import { clamp } from './motion.js'
import { lift, RATES, times } from './launch.js'
import { Playbook } from './playbook.js'
import { roll } from './roll.js'
import { marked } from './search.js'

const monthName = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
// Short, as in "3d ago". Only the year where that's all we know.
export function ago(film, now = Date.now()) {
  if (film.day.length === 4) return film.day
  const days = Math.max(0, Math.floor((now - new Date(film.day)) / 864e5))
  if (days < 1) return 'Today'
  if (days < 14) return days + 'd ago'
  if (days < 60) return Math.floor(days / 7) + 'w ago'
  return days < 365 ? Math.floor(days / 30.4) + 'mo ago' : Math.floor(days / 365) + 'y ago'
}

const highlight = (element, text, words) => {
  if (words) element.replaceChildren(...marked(text, words).map(([part, on]) => (on ? make('mark', '', part) : part)))
  else element.textContent = text
}

// Beside the views: what the films are in order of, or how far this one went past its followers.
const MEASURES = {
  beat: film => times(lift(film.launch, norm())) + ' the usual',
  saved: film => Math.round(RATES.saved(film.launch)) + ' saves per 10K',
}

// The films as rows by month. It is also what screen readers and the keyboard use in the gallery.
// Every row is there as a link with a name. The rest of it is put in only near the window, and moves on
// to another row afterwards. Rows are all as tall, so where one is can be worked out instead of measured.
export class List {
  el = one('#films')
  best = one('[data-best]')
  playbook = new Playbook()
  parts = [] // Runs of rows in sight of the filters: { films, rows }.
  spare = []
  filled = new Set()
  arriving = []
  map = null
  built = false
  next = null // The films to show, once someone looks.
  y = 0 // How far the page is scrolled.

  constructor(films) {
    this.films = films
    this.next = { order: films.map(film => film.index), choice: { types: [], films } }
    addEventListener('resize', () => { this.map = null })
    addEventListener('scroll', () => { this.y = scrollY }, { passive: true })
    new ResizeObserver(() => { this.map = null }).observe(one('.page'))
  }

  build() {
    if (this.built) return
    this.built = true
    this.groups = []
    for (const film of this.films) {
      let group = this.groups.at(-1)
      if (group?.month !== film.month) {
        const total = make('span', 'month__count')
        const title = make('h3', 'month__title', make('span', '', film.day.length === 4 ? 'Sometime in ' + film.day : monthName.format(new Date(film.month + '-01'))), ' ', total)
        const rows = make('ol', 'month__films')
        rows.role = 'list'
        group = { month: film.month, total, title, rows, films: [], section: make('section', 'month', title, rows) }
        this.groups.push(group)
      }
      film.nameEl = make('span', 'row__name', film.name)
      film.link = make('a', 'row__link', film.nameEl)
      film.link.href = film.path
      film.link.draggable = false
      film.link.dataset.film = film.index
      film.row = make('li', 'row', film.link)
      group.films.push(film)
      group.rows.append(film.row)
    }
    this.el.append(...this.groups.map(group => group.section))
  }

  // `hits` come from a search. `ranked` films are in an order of their own, so the months go.
  // Without that the months stay, minus the films left out. `choice` is for the playbook.
  show(order, { hits, ranked, measure, choice }) {
    this.next = { order, hits, ranked, measure, choice }
    // In the gallery nobody sees the rows, so they can wait until there's time.
    if (root.dataset.view === 'list' || !root.dataset.scene) this.settle()
    else {
      clearTimeout(this.later)
      this.later = setTimeout(() => this.settle(), 400)
    }
  }

  // Brings the rows up to date.
  settle() {
    clearTimeout(this.later)
    if (!this.next) return
    this.build()
    const { order, hits, ranked, choice } = this.next
    this.measure = MEASURES[this.next.measure]
    this.next = this.map = null
    const kept = new Set(order)
    const found = new Map(hits?.map(hit => [hit.film, hit.hits]))
    for (const film of this.films) {
      const out = !kept.has(film.index)
      if (film.row.hidden !== out) film.row.hidden = out
      film.hits = found.get(film.index)
    }
    this.playbook.show(order.map(film => this.films[film]), choice)
    this.best.hidden = !ranked
    if (ranked) this.best.append(...order.map(film => this.films[film].row))
    let near = 3 // Further down nobody sees a count turn.
    for (const { rows, films, section, total } of this.groups) {
      const left = films.filter(film => kept.has(film.index)).length
      const out = Boolean(ranked) || !left
      roll(total, count(left), out || near-- <= 0 ? null : total)
      section.hidden = out
      rows.style.setProperty('--rows', left)
      if (!ranked && rows.childElementCount !== films.length) rows.append(...films.map(film => film.row))
    }
    this.parts = ranked
      ? [{ rows: this.best, films: order.map(film => this.films[film]) }]
      : this.groups.filter(({ section }) => !section.hidden).map(({ rows, title, films }) => ({ rows, title, films: films.filter(film => kept.has(film.index)) }))
    for (const film of this.films) film.part = null
    for (const part of this.parts) part.films.forEach((film, place) => Object.assign(film, { part, place }))
    if (root.dataset.view === 'list' || !root.dataset.scene) this.fill()
  }

  // ---- Where things are

  // The page is asked once, after it changes. Everything else follows from that.
  get where() {
    if (this.map) return this.map
    const sample = this.parts[0]?.films[0]
    if (!sample) return null
    this.dress(sample)
    const y = (this.y = scrollY)
    const row = sample.row.getBoundingClientRect()
    const thumb = sample.body.thumb.getBoundingClientRect()
    for (const part of this.parts) part.top = part.rows.getBoundingClientRect().top + y
    return (this.map = { window: innerHeight, row: row.height, x: thumb.left + thumb.width / 2, y: thumb.top - row.top + thumb.height / 2, w: thumb.width, h: thumb.height })
  }

  // The middle of a film's thumbnail in the window, or nothing if the film is filtered out.
  box(film) {
    const { part, place } = this.films[film]
    const { where } = this
    return part && where ? { x: where.x, y: part.top + place * where.row + where.y - this.y, w: where.w, h: where.h } : null
  }

  // The films whose rows are in the window, or this close to it.
  near(margin = 0) {
    const { where } = this
    if (!where) return []
    const [from, to] = [this.y - margin, this.y + where.window + margin]
    return this.parts.flatMap(({ top, films }) => films.slice(Math.max(0, Math.floor((from - top) / where.row)), Math.max(0, Math.ceil((to - top) / where.row))))
  }

  // The film whose row is nearest the middle of the window.
  central() {
    const middle = innerHeight / 2
    if (root.dataset.view !== 'list') return Number(document.elementFromPoint(innerWidth / 2, middle)?.closest('.row')?.firstElementChild.dataset.film ?? -1)
    let [found, least] = [null, Infinity]
    for (const { index } of this.near()) {
      const far = Math.abs(this.box(index).y - middle)
      if (far < least) [found, least] = [index, far]
    }
    return found
  }

  centre(film) {
    const { part, place } = this.films[film]
    const { where } = this
    if (part && where) scrollTo(0, part.top + (place + 0.5) * where.row - innerHeight / 2)
    this.y = scrollY
  }

  // ---- What's in the rows

  // Everything but the name. Made once for each row in sight, then used over and over.
  body() {
    if (this.spare.length) return this.spare.pop()
    const image = make('img')
    Object.assign(image, { alt: '', decoding: 'async', draggable: false })
    const [number, thumb, types, note, pulse, when] = ['number', 'thumb', 'types', 'note', 'pulse', 'when'].map(part => make('span', 'row__' + part))
    thumb.append(image)
    return { image, number, thumb, types, note, pulse, when, el: make('span', 'row__body', number, thumb, types, ' ', note, ' ', pulse, ' ', when) }
  }

  stale(film) { return !film.body || film.marked !== film.hits || film.body.measure !== this.measure }

  dress(film) {
    if (film.marked !== film.hits) {
      film.marked = film.hits
      highlight(film.nameEl, film.name, film.hits)
      if (film.body) highlight(film.body.note, film.note, film.hits)
    }
    if (film.body) {
      if (film.body.measure !== this.measure) this.gauge(film)
      return
    }
    const body = (film.body = this.body())
    body.number.textContent = film.number
    body.when.textContent = ago(film)
    this.gauge(film)
    highlight(body.note, film.note, film.hits)
    body.types.replaceChildren(...[film.founder && make('span', 'tag badge', 'Founder-led'), ...film.types.map(type => make('span', 'tag', type))].filter(Boolean))
    // The sheet shows at once, and the sharp picture over it when it's there.
    const { columns, band } = grid
    const row = Math.floor(film.slot / columns)
    body.image.style.background = `url("${sheet[Math.floor(row / band)]}") ${(100 * (film.slot % columns)) / (columns - 1)}% ${(100 * (row % band)) / (band - 1)}% / ${columns * 100}% ${band * 100}%`
    body.image.src = film.card()
    film.link.append(' ', body.el)
    this.filled.add(film)
  }

  gauge(film) {
    const { pulse } = film.body
    film.body.measure = this.measure
    if (!film.numbers) return pulse.replaceChildren()
    const [count, of] = film.count
    pulse.replaceChildren(bolts(film.power, film.spread), make('span', 'row__views', count, of === 'views' ? make('span', 'unseen', ' views') : ' ' + of), ' ', make('span', 'row__reach', film.whose ?? this.measure?.(film) ?? film.reach + ' followers'))
  }

  undress(film) {
    const { body } = film
    film.body = null
    film.nameEl.nextSibling?.remove()
    body.el.remove()
    body.image.removeAttribute('src')
    this.filled.delete(film)
    this.spare.push(body)
  }

  // Dresses the rows in the window, then those around it when there's time.
  fill() {
    if (!this.built) return
    if (!root.dataset.scene) return this.fillAll()
    const { where } = this
    if (!where) return
    for (const film of this.near(where.window * 0.25)) this.dress(film)
    if (this.filling) return
    this.filling = true
    idle(() => {
      this.filling = false
      if (root.dataset.view !== 'list' || !this.where) return
      const bare = this.near(where.window * 2).filter(film => this.stale(film))
      for (const film of bare.slice(0, 8)) this.dress(film)
      if (bare.length > 8) return this.fill()
      if (this.filled.size < 90) return
      const kept = new Set(this.near(where.window * 4))
      for (const film of this.filled) if (!kept.has(film) && film !== this.parts[0].films[0]) this.undress(film)
    })
  }

  // Without the wall the rows are the gallery too, so all of them are dressed, a few at a time.
  fillAll() {
    clearTimeout(this.filling)
    const bare = this.parts.flatMap(({ films }) => films).filter(film => this.stale(film))
    for (const film of bare.slice(0, 24)) {
      this.dress(film)
      film.body.image.loading = 'lazy'
    }
    if (bare.length > 24) this.filling = setTimeout(() => this.fillAll(), 30)
  }

  // The rows in sight arrive one after the other.
  arrive() {
    this.rest()
    const films = this.near()
    films.forEach(({ row }, i) => row.style.setProperty('--i', clamp(i, 0, 10)))
    this.arriving = [...films.map(film => film.row), ...new Set(films.map(film => film.part.title).filter(Boolean))]
    for (const element of this.arriving) element.classList.add('is-arriving')
  }

  rest() {
    for (const element of this.arriving) element.classList.remove('is-arriving')
    this.arriving = []
  }
}
