import { level, lift, marksOf, moment, NAMES, pack, packAside, postedAt, reach, short, spread, times, usual } from '../app/launch.js'
import { playback } from './playback-source.mjs'

const EMOJI = /\p{Emoji_Presentation}|\p{Emoji_Modifier}|[\u2190-\u21ff\u2700-\u27bf\u2b00-\u2bff\ufe0f\u200d]/gu
const OPENER = /^(introducing|meet|announcing|presenting|say hello to|this is|today,? (we.re|we are|i.m) (launching|introducing|announcing|releasing))\b/i
const ASIDE = /^(get started|try (it|now)|available (now|today|in)|download|link|learn more|sign up|read (more|the)|more (below|soon|info)|watch|check (it )?out|what do you think|join|apply|comment|retweet|rt |like |follow|credits?\b|thread|details|see more|now live)/i

// One or two sentences on what the film is for, taken from the post it was launched with.
export function noteFor(text, name) {
  const lines = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\uf8ff\s*/g, 'Apple ') // Only Apple's own fonts have this logo.
    .replace(EMOJI, '')
    .replace(/(^|\s)#\w+(?=\s*($|\n|#))/g, '$1')
    .split(/\n+/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(line => /\p{L}{2}/u.test(line) && !/^([-–—•*·>+]|\d+[.):]|@\w+\s*$)/.test(line))
    .map(line => line.replace(/\s*:$/, '.').replace(/([^.!?…,;”"])$/, '$1.'))
  let sentences = lines.join(' ').split(/(?<=[.!?…][”"’)]?)\s+(?=["“‘@$\p{Lu}\d])/u).map(s => s.trim()).filter(Boolean)
  const same = (a, b) => a.replace(/\W/g, '').toLowerCase() === b.replace(/\W/g, '').toLowerCase()
  sentences = sentences.filter(sentence => !/^(\S+ ){0,2}(by|to|with|for|from|and|at)\.$/i.test(sentence))
  const useful = sentences.filter(sentence => !ASIDE.test(sentence))
  if (useful.length) sentences = useful
  while (sentences.length > 1 && OPENER.test(sentences[0]) && sentences[0].split(' ').length <= 7) sentences.shift()
  if (sentences[0] && same(sentences[0], name)) sentences.shift()
  let note = ''
  for (const sentence of sentences) {
    if (note && note.length + sentence.length > 190) break
    note += (note && ' ') + sentence
    if (note.length > 90) break
  }
  if (note.length > 230) note = note.slice(0, 220).replace(/[\s,;:–—-]+\S*$/, '') + '…'
  return note
}

// How the post begins, word for word.
export function openingOf(text) {
  const lines = text.replace(/[\u0335-\u0338]/g, '').replace(/https?:\/\/\S+/g, '').replace(/\uf8ff\s*/g, 'Apple ').split(/\n+/).map(line => line.replace(/\s+/g, ' ').trim()).filter(line => /\p{L}{2}/u.test(line))
  let opening = lines.shift() ?? ''
  if (opening.length < 24 && lines.length) opening += (/[\p{L}\d]$/u.test(opening) ? '. ' : ' ') + lines[0]
  return opening.length > 150 ? opening.slice(0, 140).replace(/[\s,;:–—-]+\S*$/, '') + '…' : opening
}

// The post on X that tells how a film did: the one it was launched with, or else the one it's from.
export function postOf({ id, source, author, launchPostUrl }) {
  const [, handle, post] = launchPostUrl?.match(/^https:\/\/x\.com\/(\w+)\/status\/(\d+)$/) ?? []
  if (post) return { handle, id: post, linked: true }
  return source === 'x' ? { handle: author?.handle, id: id.slice(2) } : null
}

// How a film did. Only a launch's own post says how the launch went. The numbers of whoever made the film, or
// of an investor, are kept apart: they're shown for what they are and never compared with a launch.
function numbersOf(video, tag, found, checked) {
  const post = postOf(video)
  const studio = video.source === 'x' && (tag?.by === 'studio' || post.linked) ? { studio: true } : {}
  if (!found || (post && !tag)) return studio
  const kind = !post ? 'youtube' : tag.by === 'studio' ? 'maker' : tag.by === 'backer' ? 'backer' : found.views ? '' : 'early'
  if (kind) return { ...studio, aside: { kind, ...found }, how: { checked, ...(tag?.cut && { cut: tag.cut }) } }
  const { by = [], names = 0, pages = 0, seen = 0, next, named, thanked, hn, open, seconds = Math.round(video.duration) || 0, ...counts } = found
  return {
    ...studio,
    launch: { ...counts, large: names + pages, seconds, ...moment(postedAt(post.id)), person: tag.by === 'person', plays: tag.plays ?? [], news: tag.news ?? [] },
    how: { open: open ?? openingOf(video.description ?? ''), by, names, pages, checked, ...(tag.cut && { cut: tag.cut }), ...(seen < counts.reposts * 0.8 && { seen }), ...(next !== undefined && { next }), ...(named > 1 && { named, thanked }), ...(hn && { hn }) },
  }
}

// The largest picture its host offers.
const largest = url => (url.startsWith('https://pbs.twimg.com/') ? url.replace(/\?.*$/, '').replace(/\.\w+$/, '') + '?format=jpg&name=large' : url)

// The catalog as the site needs it: only films that play, newest first, without anything internal.
export function filmList(videos, sources = {}, tags = {}, numbers = { posts: {} }) {
  const month = video => (video.dateApproximate ? video.publishedAt.slice(0, 4) + '-00' : video.publishedAt.slice(0, 7))
  const films = videos.filter(video => !video.excludedFromCatalog && playback(video, sources))
  // Where only the year is known, a film goes after that year's dated ones.
  films.sort((a, b) => month(b).localeCompare(month(a)) || b.publishedAt.localeCompare(a.publishedAt))
  return films.map((video, i) => ({
    id: video.id,
    number: 'N°' + String(films.length - i).padStart(3, '0'),
    name: video.title,
    note: video.note ?? (noteFor(video.description ?? '', video.title) || 'By ' + video.author.name + '.'),
    types: video.categories.filter(category => category !== 'Founder-led'),
    founder: video.categories.includes('Founder-led'),
    by: video.author?.name ?? '',
    handle: video.author?.handle ?? '',
    source: video.source,
    url: video.sourceUrl,
    post: video.launchPostUrl,
    date: video.publishedAt,
    month: month(video),
    seconds: Math.round(video.duration) || 0,
    ratio: video.width > 0 && video.height > 0 ? video.width / video.height : 16 / 9,
    picture: largest(video.posterUrl || '/posters/' + video.id + '.webp'),
    play: playback(video, sources),
    ...numbersOf(video, tags[video.id], numbers.posts[video.id], numbers.checked),
  }))
}

// The list as the browser gets it: nothing it can work out by itself. app/film.js reads it.
// `marks` are of the pictures that can change.
export function packed(films, moved = {}, marks = {}) {
  const types = [...new Set(films.flatMap(film => film.types))]
  return {
    types,
    ...(Object.keys(moved).length && { moved }),
    films: films.map(film => {
      const day = film.month.endsWith('-00') ? film.month.slice(0, 4) : film.date.slice(0, 10)
      const own = {}
      if (film.source === 'creator') own.url = film.url
      if (film.play.type === 'native') own.file = film.play.url
      if (film.post) own.post = film.post.replace(/^https:\/\/x\.com\/(\w+)\/status\//, '$1/')
      if (film.studio) own.studio = 1
      if (marks[film.id]) own.card = marks[film.id]
      if (film.launch) own.launch = pack(film.launch)
      if (film.aside) own.aside = packAside(film.aside)
      const row = [film.id, film.name, film.note, (film.founder ? 'f' : '') + film.types.map(type => types.indexOf(type)).join(''), film.by, film.handle, day, Math.abs(film.ratio - 16 / 9) < 0.02 ? 0 : Number(film.ratio.toFixed(4)), own]
      if (!Object.keys(own).length) row.pop()
      if (row.at(-1) === 0) row.pop()
      return row
    }),
  }
}

// What only a film's breakdown shows. It's fetched when someone opens a film.
export const breakdowns = films => Object.fromEntries(films.filter(film => film.how).map(film => [film.id, film.how]))

// Where the large pictures are, in the same order. Only large screens ever ask.
export const largePictures = films => films.map(({ picture }) => picture.replace(/^https:\/\/pbs\.twimg\.com\/(.+)\?format=jpg&name=large$/, '$1').replace(/^https:\/\/i\.ytimg\.com\/.+\/hqdefault\.jpg$/, ''))

const escape = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const about = count => `Launch films from startups, studios and a few giants, picked for how they move. ${count} films, newest first. No feature demos.`
const when = film => (film.month.endsWith('00') ? film.month.slice(0, 4) : film.date.slice(0, 10))
// The same numbers the wall shows, for machines.
function facts({ launch, founder, how, post }, norm) {
  if (!launch) return undefined
  const { views, likes, reposts, quotes, replies, saves, followers, posts, large, day, hour, person } = launch
  const marks = marksOf({ ...launch, plays: [...launch.plays, ...(founder ? ['Founder-led'] : [])] }, norm)
  return {
    views, likes, reposts, quotes, replies, saves, followersNow: followers, viewsPerFollower: Number(reach(launch).toPrecision(3)), timesUsualForSize: Number(lift(launch, norm).toPrecision(2)),
    power: level(views), pastItsAudience: spread(launch), postedBy: person ? 'person' : 'company', posted: `${day} ${hour}:00 Pacific`, postsInThread: posts, largeAccountsThatShared: large,
    ...(how.hn && { hackerNews: { points: how.hn[1], url: 'https://news.ycombinator.com/item?id=' + how.hn[0] } }),
    marks: marks.map(mark => NAMES[mark]), ...(post && { post }), checked: how.checked,
  }
}
const WHOSE = { maker: 'whoever made the film', backer: 'an investor in it', youtube: 'YouTube', early: 'its own post, from before X counted views' }
const others = ({ aside: { kind, ...counts }, how }) => ({ from: WHOSE[kind], ...Object.fromEntries(Object.entries(counts).filter(([, count]) => count)), checked: how.checked })
const spoken = launch => (launch ? ` Launch post: ${short(launch.views)} views, ${times(launch.viewsPerFollower)} its followers. ${launch.marks.join(', ')}.` : '')
const typesOf = film => [...(film.founder ? ['Founder-led'] : []), ...film.types].join(', ')

// The same list for machines: as Markdown, as JSON, and as a page without the wall.
export function machinePages(films) {
  const norm = usual(films.flatMap(film => film.launch ?? []))
  const list = films.map(({ id, number, name, note, by, url, seconds, ...film }) => ({ id, number, name, note, by, types: typesOf(film).split(', '), date: when(film), seconds, url, page: '/videos/' + id, launch: facts(film, norm), otherNumbers: film.aside && others(film) }))
  return {
    'films.json': JSON.stringify({ name: 'Launch Videos', description: about(films.length), launches: 'Public numbers from X on the day in "checked". Followers are from that day too, not launch day. "timesUsualForSize" is its views next to the middle launch here from accounts its size. "power" goes from 1 to 4, one more at 100K, 1M and 10M views. "otherNumbers" are of a post that isn’t the launch: a maker’s or an investor’s. They say nothing about how the launch went.', count: films.length, films: list }, null, 2),
    'llms.txt': `# Launch Videos\n\n> ${about(films.length)}\n\n## Films\n\n` + list.map(film => `- [${film.name}](${film.url}) (${film.number}, by ${film.by}): ${film.note} Type: ${film.types.join(', ')}. ${film.date}.${spoken(film.launch)} Page: ${film.page}`).join('\n') + '\n',
    'ai.html': `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Launch Videos, for machines</title><meta name="theme-color" content="#11100f"><link rel="icon" href="/icon.svg" type="image/svg+xml"><style>
body{margin:0 auto;max-width:720px;padding:32px 20px 96px;background:#11100f;color:#f2efe8;font:16px/1.6 -apple-system,BlinkMacSystemFont,Inter,sans-serif;color-scheme:dark}
h1{font-size:24px;line-height:1.3;margin:0 0 16px}h2{font-size:18px;margin:48px 0 0}h3{font-size:16px;margin:32px 0 4px}p{margin:0 0 12px}.meta{color:#b3aea6;font-size:14px}a{color:#f08266;text-underline-offset:3px}
</style></head><body><h1>Launch Videos</h1><p>${about(films.length)}</p><p>The same list as Markdown: <a href="/llms.txt">llms.txt</a>. As JSON: <a href="/films.json">films.json</a>. For people: <a href="/">the wall</a>.</p><h2>Films</h2>${list.map(film => `<h3>${film.number}: <a href="${escape(film.url)}">${escape(film.name)}</a></h3><p>${escape(film.note)}</p><p class="meta">By ${escape(film.by)}. Type: ${escape(film.types.join(', '))}. ${film.date}.${escape(spoken(film.launch))} <a href="${film.page}">Its page</a></p>`).join('')}</body></html>`,
  }
}
