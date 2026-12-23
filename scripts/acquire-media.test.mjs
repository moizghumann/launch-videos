import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, stat, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireMedia, acquisitionUrl } from './acquire-media.mjs'

test('acquisition declines known platform delivery endpoints and local addresses', () => {
  for (const url of [
    'https://video.twimg.com/a.mp4',
    'https://cdn.recent.design/a.mp4',
    'https://googlevideo.com/a.mp4',
    'https://127.0.0.1/a.mp4',
    'http://example.com/a.mp4',
  ]) assert.throws(() => acquisitionUrl(url))
  assert.equal(acquisitionUrl('https://creator.example.com/a.mp4').hostname, 'creator.example.com')
})

test('403 remains blocked while transient failures are deferred and the batch continues', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'acquisition-test-'))
  try {
    const videos = [{ id: 'x-1' }, { id: 'x-2' }, { id: 'x-3' }]
    for (const { id } of videos.slice(0, 2)) {
      await writeFile(join(directory, id + '.acquire.json'), JSON.stringify({
        url: 'https://creator.example.com/' + id + '.mp4', downloadBasis: 'Explicit download',
      }))
    }
    await writeFile(join(directory, 'x-3.acquire.json'), '{ invalid')
    let calls = 0
    const fetchFileResponse = async url => {
      calls++
      return new Response('', { status: url.pathname.includes('x-1') ? 403 : 503 })
    }
    const first = await acquireMedia({ directory, videos, fetchFileResponse })
    assert.deepEqual(first.map(row => row.status), ['blocked', 'retry', 'blocked'])
    assert.equal(calls, 2)
    const state = JSON.parse(await readFile(join(directory, '.acquisition-state.json'), 'utf8'))
    assert.equal(state['x-1'].reason, 'Download HTTP 403')
    assert(state['x-2'].retryAfter > Date.now())
    await acquireMedia({ directory, videos, fetchFileResponse })
    assert.equal(calls, 2)
    await assert.rejects(stat(join(directory, 'x-1.mp4')), { code: 'ENOENT' })
  } finally { await rm(directory, { recursive: true, force: true }) }
})
