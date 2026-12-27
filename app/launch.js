// How a launch did and how it was run, worked out from its public numbers.
// Nothing here touches the page, so the scripts and the tests use it too.

const POWER = [1e5, 1e6, 1e7] // Views for the second bolt, the third and the fourth.
const FAR = 10 // Views for each follower that its own audience can't account for.
const TWICE = 2 // Times the usual, to count as more than that.

export const level = views => 1 + POWER.filter(least => views >= least).length
export const reach = launch => launch.views / Math.max(launch.followers, 1)
export const spread = launch => reach(launch) >= FAR

// What each thousand views would say little about, ten thousand do.
const per = (launch, ...kinds) => (kinds.reduce((sum, kind) => sum + launch[kind], 0) / Math.max(launch.views, 1)) * 1e4
export const RATES = {
  liked: launch => per(launch, 'likes'),
  saved: launch => per(launch, 'saves'),
  talked: launch => per(launch, 'replies', 'quotes'),
  shared: launch => per(launch, 'reposts'),
}

// The middle one.
export function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2 || 0
}

// Accounts come in four sizes, by followers.
const SIZES = [1e4, 1e5, 1e6]
export const sizeOf = followers => SIZES.filter(least => followers >= least).length

// What's usual among these launches: the middle one. `views(followers)` is the middle one from accounts that size.
export function usual(launches) {
  const views = SIZES.concat(Infinity).map((_, size) => launches.filter(launch => sizeOf(launch.followers) === size).map(launch => launch.views))
  const middle = views.map(own => median(own.length ? own : launches.map(launch => launch.views)))
  return {
    views: followers => middle[sizeOf(followers)],
    ...Object.fromEntries(Object.entries(RATES).map(([name, rate]) => [name, median(launches.map(rate))])),
  }
}
export const lift = (launch, norm) => launch.views / norm.views(launch.followers)

// The views of every launch from an account its size, fewest first, and where this one is among them.
export function standing(launch, launches) {
  const views = launches.filter(other => sizeOf(other.followers) === sizeOf(launch.followers)).map(other => other.views).sort((a, b) => a - b)
  return { views, at: views.indexOf(launch.views) }
}

// X puts the moment a post was made in its number.
export const postedAt = id => Number(BigInt(id) >> 22n) + 1288834974657
const pacific = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
export function moment(at) {
  const parts = Object.fromEntries(pacific.formatToParts(at).map(({ type, value }) => [type, value]))
  return { day: parts.weekday, hour: Number(parts.hour) }
}

// ---- What films can be narrowed down by. In a `one` group, choosing something replaces what was chosen.

export const GROUPS = [
  { key: 'result', name: 'Result', picks: { viral: 'Went viral', beat: 'Beat its size', saved: 'Saved a lot', talked: 'Got people talking' } },
  { key: 'size', name: 'Account', hint: 'Followers of the account that posted it.', one: true, picks: { 'under-10k': 'Under 10K', '10k-100k': '10K to 100K', '100k-1m': '100K to 1M', 'over-1m': 'Over 1M' } },
  {
    key: 'play',
    name: 'Play',
    hint: 'What the post did to get seen.',
    picks: {
      person: 'Posted by a person', enemy: 'Named an enemy', first: 'Claimed a first', number: 'Opened on a number', story: 'Told a story', brief: 'Said very little',
      reply: 'Asked for comments', gift: 'Gave something away', large: 'Big reposts', thread: 'Wrote a thread', 'Founder-led': 'Founder-led',
    },
  },
  { key: 'news', name: 'News', hint: 'What there was to announce.', one: true, also: ['funding'], picks: { company: 'New company', product: 'New product', update: 'Update', funding: 'Funding' } },
]
// What the less obvious ones mean, in full.
export const MEANING = {
  viral: 'Over 1M views, and at least ten for each follower.',
  beat: 'At least twice the views usual here for an account its size.',
  saved: 'Saved at least twice as often as usual here.',
  talked: 'At least twice the usual replies and quotes for its views.',
  person: 'From a founder or teammate’s own account.',
  enemy: 'Called out a rival, or the old way of doing it.',
  first: 'Said it’s the first, the most or the best at something.',
  number: 'The first line leads with a number.',
  brief: 'A dozen words or fewer.',
  reply: 'Told people to comment or repost.',
  large: 'Three or more accounts with over 100K followers reposted it.',
  thread: 'Three or more posts in a row.',
  update: 'More for a product that was already out.',
}
export const NAMES = Object.assign({}, ...GROUPS.map(({ picks }) => picks))
export const ORDERS = { newest: 'Newest', views: 'Most viewed', beat: 'Beat its size', saved: 'Most saved' }

// Everything in GROUPS that's true of a launch, in the same order.
export function marksOf(launch, norm) {
  const marks = [...launch.plays, ...launch.news]
  marks.push(Object.keys(GROUPS[1].picks)[sizeOf(launch.followers)])
  if (launch.views >= 1e6 && spread(launch)) marks.push('viral')
  if (lift(launch, norm) >= TWICE) marks.push('beat')
  if (RATES.saved(launch) >= norm.saved * TWICE) marks.push('saved')
  if (RATES.talked(launch) >= norm.talked * TWICE) marks.push('talked')
  if (launch.person) marks.push('person')
  if (launch.large >= 3) marks.push('large')
  if (launch.posts >= 3) marks.push('thread')
  return Object.keys(NAMES).filter(mark => marks.includes(mark))
}

// ---- The choices behind a launch, in the order they come up, and how often each went with beating its size

const does = play => launch => launch.plays.includes(play)
const told = kind => launch => launch.news.includes(kind)
// Options that each start where the one before ends.
const steps = (of, starts, ...names) => names.map(([name, tick], i) => ({ name, tick, has: launch => of(launch) >= starts[i] && !(of(launch) >= starts[i + 1]) }))
const SAID = Object.keys(GROUPS[2].picks).filter(play => !['person', 'large', 'thread', 'Founder-led'].includes(play))

// `tick` is the option's name under its bar. With `many`, a launch can have more than one of them.
export const CHOICES = [
  {
    key: 'news', name: 'The news', many: true,
    options: [['New company', 'Company', 'company'], ['New product', 'Product', 'product'], ['An update', 'Update', 'update'], ['Funding', 'Funding', 'funding']].map(([name, tick, kind]) => ({ name, tick, has: told(kind) })),
  },
  {
    key: 'said', name: 'What the post did', many: true,
    options: [...SAID.map(play => ({ name: NAMES[play], has: does(play) })), { name: 'Just announced it', has: launch => !SAID.some(play => does(play)(launch)) }],
  },
  { key: 'by', name: 'Posted by', options: [{ name: 'The company', tick: 'Company', has: launch => !launch.person }, { name: 'A person', tick: 'Person', has: launch => launch.person }] },
  { key: 'length', name: 'Film length', options: steps(launch => launch.seconds, [1, 30, 60, 120], ['Under 30 seconds', '<30s'], ['30 to 60 seconds', '30–60s'], ['1 to 2 minutes', '1–2m'], ['2 minutes or more', '2m+']) },
  { key: 'time', name: 'Time, Pacific', options: steps(launch => launch.hour, [0, 6, 8, 10, 12], ['Before 6 am', '<6am'], ['6 to 8 am', '6–8'], ['8 to 10 am', '8–10'], ['10 am to noon', '10–12'], ['After noon', '12pm+']) },
  { key: 'thread', name: 'Thread', options: steps(launch => launch.posts, [0, 2, 3, 6], ['One post', '1'], ['2 posts', '2'], ['3 to 5 posts', '3–5'], ['6 posts or more', '6+']) },
  { key: 'large', name: 'Reposts by accounts over 100K', options: steps(launch => launch.large, [0, 1, 3, 10], ['None', '0'], ['1 or 2', '1–2'], ['3 to 9', '3–9'], ['10 or more', '10+']) },
]
export const LEAST = 24 // Launches. With fewer, any difference could be chance.
const FEW = 8 // For one option.
const SURE = 1.96 // How far past what chance would do.

// For every option, how many launches took it, and what share of them beat its size.
// The best is `clear` if chance would rarely put it that far ahead of the others.
export function odds(launches, norm) {
  if (launches.length < LEAST) return []
  const won = launches.filter(launch => lift(launch, norm) >= TWICE)
  const all = won.length / launches.length
  return CHOICES.map(choice => {
    const options = choice.options.map(option => {
      const [n, wins] = [launches, won].map(some => some.filter(option.has).length)
      return { ...option, n, wins, share: n ? wins / n : 0, few: n < FEW }
    })
    const best = options.reduce((found, option, i) => (!option.few && !(option.share <= options[found]?.share) ? i : found), -1)
    const { n, wins, share } = options[best] ?? { n: 0 }
    const others = launches.length - n
    const ahead = share - (won.length - wins) / others
    const chance = Math.sqrt(all * (1 - all) * (1 / n + 1 / others))
    return { ...choice, options, best, clear: ahead >= 0.1 && ahead >= SURE * chance }
  })
}

// Where a number of views goes on a line from 500 to a hundred million, from 0 to 1. Every step is ten times more.
const [LOW, HIGH] = [Math.log10(500), 8]
export const along = views => Math.min(1, Math.max(0, (Math.log10(Math.max(views, 1)) - LOW) / (HIGH - LOW)))

// ---- In words

// 1.2M, 340K, 8.1K, 940.
export function short(number) {
  const [unit, letter] = number >= 999.5e3 ? [1e6, 'M'] : number >= 999.5 ? [1e3, 'K'] : [1, '']
  const value = number / unit
  return (value < 9.95 && unit > 1 ? tenth(value) : String(Math.round(value))) + letter
}
const tenth = value => String(Math.round(value * 10 + 1e-6) / 10)
export const percent = share => Math.round(share * 100) + '%'
export const times = number => (number < 0.1 ? 'under 0.1' : number < 9.95 ? tenth(number) : short(number)) + '×'
export const length = seconds => (seconds < 60 ? seconds + 's' : Math.floor(seconds / 60) + 'm' + (seconds % 60 ? ' ' + (seconds % 60) + 's' : ''))

// ---- How a launch travels to the browser: a short row of numbers, and a letter for everything that was read in its post.

const LETTERS = { person: 'p', enemy: 'e', first: 'f', number: 'n', story: 's', brief: 'b', reply: 'r', gift: 'g', company: 'c', product: 'd', update: 'u', funding: 'm' }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const COUNTS = ['views', 'followers', 'likes', 'saves', 'reposts', 'quotes', 'replies']
const PLAYS = Object.keys(GROUPS[2].picks)
const NEWS = Object.keys(GROUPS[3].picks)

// Two digits are all anyone sees. Four, so that rounding twice can't change them.
const rough = number => Number(number.toPrecision(4))
export function pack(launch) {
  const marks = [launch.person && 'person', ...launch.plays, ...launch.news]
  return [...COUNTS.map(kind => rough(launch[kind])), launch.posts, launch.large, launch.seconds, DAYS.indexOf(launch.day) * 24 + launch.hour, marks.map(mark => LETTERS[mark] ?? '').join('')]
}

// Numbers that aren't a launch's own, and what the list calls them. They're never compared with a launch.
export const ASIDES = { maker: 'maker’s post', backer: 'investor’s post', youtube: 'on YouTube', early: 'views not counted yet' }
const KINDS = Object.keys(ASIDES)
export const packAside = aside => [KINDS.indexOf(aside.kind), ...COUNTS.map(kind => rough(aside[kind] ?? 0))]
export const unpackAside = ([kind, ...row]) => ({ kind: KINDS[kind], ...Object.fromEntries(COUNTS.map((name, i) => [name, row[i]])) })

export function unpack(row, founder) {
  const [posts, large, seconds, time, letters] = row.slice(COUNTS.length)
  const marks = Object.keys(LETTERS).filter(mark => letters.includes(LETTERS[mark]))
  return {
    ...Object.fromEntries(COUNTS.map((kind, i) => [kind, row[i]])),
    posts, large, seconds, day: DAYS[Math.floor(time / 24)], hour: time % 24,
    person: marks.includes('person'),
    plays: [...marks.filter(mark => mark !== 'person' && PLAYS.includes(mark)), ...(founder ? ['Founder-led'] : [])],
    news: marks.filter(mark => NEWS.includes(mark)),
  }
}
