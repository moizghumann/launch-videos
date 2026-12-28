import test from 'node:test'
import assert from 'node:assert/strict'
import { cardAt, pictureAt } from '../app/picture.js'

const answer = (type, ok = true) => ({ ok, status: ok ? 200 : 500, headers: new Headers({ 'content-type': type }) })

test('asks past a saved answer that isn’t a picture', async () => {
  const asked = []
  const picture = answer('image/avif')
  const ask = async (address, options) => {
    asked.push(options?.cache ?? 'usual')
    return options?.cache === 'reload' ? picture : answer('text/html')
  }
  assert.equal(await pictureAt('/pictures/sheet-1.avif', { priority: 'low' }, ask), picture)
  assert.deepEqual(asked, ['usual', 'reload'])
})

test('asks once for a picture that’s there, and gives up on one that isn’t', async () => {
  let asked = 0
  await pictureAt('/a.avif', {}, async () => (asked++, answer('image/avif')))
  assert.equal(asked, 1)
  await assert.rejects(pictureAt('/a.avif', {}, async () => (asked++, answer('text/html'))))
  assert.equal(asked, 3)
  await assert.rejects(pictureAt('/a.avif', {}, async () => (asked++, answer('text/html', false))))
  assert.equal(asked, 4)
})

test('a changed picture has a new address, so no browser goes on showing the old one', () => {
  assert.equal(cardAt('x-1', 's'), '/pictures/s/x-1.webp')
  assert.equal(cardAt('x-1', 'm', '1a2b3c'), '/pictures/m/x-1.webp?1a2b3c')
})
