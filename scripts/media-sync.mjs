import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdir, open, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { createReadStream, existsSync, realpathSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { loadCatalog } from './catalog.mjs'
import { acquireMedia, probeMedia } from './acquire-media.mjs'

export const MAX_STORAGE = 8_000_000_000
const MAX_FILE = 100_000_000
const root = fileURLToPath(new URL('../', import.meta.url))
const inbox = join(root, 'media-inbox')
const registry = join(root, 'playback-sources.json')

export function mediaPlan(catalog, approved, sources = {}, target = 'local') {
  return catalog.map(video => {
    const source = sources[video.id]
    const stored = source?.storage || (source?.url?.startsWith('/media/') ? 'local' : null)
    const needsStorage = approved.has(video.id) && stored !== target && stored !== 'r2'
    return {
      id: video.id,
      status: source && !needsStorage ? 'connected' : approved.has(video.id) ? 'ready' : 'awaiting-source',
      estimatedBytes: Math.ceil((video.duration || 0) * 1_200_000 / 8),
    }
  })
}

async function localStorage() {
  const directory = join(root, 'public/media')
  await mkdir(directory, { recursive: true })
  const sizes = new Map()
  for (const name of await readdir(directory)) {
    const info = await stat(join(directory, name))
    if (info.isFile()) sizes.set(name, info.size)
  }
  return {
    sizes,
    url: key => '/media/' + key,
    put: (key, file) => rename(file, join(directory, key)),
  }
}

async function r2Storage() {
  const { R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PLAYER_URL } = process.env
  if (![R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PLAYER_URL].every(Boolean)) {
    throw new Error('R2 storage requires a dedicated private bucket, credentials and a free Worker URL.')
  }
  const endpoint = new URL(R2_PLAYER_URL)
  if (endpoint.protocol !== 'https:' || endpoint.pathname !== '/' || endpoint.search || endpoint.hash || endpoint.username || endpoint.password || !endpoint.hostname.endsWith('.workers.dev')) throw new Error('Use the dedicated HTTPS workers.dev playback endpoint.')
  if (!/^[a-f0-9]{32}$/i.test(R2_ACCOUNT_ID)) throw new Error('Invalid Cloudflare account ID.')
  const { S3Client, ListObjectsV2Command, PutObjectCommand } = await import('@aws-sdk/client-s3')
  const client = new S3Client({ region: 'auto', endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }, maxAttempts: 1, requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' })
  const sizes = new Map()
  let token
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: R2_BUCKET, ContinuationToken: token }))
    for (const object of page.Contents ?? []) sizes.set(object.Key, object.Size)
    token = page.NextContinuationToken
  } while (token)
  return {
    sizes,
    url: key => new URL(key, endpoint).href,
    put: (key, file, size) => client.send(new PutObjectCommand({ Bucket: R2_BUCKET, Key: key, Body: createReadStream(file), ContentType: 'video/mp4', ContentLength: size, IfNoneMatch: '*' })),
  }
}

export async function syncMedia({ audit = false } = {}) {
  if (audit) return runMedia(true)
  const lockPath = join(root, '.media-sync.lock')
  let lock
  try { lock = await open(lockPath, 'wx') }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    const owner = Number(await readFile(lockPath, 'utf8'))
    if (!Number.isInteger(owner) || owner <= 0) throw new Error('Unrecognized media sync lock.')
    try { process.kill(owner, 0); throw new Error('Media sync is already running.') }
    catch (err) { if (err.code !== 'ESRCH') throw err }
    await unlink(lockPath)
    lock = await open(lockPath, 'wx')
  }
  await lock.writeFile(String(process.pid))
  try { await runMedia(false) } finally { await lock.close(); await unlink(lockPath) }
}

async function runMedia(audit) {
  const catalog = await loadCatalog()
  const sources = JSON.parse(await readFile(registry, 'utf8'))
  await mkdir(inbox, { recursive: true })
  if (!audit) {
    const acquired = await acquireMedia({ directory: inbox, videos: catalog })
    if (acquired.length) console.log('Media acquisition:', acquired)
  }
  const approvals = new Map()
  const files = await readdir(inbox)
  for (const name of files) {
    if (!/^[-\w]+\.json$/.test(name)) continue
    const approval = JSON.parse(await readFile(join(inbox, name), 'utf8'))
    const id = name.slice(0, -5)
    if (typeof approval.attribution === 'string' && approval.attribution.trim() && approval.authorized === true) approvals.set(id, approval)
  }
  const target = process.env.MEDIA_STORAGE === 'r2' ? 'r2' : 'local'
  const plan = mediaPlan(catalog, approvals, sources, target)
  const staged = catalog.filter(video => files.includes(video.id + '.mp4'))
  console.log('Media audit:', { catalog: plan.length, staged: staged.length, stagedAwaitingApproval: staged.filter(video => !approvals.has(video.id)).length, connected: plan.filter(v => v.status === 'connected').length, ready: plan.filter(v => v.status === 'ready').length, awaitingSource: plan.filter(v => v.status === 'awaiting-source').length, estimatedBytes: plan.reduce((sum, video) => sum + video.estimatedBytes, 0) })
  if (audit || !plan.some(v => v.status === 'ready')) return
  const storage = process.env.MEDIA_STORAGE === 'r2' ? await r2Storage() : await localStorage()
  let used = [...storage.sizes.values()].reduce((sum, size) => sum + size, 0)
  for (const video of plan.filter(v => v.status === 'ready')) {
    const input = join(inbox, video.id + '.mp4')
    const output = join(inbox, '.' + video.id + '.encoded.mp4')
    try {
      const info = await stat(input)
      if (!info.isFile()) continue
      await probeMedia(input, catalog.find(item => item.id === video.id))
      const encoded = spawnSync(process.env.FFMPEG_PATH || (existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg'), ['-nostdin', '-xerror', '-y', '-i', input, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2", '-c:v', 'libx264', '-preset', 'fast', '-crf', '24', '-maxrate', '1100k', '-bufsize', '2200k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', output], { stdio: 'ignore', timeout: 600_000 })
      if (encoded.error || encoded.status !== 0) throw new Error('FFmpeg failed or is unavailable')
      const { size } = await stat(output)
      if (size <= 0 || size >= MAX_FILE) throw new Error('Encoded file exceeds per-video limit')
      await probeMedia(output, catalog.find(item => item.id === video.id))
      const hash = createHash('sha256').update(await readFile(output)).digest('hex')
      const key = `${video.id}-${hash.slice(0, 24)}.mp4`
      if (!storage.sizes.has(key)) {
        if (used + size > MAX_STORAGE) { console.log('Media storage cap reached; remaining videos deferred.'); break }
        await storage.put(key, output, size)
        storage.sizes.set(key, size)
        used += size
      }
      const approval = approvals.get(video.id)
      const sourceUrl = approval.sourceUrl || sources[video.id]?.sourceUrl
      sources[video.id] = { url: storage.url(key), storage: target, attribution: approval.attribution, ...(sourceUrl ? { sourceUrl } : {}) }
      const temp = registry + '.tmp'
      await writeFile(temp, JSON.stringify(sources, null, 2) + '\n')
      await rename(temp, registry)
      console.log('Native media connected:', video.id)
    } catch (error) {
      console.log('Media deferred:', video.id, error.code === 'ENOENT' ? 'file unavailable' : error.message)
    } finally {
      await unlink(output).catch(error => { if (error.code !== 'ENOENT') throw error })
    }
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await syncMedia({ audit: process.argv.includes('--audit') })
