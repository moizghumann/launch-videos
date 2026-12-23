import test from 'node:test'
import assert from 'node:assert/strict'
import { configuredPlaybackSource, nativePlaybackSource, isApifyRecordSource } from './playback-source.mjs'

test('independent media is selected from the matching catalog record', () => {
  const sources = {
    'x-123': {url:'/media/launch.webm'},
    'x-456': {url:'https://assets.example.org/launch.mp4'},
  }
  assert.equal(configuredPlaybackSource({id:'x-123'},sources),'/media/launch.webm')
  assert.equal(configuredPlaybackSource({id:'x-456'},sources),'https://assets.example.org/launch.mp4')
  assert.equal(configuredPlaybackSource({id:'x-789'},sources),null)
})

test('only HTTPS and local media paths are accepted', () => {
  for (const url of ['javascript:alert(1)','http://example.org/video.mp4','/media/../index.html','https://user:pass@example.org/video.mp4']) {
    assert.equal(configuredPlaybackSource({id:'x-123'},{'x-123':{url}}),null)
  }
})

test('native playback uses explicit independent media and ignores platform-only URLs', () => {
  const x = {id:'x-1',source:'x',videoUrl:'https://video.twimg.com/example.mp4'}
  const youtube = {id:'yt-1',source:'youtube',sourceUrl:'https://www.youtube.com/watch?v=example'}
  const creator = {id:'creator-1',source:'creator',videoUrl:'https://media.example.org/product.mp4'}
  assert.equal(nativePlaybackSource(x,{}),null)
  assert.equal(nativePlaybackSource(youtube,{}),null)
  assert.equal(nativePlaybackSource(creator,{}),creator.videoUrl)
  assert.equal(nativePlaybackSource(x,{'x-1':{url:'/media/approved.mp4'}}),'/media/approved.mp4')
})

test('only scoped Apify cloud-record URLs use complete-file playback', () => {
  assert(isApifyRecordSource('https://api.apify.com/v2/key-value-stores/example/records/file.mp4?signature=abc'))
  assert(!isApifyRecordSource('https://api.apify.com/v2/key-value-stores/example/records/file.mp4'))
  assert(!isApifyRecordSource('https://video.twimg.com/file.mp4?signature=abc'))
})
