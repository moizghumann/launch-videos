import { bolts, make, one } from './dom.js'
import { films, launches, norm } from './film.js'
import { along, CHOICES, GROUPS, LEAST, level, odds, percent, short, sizeOf } from './launch.js'
import { roll } from './roll.js'

const SIZES = Object.entries(GROUPS[1].picks)
const narrow = matchMedia('(width < 760px)')
const many = n => n + (n === 1 ? ' launch' : ' launches')

// How many of them went far, as in "42% of 36". A few launches don't make a share.
// Its parts stay where they are, so only the numbers change.
class Tally {
  parts = [make('span', 'tally__share'), make('span', 'of'), make('span', 'of tally__n')]
  constructor(tag, className) { this.el = make(tag, className + ' tally', ...this.parts) }

  say(option, still) {
    const { n, share, few } = option ?? { n: 0 }
    const [first, word, last] = this.parts
    const count = String(n || '')
    const between = !option ? '' : !few ? ' of ' : n ? 'only ' : 'none'
    // What's before the count makes way when that gets longer, unless it says something else now.
    const beside = word.textContent === between ? [first, word] : []
    word.textContent = between
    roll(first, option && !few ? percent(share) : '', still ? null : first)
    roll(last, count, still ? null : last, beside)
  }
}

// Above the list: what a launch usually gets with as many followers, and which ways of running one went with twice that.
// It's made once. After that only its numbers change, so the bars move to where they belong.
export class Playbook {
  el = one('[data-playbook]')
  type = one('[data-playbook-type]')
  onpick = () => {}

  // The films in the list, the size and the types chosen, and the films there'd be with any size.
  show(films, { size, types, films: any }) {
    const own = films.flatMap(film => film.launch ?? [])
    const all = any.flatMap(film => film.launch ?? [])
    const key = [size, types, all.length, own.length, films.reduce((sum, film) => (sum * 31 + film.index) % 1e9, 7)].join()
    if (key === this.key) return
    this.key = key
    this.el.hidden = all.length < 3
    if (this.el.hidden) return
    this.build()
    roll(one('[data-playbook-count]'), 'Based on ' + many(own.length))
    // Two types at once, or one with too few launches, can only be chosen in the filters.
    this.other.textContent = this.other.value = types.join(' and ')
    this.type.value = this.other.value
    for (const [i, { button, count }] of this.sizes.entries()) {
      const n = all.filter(launch => sizeOf(launch.followers) === i).length
      const on = SIZES[i][0] === size
      roll(count, many(n))
      button.setAttribute('aria-pressed', String(on))
      button.disabled = !n && !on
    }
    this.chart(odds(own, norm()))
  }

  build() {
    if (this.sizes) return
    const usual = norm()
    this.sizes = SIZES.map(([mark, name], i) => {
      const views = launches.filter(launch => sizeOf(launch.followers) === i).map(launch => launch.views).sort((a, b) => a - b)
      const [from, middle, to] = [views[Math.floor(views.length / 4)], usual.views([0, 1e4, 1e5, 1e6][i]), views[Math.floor((views.length * 3) / 4)]]
      const line = make('i', 'size__line')
      for (const [name, value] of Object.entries({ from, middle, to })) line.style.setProperty('--' + name, along(value).toFixed(3))
      const count = make('span', 'size__count')
      const button = make('button', 'size',
        make('span', 'size__name', name, make('span', 'size__of', ' followers')), count,
        make('span', 'size__views', bolts(level(middle)), short(middle), make('span', 'size__of', ' views')), line,
        make('span', 'size__half', `Half got ${short(from)} to ${short(to)}`))
      button.type = 'button'
      button.addEventListener('click', () => this.onpick('size', button.ariaPressed === 'true' ? null : mark))
      return { button, count }
    })
    one('[data-sizes]').append(...this.sizes.map(({ button }) => button))

    const types = new Map()
    for (const film of films) for (const type of film.launch ? film.types : []) types.set(type, (types.get(type) ?? 0) + 1)
    const known = [...types].filter(([, n]) => n >= LEAST).sort((a, b) => b[1] - a[1]).map(([type]) => new Option(type))
    this.other = Object.assign(new Option(), { hidden: true })
    this.type.append(new Option('Any product', ''), ...known, this.other)
    this.type.addEventListener('change', () => this.onpick('type', this.type.value))

    this.choices = CHOICES.map(({ key, name, options }) => {
      const title = make('button', 'choice__name', name)
      const [answer, share, bars] = [make('p', 'choice__answer'), new Tally('p', 'choice__share'), make('ol', 'bars')]
      const el = make('li', options[0].tick ? 'choice' : 'choice choice--rows', make('h4', '', title), answer, share.el, bars)
      title.type = 'button'
      title.addEventListener('click', () => {
        el.toggleAttribute('data-open')
        fold()
      })
      const parts = options.map(({ name, tick }, i) => {
        const value = new Tally('span', 'bars__value')
        value.el.append(make('span', 'unseen', ' launches'))
        const bar = make('button', 'bars__bar', make('i'), make('span', 'bars__name', tick ? make('span', 'unseen', name + ' ') : name), value.el)
        if (tick) bar.children[1].append(Object.assign(make('span', '', tick), { ariaHidden: 'true' }))
        bar.type = 'button'
        for (const type of ['pointerenter', 'focus', 'click']) bar.addEventListener(type, () => this.read(choice, i))
        return { bar, value, item: make('li', '', bar) }
      })
      bars.role = 'list'
      bars.append(...parts.map(({ item }) => item))
      bars.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') this.read(choice) })
      bars.addEventListener('focusout', event => { if (!bars.contains(event.relatedTarget)) this.read(choice) })
      bars.addEventListener('keydown', event => {
        const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
        if (!by) return
        event.preventDefault()
        event.stopPropagation()
        parts.at((choice.at + by) % parts.length).bar.focus()
      })
      const choice = { key, el, title, answer, share, bars, parts, at: 0 }
      return choice
    })
    one('[data-choices]').append(...this.choices.map(({ el }) => el))
    // Where there's room every one is open, and its name is only a name.
    const fold = () => {
      for (const { title, el, bars } of this.choices) {
        const open = el.hasAttribute('data-open')
        title.disabled = !narrow.matches
        title.role = narrow.matches ? null : 'none'
        title.ariaExpanded = narrow.matches ? String(open) : null
        bars.inert = narrow.matches && !open
      }
    }
    narrow.addEventListener('change', fold)
    fold()
  }

  chart(found) {
    one('[data-choices]').hidden = !found.length
    one('[data-playbook-say]').textContent = found.length ? 'How often each choice got at least twice the usual views' : 'Too few launches here to compare the choices behind them.'
    if (!found.length) return
    const sure = found.flatMap(({ options }) => options).filter(({ few }) => !few)
    const top = Math.max(0.4, ...sure.map(({ share }) => share))
    for (const choice of this.choices) {
      const { options, best, clear } = found.find(({ key }) => key === choice.key)
      Object.assign(choice, { options, best: clear ? best : -1 })
      const rows = choice.el.matches('.choice--rows')
      const order = options.map((option, i) => i).sort((a, b) => options[a].few - options[b].few || options[b].share - options[a].share)
      for (const [i, { bar, value, item }] of choice.parts.entries()) {
        const { n, share, few } = options[i]
        bar.style.setProperty('--share', Math.min(1, share / top).toFixed(3))
        bar.toggleAttribute('data-top', i === choice.best)
        bar.toggleAttribute('data-few', few)
        value.say(options[i], !rows) // Under standing bars nobody sees it.
        if (rows) item.style.order = order.indexOf(i)
      }
      this.read(choice)
    }
  }

  // Says one option's share over the bars, or the best one's if none is asked for.
  read(choice, at = choice.best) {
    const { options, parts, answer, share } = choice
    const option = options[at]
    choice.at = Math.max(at, 0)
    for (const [i, { bar }] of parts.entries()) {
      bar.toggleAttribute('data-on', i === at)
      bar.tabIndex = i === choice.at ? 0 : -1
    }
    answer.textContent = option?.name ?? 'No clear difference'
    answer.toggleAttribute('data-even', !option)
    share.say(option)
  }
}
