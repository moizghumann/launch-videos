import { bolts, make, one } from './dom.js'
import { norm } from './film.js'
import { GROUPS, lift, MEANING, NAMES, ORDERS, RATES } from './launch.js'
import { roll } from './roll.js'

const LEGEND = [[2, false, '100K views'], [3, false, '1M'], [4, false, '10M'], [1, true, 'Ten or more for each follower']]
const RANKS = { views: ({ numbers }) => numbers?.views, beat: ({ launch }) => launch && lift(launch, norm()), saved: ({ launch }) => launch && RATES.saved(launch) }

// What the films are narrowed down by, and their order. Everything chosen has to be true of a film,
// and a choice that would leave nothing can't be made.
export class Filters {
  picked = new Set()
  order = 'newest'
  tab = GROUPS[0].key
  tabs = new Map()
  chips = new Map()
  el = { tabs: one('[data-tabs]'), picks: one('[data-picks]'), hint: one('[data-hint]'), order: one('[data-order]') }

  constructor(films, changed) {
    Object.assign(this, { films, changed })
    const total = type => films.filter(film => film.types.includes(type)).length
    const types = [...new Set(films.flatMap(film => film.types))].map(type => [type, total(type)]).sort((a, b) => b[1] - a[1])
    this.groups = [...GROUPS, { key: 'type', name: 'Product', hint: '', picks: Object.fromEntries(types.map(([type]) => [type, type])) }]
    this.groupOf = new Map(this.groups.flatMap(group => Object.keys(group.picks).map(mark => [mark, group])))
    this.el.order.append(...Object.entries(ORDERS).map(([value, name]) => new Option(name, value)))
    this.el.order.addEventListener('change', () => {
      this.order = this.el.order.value
      changed()
    })
  }

  nameOf(mark) { return NAMES[mark] ?? mark }

  // ---- Choosing

  // Those in the same group that this one takes the place of.
  rivals(mark) {
    const { one: single, also = [], picks } = this.groupOf.get(mark)
    return single && !also.includes(mark) ? Object.keys(picks).filter(other => other !== mark && !also.includes(other)) : []
  }

  toggle(mark) {
    if (!this.picked.delete(mark)) {
      for (const other of this.rivals(mark)) this.picked.delete(other)
      this.picked.add(mark)
      this.last = mark
    }
    this.changed()
  }

  // In one group only this, or nothing.
  choose(key, mark) {
    for (const other of Object.keys(this.picksOf(key))) this.picked.delete(other)
    if (mark) this.picked.add(mark)
    this.last = mark
    this.changed()
  }

  only(mark) {
    this.clear()
    this.picked.add(mark)
    this.last = mark
    this.open(this.groupOf.get(mark).key)
  }

  clear() {
    this.picked.clear()
    this.order = 'newest'
  }

  get plain() { return !this.picked.size && this.order === 'newest' }

  test(film, but = []) {
    for (const mark of this.picked) if (!but.includes(mark) && !film.marks.has(mark)) return false
    return true
  }

  picksOf(key) { return this.groups.find(group => group.key === key).picks }

  // For the playbook: the size and the types chosen and, from a list of films, those that would match with any size.
  choice(films) {
    const [sizes, types] = ['size', 'type'].map(key => Object.keys(this.picksOf(key)))
    const chosen = marks => marks.filter(mark => this.picked.has(mark))
    return { size: chosen(sizes)[0], types: chosen(types), films: films.filter(film => this.test(film, sizes)) }
  }

  // From a list of films, those that match, in the order that was asked for.
  apply(films) {
    if (this.plain) return films
    norm() // Works out what's true of each film.
    const kept = films.filter(film => this.test(film))
    const rank = RANKS[this.order]
    if (!rank) return kept
    const worth = new Map(kept.map(film => [film, rank(film) ?? -1]))
    return kept.sort((a, b) => worth.get(b) - worth.get(a))
  }

  // ---- In the address. Types keep the name they had before there were other things to choose.

  read(query) {
    this.clear()
    for (const mark of [query.get('type'), query.get('how')].join().split(',')) if (this.groupOf.has(mark)) this.picked.add(mark)
    if (query.get('order') in ORDERS) this.order = query.get('order')
  }

  write(query) {
    const typed = mark => this.groupOf.get(mark).key === 'type'
    const [types, how] = [[...this.picked].filter(typed), [...this.picked].filter(mark => !typed(mark))]
    if (types.length) query.set('type', types.join())
    if (how.length) query.set('how', how.join())
    if (this.order !== 'newest') query.set('order', this.order)
  }

  // ---- The panel

  // Made the first time it's needed.
  build() {
    if (this.tabs.size) return
    norm()
    for (const group of this.groups) {
      const tab = make('button', 'tab', group.name)
      Object.assign(tab, { type: 'button', id: 'tab-' + group.key })
      tab.setAttribute('role', 'tab')
      tab.setAttribute('aria-controls', 'picks')
      tab.addEventListener('click', () => this.open(group.key))
      this.tabs.set(group.key, tab)
      const marks = Object.keys(group.picks)
      group.items = marks.map((mark, i) => {
        const chip = make('button', 'chip', group.picks[mark] + ' ', make('span', 'chip__count'))
        chip.type = 'button'
        if (MEANING[mark]) chip.title = MEANING[mark]
        chip.addEventListener('click', () => this.toggle(mark))
        this.chips.set(mark, chip)
        const item = make('li', '', chip)
        item.style.setProperty('--i', marks.length - i)
        return item
      })
    }
    this.el.tabs.append(...this.tabs.values())
    this.el.tabs.addEventListener('keydown', event => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
      if (!by) return
      event.preventDefault()
      event.stopPropagation()
      const keys = [...this.tabs.keys()]
      this.open(keys.at((keys.indexOf(this.tab) + by) % keys.length))
      this.tabs.get(this.tab).focus()
    })
    this.open(this.tab)
  }

  open(key) {
    this.tab = key
    if (!this.tabs.size) return
    const group = this.groups.find(group => group.key === key)
    for (const [other, tab] of this.tabs) {
      tab.setAttribute('aria-selected', String(other === key))
      tab.tabIndex = other === key ? 0 : -1
    }
    this.el.picks.setAttribute('aria-labelledby', 'tab-' + key)
    this.el.picks.replaceChildren(...group.items)
    this.explain()
  }

  // What was chosen last means, or what the tab is about.
  explain() {
    const { key, hint } = this.groups.find(group => group.key === this.tab)
    const chosen = this.picked.has(this.last) && this.groupOf.get(this.last).key === key && MEANING[this.last]
    if (chosen || key !== 'result') this.el.hint.textContent = chosen || hint
    else this.el.hint.replaceChildren(...LEGEND.map(([power, spread, text]) => make('span', '', bolts(power, spread), text)))
    this.el.hint.hidden = !this.el.hint.textContent
  }

  // Each count is how many would be left, out of `films`.
  count(films) {
    this.el.order.value = this.order
    if (!this.tabs.size) return
    for (const [mark, chip] of this.chips) {
      const on = this.picked.has(mark)
      const rivals = this.rivals(mark)
      const left = films.filter(film => film.marks.has(mark) && this.test(film, rivals)).length
      chip.setAttribute('aria-pressed', String(on))
      chip.disabled = !left && !on
      roll(chip.lastElementChild, left)
    }
    for (const { key, picks } of this.groups) this.tabs.get(key).toggleAttribute('data-on', Object.keys(picks).some(mark => this.picked.has(mark)))
    this.explain()
  }
}
