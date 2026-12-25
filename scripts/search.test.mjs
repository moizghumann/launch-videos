import assert from 'node:assert/strict'
import { test } from 'node:test'
import { indexOf, marked, search, typos } from '../app/search.js'

const film = (name, more = {}) => ({ name, by: '', handle: '', types: [], founder: false, note: '', ...more })
const films = [
  film('Wabi', { note: 'The first personal software platform.', types: ['iOS'] }),
  film('Comet for iOS', { by: 'Perplexity', types: ['AI', 'iOS'] }),
  film('Granola', { note: 'Notes for people in back-to-back meetings.', types: ['AI'] }),
  film('Café', { founder: true }),
]
const names = query => search(indexOf(films), query)?.map(hit => films[hit.film].name)

test('ranks a name above a type and needs every word', () => {
  assert.deepEqual(names('ios'), ['Comet for iOS', 'Wabi'])
  assert.deepEqual(names('ios ai'), ['Comet for iOS'])
  assert.deepEqual(names('nothing here'), [])
  assert.equal(names('  '), undefined)
})

test('forgives typos, accents and unfinished words', () => {
  assert.deepEqual(names('garnola'), ['Granola'])
  assert.deepEqual(names('perplexty'), ['Comet for iOS'])
  assert.deepEqual(names('cafe'), ['Café'])
  assert.deepEqual(names('gra'), ['Granola'])
  assert.deepEqual(names('founder'), ['Café'])
  assert.equal(typos('abcd', 'abdc', 1), 1)
})

test('highlights the words that matched', () => {
  const [hit] = search(indexOf(films), 'personal')
  assert.deepEqual(marked(films[0].note, hit.hits).filter(([, on]) => on), [['personal', true]])
})
