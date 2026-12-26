import { make, one } from './dom.js'
import { norm } from './film.js'
import { busiest, clock, common, length, median, reach, short, times } from './launch.js'

const percent = share => Math.round(share * 100) + '%'
const stat = (value, name) => make('div', '', make('dd', '', value), make('dt', '', name))

// Above the list: how the launches in it did, and what sets the best of them apart.
export class Common {
  el = one('[data-common]')

  show(films) {
    const launches = films.flatMap(film => film.launch ?? [])
    const key = launches.length + ':' + films.reduce((sum, film) => (sum * 31 + film.index) % 1e9, 7)
    if (key === this.key) return
    this.key = key
    this.el.hidden = launches.length < 3
    if (this.el.hidden) return
    const from = busiest(launches)
    one('[data-common-count]').textContent = launches.length + ' launches with public numbers'
    one('[data-common-stats]').replaceChildren(
      stat(short(median(launches.map(launch => launch.views))), 'median views'),
      stat(times(median(launches.map(reach))), 'views per follower'),
      stat(length(Math.round(median(launches.map(launch => launch.seconds).filter(Boolean)))), 'median length'),
      stat(clock(from).replace(/ .m$/, from % 12 === 11 || from % 12 === 10 ? '$&' : '') + ' to ' + clock(from + 2), 'busiest time, Pacific'),
    )
    const found = common(launches, norm()).slice(0, 4)
    one('[data-common-rows]').replaceChildren(...found.map(({ name, best, others }) => {
      const row = make('li', 'common__row', make('span', 'common__name', name))
      for (const [share, whose] of [[best, 'best'], [others, 'rest']]) {
        const line = make('i', 'common__line common__line--' + whose)
        line.style.setProperty('--share', share.toFixed(3))
        row.append(line, make('span', 'common__share', make('span', 'unseen', whose === 'best' ? 'Best third: ' : 'The rest: '), percent(share)))
      }
      return row
    }))
    one('[data-common-key]').hidden = !found.length
    one('[data-common-none]').hidden = found.length > 0
    one('[data-common-none]').textContent = launches.length < 24 ? 'Too few launches here to say what the best had in common.' : 'Nothing clearly sets the best third apart here.'
  }
}
