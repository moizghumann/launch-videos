// How a launch did and how it was run, worked out from its public numbers.
// Nothing here touches the page, so the scripts and the tests use it too.

export const POWER = [1e5, 1e6, 5e6, 1e7] // Views for the second cell of the bar, the third, and so on.
const FAR = 10 // Views for each follower that its own audience can't account for.
const LONG = 60 // Seconds.

export const cells = views => 1 + POWER.filter(least => views >= least).length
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

// What's usual among these launches. `views(followers)` is what an account that size gets: the straight line
// through all of them, with both on a scale where each step is ten times the last.
export function usual(launches) {
  const points = launches.map(launch => [Math.log10(Math.max(launch.followers, 100)), Math.log10(Math.max(launch.views, 1))])
  const mean = side => points.reduce((sum, point) => sum + point[side], 0) / Math.max(points.length, 1)
  const [x, y] = [mean(0), mean(1)]
  const slope = points.reduce((sum, point) => sum + (point[0] - x) * (point[1] - y), 0) / (points.reduce((sum, point) => sum + (point[0] - x) ** 2, 0) || 1)
  return {
    views: followers => 10 ** (y + slope * (Math.log10(Math.max(followers, 100)) - x)),
    ...Object.fromEntries(Object.entries(RATES).map(([name, rate]) => [name, median(launches.map(rate))])),
  }
}
export const lift = (launch, norm) => launch.views / norm.views(launch.followers)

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
  beat: 'Three times the views that’s usual here for that many followers.',
  saved: 'Saved twice as often as usual here.',
  talked: 'Twice the usual replies and quotes for its views.',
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
  const { followers } = launch
  marks.push(followers < 1e4 ? 'under-10k' : followers < 1e5 ? '10k-100k' : followers < 1e6 ? '100k-1m' : 'over-1m')
  if (launch.views >= 1e6 && spread(launch)) marks.push('viral')
  if (lift(launch, norm) >= 3) marks.push('beat')
  if (RATES.saved(launch) >= norm.saved * 2) marks.push('saved')
  if (RATES.talked(launch) >= norm.talked * 2) marks.push('talked')
  if (launch.person) marks.push('person')
  if (launch.large >= 3) marks.push('large')
  if (launch.posts >= 3) marks.push('thread')
  return Object.keys(NAMES).filter(mark => marks.includes(mark))
}

// ---- What the best had in common

const TRAITS = {
  person: ['Posted by a person', launch => launch.person],
  large: ['Shared by large accounts', launch => launch.large >= 3],
  long: ['Ran a minute or more', launch => launch.seconds >= LONG],
  thread: ['Followed up in a thread', launch => launch.posts >= 3],
  morning: ['Posted from 8 to noon Pacific', launch => launch.hour >= 8 && launch.hour < 12],
  midweek: ['Posted Tuesday to Thursday', launch => ['Tue', 'Wed', 'Thu'].includes(launch.day)],
  company: ['Launched a new company', launch => launch.news.includes('company')],
  funding: ['Announced funding', launch => launch.news.includes('funding')],
  ...Object.fromEntries(['enemy', 'first', 'number', 'story', 'brief', 'reply', 'gift'].map(play => [play, [NAMES[play], launch => launch.plays.includes(play)]])),
}
const LEAST = 24 // Launches. With fewer, any difference could be chance.
const SOME = 5 // Of the best, that have to share something.

// For each trait, how much of the top third has it, and how much of the rest. The top is the furthest past what's
// usual for its size, or a big account would always win. Only differences that chance would rarely make are kept.
export function common(launches, norm) {
  if (launches.length < LEAST) return []
  const ranked = [...launches].sort((a, b) => lift(b, norm) - lift(a, norm))
  const cut = Math.round(ranked.length / 3)
  const [top, rest] = [ranked.slice(0, cut), ranked.slice(cut)]
  return Object.entries(TRAITS).map(([key, [name, has]]) => {
    const [a, b] = [top.filter(has).length, rest.filter(has).length]
    const all = (a + b) / ranked.length
    const [best, others] = [a / top.length, b / rest.length]
    const noise = Math.sqrt(all * (1 - all) * (1 / top.length + 1 / rest.length)) || 1
    return { key, name, best, others, clear: a >= SOME && best - others >= 0.1 && (best - others) / noise >= 1.96 }
  }).filter(({ clear }) => clear).sort((a, b) => (b.best - b.others) - (a.best - a.others))
}

// The two hours that hold the most launches, as the first one's start.
export function busiest(launches) {
  const hours = Array(24).fill(0)
  for (const { hour } of launches) hours[hour]++
  const pair = hour => hours[hour] + hours[(hour + 1) % 24]
  return hours.map((_, hour) => hour).sort((a, b) => pair(b) - pair(a))[0]
}

// ---- In words

// 1.2M, 340K, 8.1K, 940.
export function short(number) {
  const [unit, letter] = number >= 999.5e3 ? [1e6, 'M'] : number >= 999.5 ? [1e3, 'K'] : [1, '']
  const value = number / unit
  return (value < 9.95 && unit > 1 ? tenth(value) : String(Math.round(value))) + letter
}
const tenth = value => String(Math.round(value * 10 + 1e-6) / 10)
export const times = number => (number < 0.1 ? 'under 0.1' : number < 9.95 ? tenth(number) : short(number)) + '×'
export const clock = hour => (hour % 12 || 12) + (hour % 24 < 12 ? ' am' : ' pm')
export const length = seconds => (seconds < 60 ? seconds + 's' : Math.floor(seconds / 60) + 'm' + (seconds % 60 ? ' ' + (seconds % 60) + 's' : ''))
export const wait = seconds => (seconds < 2 ? '1 second' : seconds < 90 ? seconds + ' seconds' : seconds < 5400 ? Math.round(seconds / 60) + ' minutes' : seconds < 172800 ? Math.round(seconds / 3600) + ' hours' : Math.round(seconds / 86400) + ' days')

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
