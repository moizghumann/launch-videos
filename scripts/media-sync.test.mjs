import test from 'node:test'
import assert from 'node:assert/strict'
import { mediaPlan, b2Configuration } from './media-sync.mjs'
import worker from '../workers/media.mjs'

test('media sync needs an authorized source per catalog entry', () => {
  const catalog = [{id:'x-1',duration:60},{id:'x-2',duration:30},{id:'x-3',duration:20}]
  assert.deepEqual(mediaPlan(catalog,new Set(['x-2']),{'x-3':{url:'/media/example.mp4'}}), [
    {id:'x-1',status:'awaiting-source',estimatedBytes:9_000_000},
    {id:'x-2',status:'ready',estimatedBytes:4_500_000},
    {id:'x-3',status:'connected',estimatedBytes:3_000_000},
  ])
})

test('private media gateway supports bytes ranges and uses one R2 read', async () => {
  let reads = 0
  const env = {MEDIA: {async get(key, options) {
    reads++
    assert.equal(options.range.get('Range'),'bytes=2-4')
    return {size:6, range:{offset:2,length:3}, body:new Uint8Array([2,3,4]), httpEtag:'"test"', writeHttpMetadata(){}}
  }}}
  const res = await worker.fetch(new Request('https://example.test/x-123-0123456789abcdef01234567.mp4',{headers:{Range:'bytes=2-4'}}),env)
  assert.equal(res.status,206)
  assert.equal(res.headers.get('Content-Range'),'bytes 2-4/6')
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())],[2,3,4])
  assert.equal(reads,1)
})

test('a locally connected authorized file remains eligible for R2 migration when requested', () => {
  const catalog = [{id:'x-1',duration:10}]
  const sources = {'x-1':{url:'/media/example.mp4'}}
  assert.equal(mediaPlan(catalog,new Set(['x-1']),sources,'local')[0].status,'connected')
  assert.equal(mediaPlan(catalog,new Set(['x-1']),sources,'r2')[0].status,'ready')
})

test('an approved creator-hosted source can be migrated to persistent storage', () => {
  const catalog = [{ id: 'x-1', duration: 10 }]
  const sources = { 'x-1': { url: 'https://creator.example.com/video.mp4' } }
  assert.equal(mediaPlan(catalog, new Set(), sources, 'r2')[0].status, 'connected')
  assert.equal(mediaPlan(catalog, new Set(['x-1']), sources, 'r2')[0].status, 'ready')
  const stored = { 'x-1': { url: 'https://player.example.com/video.mp4', storage: 'r2' } }
  assert.equal(mediaPlan(catalog, new Set(['x-1']), stored, 'r2')[0].status, 'connected')
})

test('B2 requires verified cost caps and uses the dedicated regional storage endpoint', () => {
  const env = {
    B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
    B2_BUCKET: 'launch-media-test', B2_KEY_ID: 'test-id', B2_APPLICATION_KEY: 'test-key',
  }
  assert.throws(() => b2Configuration(env), /zero-dollar/)
  const config = b2Configuration({ ...env, B2_ZERO_CAPS_VERIFIED: '1' })
  assert.equal(config.region, 'us-west-004')
  assert.equal(config.publicUrl('clip.mp4'), 'https://s3.us-west-004.backblazeb2.com/launch-media-test/clip.mp4')
  assert.throws(() => b2Configuration({ ...env, B2_ZERO_CAPS_VERIFIED: '1', B2_ENDPOINT: 'https://example.org' }))
})
