import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filmList, largePictures, packed } from './film-list.mjs'
import { gridFor } from './pictures.mjs'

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
