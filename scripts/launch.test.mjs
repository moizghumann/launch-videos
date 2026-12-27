import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { busiest, cells, clock, common, GROUPS, length, lift, marksOf, median, moment, pack, packAside, postedAt, short, spread, times, unpack, unpackAside, usual, wait } from '../app/launch.js'
import { breakdowns, filmList, machinePages, openingOf, packed, postOf } from './film-list.mjs'
import { countsOf, general, launchOf } from './numbers.mjs'

const launch = more => ({ views: 1e6, followers: 1e4, likes: 2000, saves: 1000, reposts: 200, quotes: 100, replies: 200, posts: 1, large: 0, seconds: 45, day: 'Tue', hour: 9, person: false, plays: [], news: ['product'], ...more })
const read = async name => JSON.parse(await readFile(new URL('../' + name, import.meta.url), 'utf8'))

test('the bar is views, and its colour is how far past its followers it went', () => {
  assert.deepEqual([0, 99_999, 1e5, 1e6, 4_999_999, 5e6, 1e7, 9e7].map(cells), [1, 1, 2, 3, 3, 4, 5, 5])
  assert.equal(spread(launch({ views: 1e6, followers: 1e5 })), true)
  assert.equal(spread(launch({ views: 9e6, followers: 1e6 })), false)
  assert.equal(spread(launch({ views: 50, followers: 0 })), true)
})

test('a launch is compared with what accounts its size usually get', () => {
  const norm = usual([[1e3, 1e5], [1e4, 1e6], [1e5, 1e7]].map(([followers, views]) => launch({ followers, views })))
  assert.ok(Math.abs(norm.views(1e4) - 1e6) < 1)
  assert.ok(Math.abs(lift(launch({ followers: 1e5, views: 3e7 }), norm) - 3) < 1e-6)
  assert.equal(norm.views(3), norm.views(100)) // A handful of followers says nothing.
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([4, 1, 2, 3]), 2.5)
  assert.equal(median([]), 0)
})

test('finds the marks a launch can be narrowed down by', () => {
  const norm = { ...usual([launch(), launch({ followers: 1e5 })]), saved: 10, talked: 3 }
  assert.deepEqual(marksOf(launch({ person: true, large: 3, posts: 3, plays: ['first'] }), norm), ['viral', '10k-100k', 'person', 'first', 'large', 'thread', 'product'])
  assert.ok(marksOf(launch({ views: 4e6, saves: 9000, replies: 3000 }), norm).join().includes('beat,saved,talked'))
  assert.ok(!marksOf(launch({ views: 2e6, followers: 2e6 }), norm).includes('viral'))
})

test('only tells what the best had in common when it’s clear', () => {
  const some = Array.from({ length: 60 }, (_, i) => launch({ views: 1e5 * (i + 1), followers: i % 4 < 2 ? 1e4 : 1e5, person: i >= 38, seconds: i % 2 ? 90 : 20 }))
  const found = common(some, usual(some))
  assert.deepEqual(found.map(({ key }) => key), ['person'])
  assert.equal(found[0].best, 0.95)
  assert.deepEqual(common(some.slice(0, 23), usual(some)), [])
  assert.equal(busiest([8, 8, 9, 9, 9, 14].map(hour => launch({ hour }))), 8)
})

test('tells the time of a post from its number', () => {
  assert.equal(new Date(postedAt('1976330759133868131')).toISOString().slice(0, 16), '2025-10-09T16:55')
  assert.deepEqual(moment(postedAt('1976330759133868131')), { day: 'Thu', hour: 9 })
})

test('says numbers the way people do', () => {
  assert.deepEqual([0, 940, 999.6, 8100, 12_400, 999_600, 1_154_955, 1_150_000, 65e6].map(short), ['0', '940', '1K', '8.1K', '12K', '1M', '1.2M', '1.2M', '65M'])
  assert.deepEqual([0.02, 0.4, 3, 37.4, 6172].map(times), ['under 0.1×', '0.4×', '3×', '37×', '6.2K×'])
  assert.deepEqual([0, 8, 12, 23, 24].map(clock), ['12 am', '8 am', '12 pm', '11 pm', '12 am'])
  assert.deepEqual([19, 60, 95].map(length), ['19s', '1m', '1m 35s'])
  assert.deepEqual([0, 20, 600, 7200, 260_000].map(wait), ['1 seconds', '20 seconds', '10 minutes', '2 hours', '3 days'].map((text, i) => (i ? text : '1 second')))
})

test('arrives in the browser as it was, to four digits', () => {
  const sent = launch({ views: 1_154_955, person: true, plays: ['enemy', 'story'], news: ['company', 'funding'], day: 'Sat', hour: 23 })
  assert.deepEqual(unpack(JSON.parse(JSON.stringify(pack(sent))), true), { ...sent, views: 1_155_000, plays: ['enemy', 'story', 'Founder-led'] })
})

test('quotes how a post begins', () => {
  assert.equal(openingOf('T̶h̶e̶ ̶o̶l̶d̶ way\nThere’s an app for you.\n\nMore'), 'The old way. There’s an app for you.')
  assert.equal(openingOf('Today we’re launching something. https://t.co/abc\nMore'), 'Today we’re launching something.')
  assert.ok(openingOf('word '.repeat(60)).length <= 141)
})

const post = { text: 'Hello with @friend and @other', created_timestamp: 100, views: 10, likes: 1, retweets: 2, quotes: 3, replies: 4, bookmarks: 5, author: { screen_name: 'maker', followers: 7 } }
const account = (screen_name, followers, more) => ({ screen_name, name: screen_name, followers, description: '', ...more })

test('keeps what matters about who passed a launch on', () => {
  const thread = [50, 100, 112, 130].map(created_timestamp => ({ created_timestamp }))
  const found = launchOf(post, thread, [account('maker', 1e6), account('friend', 10), account('big', 3e5), account('boss', 2e5, { description: 'Founder' }), account('daily', 5e5, { name: 'Daily Quotes' })])
  assert.deepEqual(found, { views: 10, likes: 1, reposts: 2, quotes: 3, replies: 4, saves: 5, followers: 7, posts: 3, next: 12, seen: 4, names: 2, pages: 1, by: [['boss', 2e5], ['big', 3e5]], named: 2, thanked: 1 })
  assert.equal(general(account('someone', 1e6, { description: 'I love memes and quotes' })), false)
})

test('films carry their launch, and a studio’s own post never counts as one', async () => {
  const video = { source: 'x', title: 'Film', description: 'We did it.', categories: ['AI'], author: { name: 'Maker', handle: 'maker' }, publishedAt: '2025-10-09T16:55:46Z', duration: 19.4, width: 1920, height: 1080 }
  const ids = ['x-1976330759133868131', 'x-1976330759133868132', 'x-1976330759133868133']
  const numbers = { checked: '2026-01-01', posts: Object.fromEntries(ids.map(id => [id, launchOf(post, [], [], [42, 300])])) }
  const films = filmList(ids.map(id => ({ ...video, id, sourceUrl: 'https://x.com/maker/status/' + id.slice(2) })), {}, { [ids[0]]: { by: 'person', plays: ['brief'] }, [ids[1]]: { by: 'studio' } }, numbers)
  const own = id => packed(films).films.find(row => row[0] === id).at(-1)
  assert.equal(unpack(own(ids[0]).launch).seconds, 19)
  assert.equal(own(ids[1]).studio, 1)
  assert.equal(own(ids[1]).launch, undefined)
  assert.deepEqual([unpackAside(own(ids[1]).aside).kind, unpackAside(own(ids[1]).aside).views], ['maker', 10])
  assert.equal(own(ids[2]), '2025-10-09') // Not read by anyone yet.
  assert.deepEqual(breakdowns(films)[ids[1]], { checked: '2026-01-01' })
  assert.equal(breakdowns(films)[ids[2]], undefined)
  const listed = JSON.parse(machinePages(films)['films.json']).films
  const [first] = listed.filter(film => film.launch)
  assert.deepEqual(listed.map(film => film.otherNumbers?.from).filter(Boolean), ['whoever made the film'])
  assert.equal(first.launch.hackerNews.points, 300)
  assert.ok(first.launch.marks.includes('Said very little'))
})

test('the tags and numbers belong to films in the catalog, and use known names', async () => {
  const [videos, tags, numbers] = await Promise.all(['live-videos.json', 'launch-tags.json', 'launch-numbers.json'].map(read))
  const ids = new Set(videos.map(video => video.id))
  const [plays, news] = [GROUPS[2], GROUPS[3]].map(({ picks }) => Object.keys(picks))
  for (const [id, tag] of Object.entries(tags)) {
    assert.ok(ids.has(id), id)
    assert.ok(['person', 'company', 'studio', 'backer'].includes(tag.by), id)
    assert.ok([undefined, 'cut', 'other'].includes(tag.cut), id)
    assert.ok((tag.plays ?? []).every(play => plays.includes(play)) && (tag.news ?? []).every(kind => news.includes(kind)), id)
  }
  const shown = new Map(videos.filter(video => !video.excludedFromCatalog).map(video => [video.id, video]))
  for (const id of Object.keys(numbers.posts)) assert.ok(ids.has(id) && (tags[id] || id.startsWith('yt-')), id)
  // Every film from X has been read, and every one with a post has its numbers.
  for (const [id, video] of shown) if (postOf(video)) assert.ok(tags[id] && numbers.posts[id], id)
  // One launch is only ever counted once.
  const posts = [...shown.values()].flatMap(video => postOf(video)?.id ?? [])
  assert.equal(new Set(posts).size, posts.length)
  for (const video of videos) {
    if (video.launchPostUrl) assert.ok(postOf(video).linked, video.id)
    if (video.replacedBy) assert.ok(video.excludedFromCatalog && shown.has(video.replacedBy), video.id)
  }
})

test('a film can point at the post it was launched with', () => {
  const video = { source: 'x', id: 'x-1976330759133868131', title: 'Film', description: 'Made this one.', categories: ['AI'], author: { name: 'Studio', handle: 'studio' }, sourceUrl: 'https://x.com/studio/status/1976330759133868131', launchPostUrl: 'https://x.com/maker/status/1862345678901234567', publishedAt: '2025-10-09T16:55:46Z', duration: 19, width: 1920, height: 1080 }
  assert.deepEqual(postOf(video), { handle: 'maker', id: '1862345678901234567', linked: true })
  assert.deepEqual(postOf({ ...video, launchPostUrl: undefined }), { handle: 'studio', id: '1976330759133868131' })
  assert.equal(postOf({ ...video, source: 'youtube', launchPostUrl: undefined }), null)
  const found = { ...launchOf(post, [], []), open: 'Today we launch.', seconds: 70 }
  const list = (more, tag, numbers = found) => filmList([{ ...video, ...more }], {}, tag && { [(more?.id ?? video.id)]: tag }, { checked: '2026-01-01', posts: { [more?.id ?? video.id]: numbers } })[0]
  const linked = list({}, { by: 'company', news: ['product'], cut: 'other' })
  assert.equal(linked.studio, true) // Whoever made the film is still credited.
  assert.equal(linked.launch.seconds, 70)
  assert.deepEqual([linked.how.open, linked.how.cut], ['Today we launch.', 'other'])
  assert.equal(packed([linked]).films[0].at(-1).post, 'maker/1862345678901234567')
  // Numbers that say nothing about how a launch did are never handed out as one.
  assert.deepEqual([list({}, { by: 'backer' }).launch, list({}, { by: 'backer' }).aside.kind], [undefined, 'backer'])
  assert.equal(list({ launchPostUrl: undefined }, { by: 'person' }, { ...found, views: 0 }).aside.kind, 'early')
  const tube = { id: 'yt-abcdefghijk', source: 'youtube', sourceUrl: 'https://www.youtube.com/watch?v=abcdefghijk', launchPostUrl: undefined }
  assert.equal(list(tube, undefined, { views: 5000, likes: 20 }).aside.kind, 'youtube')
  assert.equal(list(tube, undefined, null).aside, undefined)
  const aside = { kind: 'backer', views: 1_234_567, followers: 10, likes: 9, saves: 8, reposts: 7, quotes: 6, replies: 5 }
  assert.deepEqual(unpackAside(packAside(aside)), { ...aside, views: 1_235_000 })
})

test('reads what YouTube’s page says, and nothing when it won’t say', () => {
  const page = '{"viewCount":{"videoViewCountRenderer":{"viewCount":{"simpleText":"31,792 views"},"originalViewCount":"31792"}},"label":"like this video along with 1,735 other people"}'
  assert.deepEqual(countsOf(page), { views: 31792, likes: 1735 })
  assert.deepEqual(countsOf('"originalViewCount":"92949"'), { views: 92949, likes: 0 })
  assert.equal(countsOf('Sign in to confirm you’re not a bot'), null)
})
