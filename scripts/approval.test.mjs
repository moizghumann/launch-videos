import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { withFinds } from './films.mjs'

// Nothing joins the catalog without a yes: from the review page, `startups approve`, or a list someone reviewed.
// set-playback-source.mjs only says how a film that is already there plays.
const ASK_FIRST = ['films.mjs', 'import-reviewed.mjs', 'startups.mjs']
const WRITE = ['catalog.mjs', 'films.mjs', 'set-playback-source.mjs']

test('only approvals add films to the catalog', async () => {
  const folder = new URL('./', import.meta.url)
  const users = []
  const writers = []
  for (const file of (await readdir(folder)).filter(name => name.endsWith('.mjs') && !name.endsWith('.test.mjs'))) {
    const code = await readFile(new URL(file, folder), 'utf8')
    if (file !== 'catalog.mjs' && /\baddApproved\b/.test(code)) users.push(file)
    if (/live-videos\.json/.test(code) && /\b(?:writeFile|rename)\b/.test(code)) writers.push(file)
  }
  assert.deepEqual(users.sort(), ASK_FIRST)
  assert.deepEqual(writers.sort(), WRITE)
})

test('every film shown is from X', async () => {
  const videos = JSON.parse(await readFile(new URL('../live-videos.json', import.meta.url), 'utf8'))
  assert.deepEqual(videos.filter(video => !video.excludedFromCatalog && video.source !== 'x').map(video => video.title), [])
})

test('finds wait for review, once each, and only from X', () => {
  const film = (id, posterUrl = id) => ({ id, source: 'x', posterUrl, videoUrl: 'v-' + id })
  const queue = [{ status: 'dropped', record: film('dropped') }, { status: 'pending', record: film('waiting') }]
  const next = withFinds(queue, [film('shown')], ['dropped', 'waiting', 'shown', 'new', 'new'].map(id => film(id)).concat(film('again', 'shown'), { ...film('tube'), source: 'youtube' }), 'sync')
  assert.deepEqual(next.map(item => [item.record.id, item.status]), [['dropped', 'dropped'], ['waiting', 'pending'], ['new', 'found']])
})
