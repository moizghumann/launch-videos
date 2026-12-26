import { bar, make, one } from './dom.js'
import { breakdown, norm } from './film.js'
import { GROUPS, length, lift, marksOf, MEANING, NAMES, postedAt, RATES, short, times, wait } from './launch.js'

const posted = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
const dayOnly = new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const REACTIONS = { liked: 'Liked', saved: 'Saved', talked: 'Replied or quoted', shared: 'Reposted' }
const SIZES = Object.keys(GROUPS[1].picks)
const MOST = 2.5 // Times the usual, at the end of a line.
const QUIET = 7 // Likes for ten thousand views. Fewer than this on a lot of views is unusual.

const link = (text, href) => {
  const a = make('a', '', text)
  Object.assign(a, { href, target: '_blank', rel: 'noopener' })
  return a
}
const account = handle => link('@' + handle, 'https://x.com/' + handle)
function table() {
  const facts = make('dl', 'told__facts')
  return { facts, fact: (name, ...value) => facts.append(make('div', '', make('dt', '', name), make('dd', '', ...value))) }
}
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

  constructor(onpick) { this.onpick = onpick }

  async show(film) {
    if (this.film === film) return
    this.film = film
    this.how = null
    this.draw()
    this.el.scrollTop = 0
    const how = film.numbers && (await breakdown(film))
    if (!how || this.film !== film) return
    this.how = how
    this.draw()
  }

  draw() {
    const { film, how } = this
    if (!film.launch) return this.aside()
    const { launch } = film
    const usual = norm()
    const head = make('div', 'told__head',
      make('h3', 'told__title', bar(film.power, film.spread), ' ' + film.count.join(' ')),
      make('p', 'told__say', `${film.reach.slice(0, -1)} ${film.reach === '1×' ? 'view' : 'views'} for each of its ${short(launch.followers)} followers. ${verdict(launch, usual)}`.replace(/^u/, 'U')))
    if (CUT[how?.cut]) head.append(make('p', 'told__say', CUT[how.cut]))
    if (launch.views >= 5e5 && RATES.liked(launch) < QUIET) head.append(make('p', 'told__say', 'It was seen far more than it was liked. Ads can do that, and so can a very wide audience. Public numbers can’t tell which.'))

    const rates = make('ul', 'told__rates')
    rates.role = 'list'
    for (const [kind, name] of Object.entries(REACTIONS)) {
      const rate = RATES[kind](launch)
      const by = rate / (usual[kind] || 1)
      const line = make('i', by >= 1.25 ? 'told__line told__line--more' : 'told__line')
      line.style.setProperty('--by', Math.min(1, by / MOST).toFixed(3))
      rates.append(make('li', '', make('span', '', name), line, make('span', 'told__rate', rate < 9.95 ? rate.toFixed(1) : String(Math.round(rate))), make('span', 'told__by', times(by), make('span', 'unseen', ' the usual'))))
    }
    const reactions = make('section', 'told__part', make('h4', '', 'For every 10,000 views'), rates, make('p', 'told__small', 'The mark is what’s usual here.'))

    const { facts, fact } = table()
    const [handle, post] = film.posted
    if (how?.open) fact('Opened with', '“' + how.open.replace(/^["“]|["”]$/g, '') + '”')
    fact('Posted', posted.format(postedAt(post)) + ' Pacific')
    fact('By', account(handle), launch.person ? ', a person’s own account' : ', the company’s account')
    if (launch.posts > 1) fact('Followed by', plural(launch.posts - 1, 'more post') + (how?.next !== undefined ? `, ${launch.posts > 2 ? 'the first ' : ''}${wait(how.next)} later` : ''))
    if (launch.large) {
      const { by = [], names = launch.large, pages = 0, seen } = how ?? {}
      const others = names - by.length
      const more = [others > 0 && `${by.length ? others + ' more' : plural(others, 'account')} over 100K followers`, pages > 0 && plural(pages, 'quote, meme or sports page')].filter(Boolean)
      const known = by.flatMap(([handle, followers], i) => [i ? ', ' : '', account(handle), ' ' + short(followers)])
      fact('Reposted by', ...known, (known.length && more.length ? ', and ' : '') + more.join(', and '), seen ? ` (from the latest ${seen} reposts)` : '')
    }
    if (how?.named) fact('Tagged', `${plural(how.named, 'account')} in the post. ${how.thanked ? how.thanked + ' of them reposted it.' : 'None of them reposted it.'}`)
    if (how?.hn) fact('Hacker News', link(short(how.hn[1]) + ' points', 'https://news.ycombinator.com/item?id=' + how.hn[0]))
    if (launch.seconds) fact('Length', length(launch.seconds))
    const run = make('section', 'told__part', make('h4', '', 'How it was run'), facts)

    const marks = marksOf(launch, usual)
    const picks = make('ul', 'told__picks', ...marks.map(mark => {
      const tag = make('button', 'tag', NAMES[mark] + (SIZES.includes(mark) ? ' followers' : ''))
      tag.type = 'button'
      if (MEANING[mark]) tag.title = MEANING[mark]
      tag.addEventListener('click', () => this.onpick(mark))
      return make('li', '', tag)
    }))
    picks.role = 'list'
    picks.setAttribute('aria-label', 'Find launches like it')
    this.el.replaceChildren(head, reactions, run, make('div', 'told__foot', picks, this.source('X', ' Followers are from then too, not launch day.')))
  }

  source = (place, more = '') => make('p', 'told__small', `Public numbers from ${place}${this.how ? ', checked ' + dayOnly.format(new Date(this.how.checked)) : ''}.${more}`)

  // Numbers that aren't the launch's own: what they are, and whose. Nothing is compared.
  aside() {
    const { film } = this
    const { aside } = film
    const say = text => make('p', 'told__say', text)
    if (!aside) return this.el.replaceChildren(make('h3', 'told__title', 'No public numbers'), say('Nobody seems to have posted this launch where views are counted in public.'))
    const { facts, fact } = table()
    for (const [name, kind] of [['Likes', 'likes'], ['Saves', 'saves'], ['Reposts', 'reposts'], ['Quotes', 'quotes'], ['Replies', 'replies']]) if (aside[kind]) fact(name, aside[kind].toLocaleString('en'))
    if (film.posted) {
      const [handle, post] = film.posted
      fact('Posted', posted.format(postedAt(post)) + ' Pacific')
      fact('By', account(handle), ', ' + short(aside.followers) + ' followers')
    }
    this.el.replaceChildren(
      make('div', 'told__head', make('h3', 'told__title', ...(film.power ? [bar(film.power, false), ' '] : []), film.count.join(' ')), say(ASIDE[aside.kind]), ...(CUT[this.how?.cut] ? [say(CUT[this.how.cut])] : [])),
      make('section', 'told__part', make('h4', '', 'How it was received'), facts),
      make('div', 'told__foot', this.source(film.posted ? 'X' : 'YouTube')),
    )
  }
}
