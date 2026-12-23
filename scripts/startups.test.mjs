import test from 'node:test'
import assert from 'node:assert/strict'
import { pageMedia, publicUrl, isLaunchFilm, filmScore, breakout, startupSite, matchesPost, toRecord, likelySites } from './startups.mjs'

test('finds hosted files in markup and scripts, and ignores platforms and icons', () => {
  const html = '<link href="/manifest.webmanifest"><video src="/launch.mp4?v=2"></video><script>{"v":"https:\\/\\/cdn.example.com\\/film.mp4"}</script>' +
    '<video src="https://video.twimg.com/a.mp4"></video><a href="http://acme.com/plain.mp4">x</a>'
  assert.deepEqual(pageMedia(html, 'https://acme.com/'), ['https://acme.com/launch.mp4?v=2', 'https://cdn.example.com/film.mp4'])
})

test('only public HTTPS addresses are fetched', () => {
  for (const url of ['http://acme.com', 'https://localhost/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://box.local/a', 'https://u:p@acme.com', 'https://acme.com:8443/', 'file:///etc/passwd']) assert.equal(publicUrl(url), null, url)
  assert.equal(publicUrl('https://acme.com/a').href, 'https://acme.com/a')
})

test('keeps launch films and drops loops, short clips and testimonials', () => {
  const film = { duration: 62, width: 1920, height: 1080, audio: true, bytes: 2e7 }
  assert(isLaunchFilm('https://acme.com/launch.mp4', film))
  assert(!isLaunchFilm('https://acme.com/launch.mp4', { ...film, audio: false }))
  assert(!isLaunchFilm('https://acme.com/launch.mp4', { ...film, duration: 8 }))
  assert(!isLaunchFilm('https://acme.com/launch.mp4', { ...film, width: 480, height: 270 }))
  assert(!isLaunchFilm('https://acme.com/launch.mp4', { ...film, bytes: 2e8 }))
  assert(!isLaunchFilm('https://acme.com/testimonials/jane.mp4', film))
  assert(!isLaunchFilm('https://acme.com/hero-loop.mp4', film))
})

test('a named launch film outranks an unnamed clip, and a breakout outranks both', () => {
  const film = { duration: 62, width: 1920, height: 1080, audio: true }
  const plain = filmScore('https://acme.com/a.mp4', film)
  const named = filmScore('https://acme.com/launch-film.mp4', film)
  assert(named > plain)
  assert(filmScore('https://acme.com/a.mp4', film, { views: 2e6, ratio: 200 }) > named)
})

const row = { success: true, tweetId: '2119851704149852437', url: 'https://x.com/a/status/2119851704149852437', text: 'Introducing @boxesdotdev (YC F26).', createdAt: '2026-11-09T17:56:45.000Z', authorUsername: 'nbushak', authorName: 'Nick', viewsCount: 105770, likesCount: 754, author: { followersCount: 779 }, urls: ['https://boxes.dev/launch-yc'], media: { videos: [{ durationSeconds: 68.3, width: 1920, height: 1080 }] } }

test('breakouts are measured against followers, and large accounts are dropped', () => {
  assert.equal(breakout(row).ratio, 106)
  assert.equal(breakout({ ...row, authorUsername: 'OpenAI' }), null)
  assert.equal(breakout({ ...row, author: { followersCount: 900000 } }), null)
  assert.equal(breakout({ ...row, media: { videos: [] } }), null)
  assert.equal(breakout({ ...row, success: false }), null)
})

test('resolves the startup site from links first, then its directory name', () => {
  const directory = [{ name: 'Boxes.dev', website: 'https://boxes.dev' }, { name: 'Spine', website: 'https://joinspine.ai' }]
  assert.deepEqual(startupSite(row, directory), ['https://boxes.dev/launch-yc', 'https://boxes.dev/'])
  assert.deepEqual(startupSite({ ...row, urls: ['https://github.com/a/b'], text: 'Introducing Spine (YC F26)' }, directory), ['https://joinspine.ai/'])
  assert.deepEqual(startupSite({ ...row, urls: [], text: 'hello' }, directory), [])
})

test('a hosted film matches its post by runtime and shape', () => {
  assert(matchesPost({ duration: 68.9, width: 1280, height: 720 }, breakout(row)))
  assert(!matchesPost({ duration: 30, width: 1280, height: 720 }, breakout(row)))
})

test('records use the native creator format', () => {
  const record = toRecord({ name: 'Boxes.dev', about: 'Run coding agents in the cloud', site: 'https://boxes.dev/', url: 'https://boxes.dev/launch.mp4', probe: { duration: 68.3, width: 1920, height: 1080 }, date: '2026-11-09T17:56:45.000Z' })
  assert.equal(record.id, 'creator-boxes-dev-launch')
  assert.equal(record.source, 'creator')
  assert.equal(record.videoUrl, 'https://boxes.dev/launch.mp4')
  assert.equal(record.duration, 68)
  assert(record.categories.length)
})

test('posts without links yield likely startup domains, never large companies', () => {
  const sites = likelySites({ text: 'Today we are launching @arcfront with friends', authorUsername: 'jane_ai', mentions: ['OpenAI'] })
  assert(sites.includes('https://arcfront.com/') && sites.includes('https://jane.ai/'))
  assert(!sites.some(site => site.includes('openai')))
})
