import { all, bolts, icon, make, one } from './dom.js'
import { breakdown, launches, norm } from './film.js'
import { along, GROUPS, length, lift, marksOf, MEANING, NAMES, odds, percent, postedAt, RATES, short, spread, standing, times } from './launch.js'
import { roll } from './roll.js'

const dayIn = timeZone => new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', year: 'numeric', timeZone })
const [posted, checked] = [dayIn('America/Los_Angeles'), dayIn('UTC')]
const clock = new Intl.DateTimeFormat('en', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
const REACTIONS = { liked: ['like', 'Likes'], saved: ['save', 'Saves'], talked: ['reply', 'Replies, quotes'], shared: ['repost', 'Reposts'] }
const TOTALS = { likes: 'like', saves: 'save', replies: 'reply', reposts: 'repost' }
const RUN = { news: 'News', said: 'Post', by: 'Posted by', length: 'Length', time: 'Time', thread: 'Thread', large: 'Big reposts' }
const SIZES = Object.keys(GROUPS[1].picks)
const MOST = 2.5 // Times the usual, at the end of a line.
const QUIET = 7 // Likes for ten thousand views. Fewer than this on a lot of views is unusual.

const ASIDE = {
  maker: 'On the post of whoever made this film. Nobody could find the film in a launch post, so how the launch went isn’t known.',
  backer: 'On an investor’s post about the launch. The startup’s own couldn’t be found, so this isn’t compared with other launches.',
  youtube: 'On YouTube. This film couldn’t be found on X, so it isn’t compared with the launches there.',
  early: 'X didn’t show how often a post was seen until the end of 2022, so there’s nothing to compare.',
}
const CUT = {
  cut: 'The post has a different cut of this film.',
  other: 'The post used another film for the same launch, so these are the launch’s numbers, not this film’s.',
}
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
const order = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th')
const soon = seconds => (seconds < 60 ? seconds + 's' : seconds < 3600 ? Math.round(seconds / 60) + 'm' : seconds < 86400 ? Math.round(seconds / 3600) + 'h' : Math.round(seconds / 86400) + 'd')
const say = text => make('p', 'told__say', text)
const link = (text, href) => Object.assign(make('a', '', text), { href, target: '_blank', rel: 'noopener' })
const account = handle => link('@' + handle, 'https://x.com/' + handle)
// A number that turns to the next film's. The name says which one that is.
const stat = (name, text, className = '') => {
  const element = make('span', className, String(text))
  element.dataset.stat = name
  return element
}
const list = (className, ...items) => Object.assign(make('ul', className, ...items), { role: 'list' })
const part = (className, name, aside, ...inside) => make('section', 'told__part ' + className, make('div', 'told__name', make('h4', '', name), make('p', '', ...[aside].flat())), ...inside)

// How it compares with what's usual here for as many followers.
export function verdict(launch, usual) {
  const by = lift(launch, usual)
  if (by >= 1.25) return `That’s ${times(by)} what’s usual here for an account that size.`
  if (by >= 0.8) return 'That’s about what’s usual here for an account that size.'
  return `An account that size usually gets about ${short(usual.views(launch.followers))} here.`
}

// How one film's launch went, over the bar at the bottom.
export class Breakdown {
  el = one('[data-breakdown]')

  constructor(onpick) {
    this.onpick = onpick
    this.el.addEventListener('scroll', () => { this.scrolled = this.el.scrollTop > 0 }, { passive: true })
  }

  show(film) {
    if (this.film === film) return
    this.film = film
    const how = film.numbers && breakdown(film)
    const coming = how instanceof Promise
    this.how = coming ? null : how
    this.draw()
    // Setting it lays the page out at once, so only if there's a need.
    if (this.scrolled) this.el.scrollTop = 0
    if (coming) how.then(how => {
      if (!how || this.film !== film) return
      this.how = how
      this.draw()
    })
  }

  // Puts the parts in, and turns the numbers from those of the film that was there.
  fill(...parts) {
    const stats = () => all('[data-stat]', this.el)
    const before = new Map(stats().map(element => [element.dataset.stat, element]))
    this.el.replaceChildren(...parts)
    for (const element of stats()) {
      const last = before.get(element.dataset.stat)
      if (last) roll(element, element.textContent, last)
    }
  }

  draw() {
    const { film, how } = this
    const { launch, aside } = film
    if (!launch) {
      const text = aside ? ASIDE[aside.kind] : 'Nobody seems to have posted this launch where views are counted in public.'
      this.fill(this.head(aside, text), make('div', 'told__foot', ...(aside ? [this.source(film.posted ? 'X' : 'YouTube')] : [])))
      return
    }
    const usual = norm()
    const reach = `${film.reach.slice(0, -1)} ${film.reach === '1×' ? 'view' : 'views'} for each of its ${short(launch.followers)} followers. `
    this.fill(
      this.head(launch, (reach + verdict(launch, usual)).replace(/^u/, 'U'),
        launch.views >= 5e5 && RATES.liked(launch) < QUIET && 'It was seen far more than it was liked. Ads can do that, and so can a very wide audience. Public numbers can’t tell which.'),
      make('div', 'told__side', this.rates(launch, usual), this.place(launch)),
      this.run(launch, usual),
      ...(launch.large || how?.named || how?.hn ? [this.people(launch, how ?? {})] : []),
      make('div', 'told__foot', this.alike(marksOf(launch, usual)), this.source('X', ' Followers are from then too, not launch day.')),
    )
  }

  // The number everything else is about, what it means, and the first thing people read.
  head(numbers, ...text) {
    const { film, how } = this
    const title = make('h3', 'told__title', ...(film.power ? [bolts(film.power, film.spread)] : []), numbers ? stat('views', film.count.join(' ')) : 'No public numbers')
    const totals = Object.entries(TOTALS).filter(([kind]) => numbers?.[kind]).map(([kind, name]) => make('li', '', icon(name), stat(kind, short(numbers[kind])), make('span', 'unseen', ' ' + kind)))
    const [handle, post] = (numbers && film.posted) || []
    const by = handle && make('p', 'told__by', account(handle), ', ' + posted.format(postedAt(post)))
    return make('div', 'told__head',
      make('div', 'told__top', title, ...(totals.length ? [list('told__totals', ...totals)] : [])),
      ...[...text, CUT[how?.cut]].filter(Boolean).map(say),
      ...(how?.open ? [make('blockquote', 'told__open', '“' + how.open.replace(/^["“]|["”]$/g, '').replaceAll('\'', '’') + '”')] : []), ...(by ? [by] : []))
  }

  // Each way people answered, next to the usual. What's past the usual is orange.
  rates(launch, usual) {
    const rows = Object.entries(REACTIONS).map(([kind, [name, label]]) => {
      const rate = RATES[kind](launch)
      const by = rate / (usual[kind] || 1)
      const line = make('i', by > MOST ? 'rates__line rates__line--on' : 'rates__line')
      line.style.setProperty('--by', Math.min(1, by / MOST).toFixed(3))
      return make('li', '', icon(name), make('span', '', label), line, stat(kind + '-rate', rate < 9.95 ? rate.toFixed(1) : Math.round(rate), 'rates__rate'),
        make('span', by >= 1.95 ? 'rates__by rates__by--more' : 'rates__by', stat(kind + '-by', times(by)), make('span', 'unseen', ' the usual')))
    })
    rows.push(Object.assign(make('li', 'rates__usual', make('span', '', 'usual')), { ariaHidden: 'true' }))
    return part('', 'For every 10,000 views', 'Next to the usual', list('rates', ...rows))
  }

  // Every launch from an account its size, each at its views, and this one among them.
  // The scale is the same for every film. Each step to the right is ten times more.
  place(launch) {
    const { views, at } = standing(launch, launches)
    const put = (element, n) => {
      element.style.left = (along(n) * 100).toFixed(1) + '%'
      return element
    }
    const marks = views.map((n, i) => put(make('i', i !== at ? '' : spread(launch) ? 'is-it is-far' : 'is-it'), n))
    const line = make('div', 'field', ...marks, ...[1e3, 1e4, 1e5, 1e6, 1e7].map(n => put(make('span', '', short(n)), n)))
    line.ariaHidden = 'true'
    const rank = views.length - at
    const of = stat('ranked', views.length)
    return part('', 'Among accounts its size', rank === 1 ? ['Most seen of ', of] : [stat('rank', order(rank)), ' most seen of ', of], line)
  }

  // What was chosen, and how often launches here that chose the same beat their size.
  run(launch, usual) {
    const { how } = this
    const own = {
      length: () => [stat('length', length(launch.seconds))],
      time: () => {
        const [day, ...time] = clock.format(postedAt(this.film.posted[1])).replace('AM', 'am').replace('PM', 'pm').split(' ')
        return [day + ' ', stat('time', time.join(' ') + ' PT')]
      },
      thread: () => [stat('thread', launch.posts > 1 ? plural(launch.posts, 'post') + (how?.next === undefined ? '' : ', next in ' + soon(how.next)) : 'One post')],
      large: () => [stat('large', launch.large || 'None')],
    }
    this.odds ??= odds(launches, usual) // The same for every film.
    const rows = this.odds.flatMap(({ key, options, best, clear }) =>
      options.flatMap((option, i) => (option.has(launch) ? [i] : [])).map((at, nth) => {
        const { name, share, few, n } = options[at]
        const spark = make('span', 'spark', ...options.map((option, i) => {
          const bar = make('i', i === at ? (clear && best === at ? 'is-it is-far' : 'is-it') : '')
          bar.style.height = Math.min(100, Math.max(8, (option.few ? 0 : option.share) * 165)).toFixed(0) + '%'
          return bar
        }))
        spark.ariaHidden = 'true'
        return make('li', '', make('span', 'run__name', nth ? '' : RUN[key]), make('span', 'run__own', ...(own[key]?.() ?? [name])), spark,
          few ? make('span', 'run__share run__share--few', stat(key + nth + '-few', 'only ' + n)) : make('span', 'run__share', stat(key + nth + '-share', percent(share)), make('span', 'unseen', ' beat their size')))
      }))
    return part('told__run', 'How it was run', 'Beat their size', list('run', ...rows), make('p', 'told__small', 'Out of the launches here that did the same, how many got at least twice the usual views.'))
  }

  // Who passed it on, from the largest, and who was asked to.
  people(launch, { by = [], names = launch.large, pages = 0, seen, named, thanked, hn }) {
    const others = names - by.length
    const more = [others > 0 && `${by.length ? others + ' more' : plural(others, 'account')} over 100K followers`, pages > 0 && plural(pages, 'quote, meme or sports page')].filter(Boolean).join(', and ')
    const rest = [
      named && `Tagged ${plural(named, 'account')} in the post${thanked ? `, and ${thanked} of them reposted it.` : '. None of them reposted it.'}`,
      hn && [link(plural(hn[1], 'point'), 'https://news.ycombinator.com/item?id=' + hn[0]), ' on Hacker News.'],
    ].filter(Boolean)
    const known = by.toSorted((a, b) => b[1] - a[1]).map(([handle, followers]) => make('li', '', account(handle), ' ' + short(followers)))
    return part('told__wide', launch.large ? 'Who reposted it' : named ? 'Who it tagged' : 'Elsewhere', launch.large && seen ? stat('seen', `From its latest ${seen} reposts`) : '',
      ...(launch.large ? [list('people', ...known, ...(more ? [make('li', '', (by.length ? 'and ' : '') + more)] : []))] : []),
      ...(rest.length ? [make('p', 'told__more', ...rest.flatMap((text, i) => [i ? ' ' : '', text].flat()))] : []))
  }

  alike(marks) {
    const picks = list('told__picks', ...marks.map(mark => {
      const pick = make('button', 'pick', NAMES[mark] + (SIZES.includes(mark) ? ' followers' : ''))
      pick.type = 'button'
      if (MEANING[mark]) pick.title = MEANING[mark]
      pick.addEventListener('click', () => this.onpick(mark))
      return make('li', '', pick)
    }))
    picks.setAttribute('aria-label', 'Find launches like it')
    return make('div', '', make('p', 'told__small', 'Find launches like it'), picks)
  }

  source = (place, more = '') => make('p', 'told__small', `Public numbers from ${place}${this.how ? ', checked ' + checked.format(new Date(this.how.checked)) : ''}.${more}`)
}
