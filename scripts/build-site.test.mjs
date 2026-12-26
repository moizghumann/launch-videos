import assert from 'node:assert/strict'
import test from 'node:test'
import { withCounter } from './build-site.mjs'

test('the visit counter goes in once, at the end of the page, and only runs on its own address', () => {
  const page = withCounter('<html><body><p>Films</p></body></html>')
  assert.equal(page.split('beacon.min.js').length, 2)
  assert.match(page, /<p>Films<\/p><script>\nif \(location\.hostname === 'launch\.moiz\.fyi'\)[\s\S]+<\/script>\n<\/body><\/html>$/)
  assert.throws(() => withCounter('<html></html>'), /no end/)
})
