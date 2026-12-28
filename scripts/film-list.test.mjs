import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { filmList, largePictures, machinePages, packed } from './film-list.mjs'
import { gridFor, nameFor } from './pictures.mjs'

const video = more => ({ title: 'Film', description: 'A film about things.', categories: ['AI'], author: { name: 'Maker', handle: 'maker' }, publishedAt: '2026-05-04T10:00:00Z', width: 1920, height: 1080, ...more })
const films = filmList([
  video({ id: 'x-1234567890123', source: 'x', sourceUrl: 'https://x.com/maker/status/1234567890123', posterUrl: 'https://pbs.twimg.com/media/abc.jpg?name=small', categories: ['Founder-led', 'iOS', 'AI'] }),
  video({ id: 'yt-abcdefghijk', source: 'youtube', sourceUrl: 'https://www.youtube.com/watch?v=abcdefghijk', posterUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg', dateApproximate: true, width: 1000, height: 1000 }),
  video({ id: 'creator-one', source: 'creator', sourceUrl: 'https://one.example/launch', videoUrl: 'https://one.example/film.mp4', publishedAt: '2026-04-01T10:00:00Z' }),
])

test('leaves out what the browser can work out', () => {
  const { types, films: rows } = packed(films)
  const row = id => rows.find(([own]) => own === id)
  assert.deepEqual(types, ['iOS', 'AI'])
  assert.deepEqual(row('x-1234567890123'), ['x-1234567890123', 'Film', 'A film about things.', 'f01', 'Maker', 'maker', '2026-05-04'])
  assert.deepEqual(row('yt-abcdefghijk').slice(3), ['1', 'Maker', 'maker', '2026', 1])
  assert.deepEqual(row('creator-one').slice(7), [0, { url: 'https://one.example/launch', file: 'https://one.example/film.mp4' }])
})

test('a line written for a film wins over the words of its post', () => {
  const noteOf = more => filmList([video({ id: 'x-1234567890123', source: 'x', sourceUrl: 'https://x.com/maker/status/1234567890123', posterUrl: 'https://pbs.twimg.com/media/abc.jpg', ...more })])[0].note
  assert.equal(noteOf({ description: 'Launch video we made for Film.', note: 'Keeps your films in one place.' }), 'Keeps your films in one place.')
  assert.equal(noteOf({ description: 'Keeps your films in one place.' }), 'Keeps your films in one place.')
})

test('a picture from the project gets a new name when it’s swapped for another, and one at X keeps its own', () => {
  const own = { id: 'x-1', picture: '/posters/x-1.jpg', ratio: 1 }
  assert.equal(nameFor(own, Buffer.from('one')), nameFor(own, Buffer.from('one')))
  assert.notEqual(nameFor(own, Buffer.from('one')), nameFor(own, Buffer.from('two')))
  // Every picture already prepared from X stays as it is.
  assert.equal(nameFor({ id: 'x-1234567890123', picture: 'https://pbs.twimg.com/media/abc?format=jpg&name=large', ratio: 1920 / 1080 }), '1349a7c77d')
})

test('only films with a picture of their own carry its mark', () => {
  const row = id => packed(films, {}, { 'creator-one': '1a2b3c' }).films.find(([own]) => own === id)
  assert.equal(row('creator-one').at(-1).card, '1a2b3c')
  assert.equal(row('x-1234567890123').length, 7)
})

test('lists the large pictures in the same order', () => {
  assert.deepEqual(films.map(({ id }) => id), ['x-1234567890123', 'creator-one', 'yt-abcdefghijk'])
  assert.deepEqual(largePictures(films), ['media/abc', '/posters/creator-one.webp', ''])
})

test('divides the sheet into bands that fit any graphics chip', () => {
  for (const total of [1, 42, 43, 348, 700, 1500]) {
    const { columns, rows, w, h, band, bands } = gridFor(total)
    assert.ok(columns * rows >= total && rows === band * bands)
    assert.ok(columns * w <= 4096 && rows * h <= 4096)
  }
  assert.equal(gridFor(300).columns, gridFor(500).columns)
  assert.throws(() => gridFor(1e5))
})

test('the page for machines has the same tab icon as the site', async () => {
  const icon = /<link rel="icon"[^>]*>/
  const [site] = (await readFile(new URL('../index.html', import.meta.url), 'utf8')).match(icon)
  assert.equal(machinePages([])['ai.html'].match(icon)?.[0], site)
})
