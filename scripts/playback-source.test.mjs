import test from 'node:test'
import assert from 'node:assert/strict'
import { configuredPlaybackSource } from './playback-source.mjs'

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
