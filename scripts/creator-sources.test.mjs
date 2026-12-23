import test from 'node:test'
import assert from 'node:assert/strict'
import { creatorLinks } from './creator-links.mjs'
import { pageVideos, matchesTitle, matchesMedia } from './creator-sources.mjs'

test('announcement links remain inside the known creator domains', () => {
  assert.deepEqual(creatorLinks('Framer', [
    'https://framer.link/launch?utm_source=x',
    'https://framer.com.evil.example/launch',
    'https://x.com/framer/status/123',
  ]), ['https://framer.link/launch'])
})

test('discovers only explicit video elements on an approved creator CDN', () => {
  const html = '<title>Introducing Forms and Workflows</title><video><source src="https://framerusercontent.com/a.mp4"></video><video src="https://video.twimg.com/a.mp4"></video><iframe src="https://youtube.com/embed/test"></iframe><script>var url="https://framerusercontent.com/hidden.mp4"</script>'
  const result = pageVideos(html, 'https://framer.com/updates/forms', 'framer')
  assert.deepEqual(result.urls, ['https://framerusercontent.com/a.mp4'])
  assert(matchesTitle('Forms and Workflows', result.headings))
  assert(!matchesTitle('Agent templates', result.headings))
})

test('discovers explicit creator download links but rejects third-party and ordinary links', () => {
  const html = '<a href="https://framerusercontent.com/a.mp4" download>Download</a><a href="https://video.twimg.com/b.mp4" download>Download</a><a href="https://framerusercontent.com/c.mp4">Other</a>'
  assert.deepEqual(pageVideos(html, 'https://framer.com/updates/forms', 'framer').urls, ['https://framerusercontent.com/a.mp4'])
})

test('a candidate must match the original runtime and aspect ratio', () => {
  const original = { duration: 30, width: 1920, height: 1080 }
  assert(matchesMedia(original, { duration: 29.8, width: 1280, height: 720 }))
  assert(!matchesMedia(original, { duration: 12, width: 1280, height: 720 }))
  assert(!matchesMedia(original, { duration: 30, width: 1080, height: 1080 }))
})
