import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFeed } from './youtube.mjs'

const channel = 'UCXZCJLdBC09xxGZ6gcdrc6A'
test('YouTube feed preserves source, author and title, and filters explicit launches', () => {
  const xml = `<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/"><yt:channelId>${channel}</yt:channelId><title>Example</title><entry><yt:videoId>abcdefghijk</yt:videoId><title>Introducing our new AI model</title><published>2026-12-22T10:00:00Z</published><author><name>Example</name></author><media:group><media:description>Today we launch a new model.</media:description></media:group></entry><entry><yt:videoId>lmnopqrstuv</yt:videoId><title>Podcast interview</title><published>2026-12-22T10:00:00Z</published><author><name>Example</name></author></entry></feed>`
  const [video, extra] = parseFeed(xml, channel)
  assert.equal(extra,undefined)
  assert.equal(video.id,'yt-abcdefghijk')
  assert.equal(video.sourceUrl,'https://www.youtube.com/watch?v=abcdefghijk')
  assert.equal(video.title,'Introducing our new AI model')
  assert.equal(video.duration,null)
  assert(video.categories.includes('AI'))
  assert.throws(()=>parseFeed('<feed><title>YouTube video feed</title></feed>',channel),/Invalid YouTube channel feed/)
})
