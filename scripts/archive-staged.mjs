import { readFile, stat, writeFile, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { api, budget } from './apify.mjs'
import { loadCatalog } from './catalog.mjs'
import { probeMedia } from './acquire-media.mjs'

const inbox = new URL('../media-inbox/', import.meta.url)
const STORE_NAME = 'launch-videos-private-originals'
const MAX_ARCHIVE_BYTES = 2_000_000_000
const MAX_FILE_BYTES = 100_000_000

export async function restrictedStore(name = STORE_NAME) {
  const store = await api('key-value-stores?name=' + encodeURIComponent(name), { method: 'POST' })
  const result = store.generalAccess === 'RESTRICTED' ? store :
    await api('key-value-stores/' + store.id, { method: 'PUT', body: { generalAccess: 'RESTRICTED' } })
  if (result.generalAccess !== 'RESTRICTED') throw new Error('Cannot verify private cloud storage.')
  return result
}

export async function listKeys(id) {
  const keys = new Map()
  let start
  do {
    const query = new URLSearchParams({ limit: '1000' })
    if (start) query.set('exclusiveStartKey', start)
    const page = await api('key-value-stores/' + id + '/keys?' + query)
    for (const item of page.items ?? []) keys.set(item.key, item.size)
    start = page.isTruncated ? page.nextExclusiveStartKey : null
    if (page.isTruncated && !start) throw new Error('Incomplete archive key listing.')
  } while (start)
  return keys
}

export async function record(id, key, options = {}) {
  const response = await fetch('https://api.apify.com/v2/key-value-stores/' + id + '/records/' + encodeURIComponent(key), {
    ...options,
    headers: { Authorization: 'Bearer ' + process.env.APIFY_TOKEN, ...options.headers },
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('Archive record HTTP ' + response.status)
  }
  return response
}

export async function archiveStaged() {
  const allowance = await budget()
  if (allowance.remaining < 1) throw new Error('Free-credit reserve is too low for private archival.')
  let staged
  try { staged = JSON.parse(await readFile(new URL('.acquisition-state.json', inbox), 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return []; throw error }
  const videos = (await loadCatalog()).filter(video => video.source === 'x' && staged[video.id]?.status === 'staged')
  if (!videos.length) return []
  const verifiedPath = new URL('.cloud-archive-state.json', inbox)
  let verified = {}
  try { verified = JSON.parse(await readFile(verifiedPath, 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  const store = await restrictedStore()
  const keys = await listKeys(store.id)
  let used = [...keys.values()].reduce((sum, size) => sum + size, 0)
  const results = []
  for (const video of videos) {
    const file = new URL(video.id + '.mp4', inbox)
    try {
      const info = await stat(file)
      if (info.size > MAX_FILE_BYTES) throw new Error('File exceeds archive limit.')
      const bytes = await readFile(file)
      const hash = createHash('sha256').update(bytes).digest('hex')
      if (hash !== staged[video.id].sha256) throw new Error('Staged file changed after validation.')
      const key = video.id + '-' + hash.slice(0, 24) + '.mp4'
      const exists = keys.has(key)
      if (exists && keys.get(key) !== info.size) throw new Error('Existing archive object has unexpected size.')
      if (exists && verified[key] === hash) {
        results.push({ id: video.id, status: 'archived', reused: true })
        continue
      }
      if (!exists) {
        if (used + info.size > MAX_ARCHIVE_BYTES) throw new Error('Private archive capacity reached.')
        await probeMedia(fileURLToPath(file), video)
        const upload = await record(store.id, key, {
          method: 'PUT', body: bytes, headers: { 'Content-Type': 'video/mp4' },
        })
        await upload.body?.cancel()
        keys.set(key, info.size)
        used += info.size
      }
      const remote = await record(store.id, key)
      const downloaded = Buffer.from(await remote.arrayBuffer())
      if (downloaded.length !== info.size || createHash('sha256').update(downloaded).digest('hex') !== hash) {
        throw new Error('Cloud archive hash verification failed.')
      }
      verified[key] = hash
      const temporary = new URL(verifiedPath.href + '.tmp')
      await writeFile(temporary, JSON.stringify(verified, null, 2) + '\n')
      await rename(temporary, verifiedPath)
      results.push({ id: video.id, status: 'archived', bytes: info.size, verified: true })
    } catch (error) {
      results.push({ id: video.id, status: 'deferred', reason: error.message })
    }
    console.log('Private archive record:', results.at(-1))
  }
  console.log('Private cloud archive:', { count: keys.size, bytes: used, results })
  return results
}


if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await archiveStaged()
