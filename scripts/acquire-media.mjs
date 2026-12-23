import { createHash } from 'node:crypto'
import { createWriteStream, createReadStream } from 'node:fs'
import { mkdir, readFile, readdir, stat, rename, unlink, writeFile, link } from 'node:fs/promises'
import { join } from 'node:path'
import { isIP } from 'node:net'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const exec = promisify(execFile)
const MAX_FILE = 100_000_000
const MAX_STAGED = 8_000_000_000
const RETRY_DELAY = 60 * 60 * 1000

class AcquisitionError extends Error {
  constructor(message, retryable = false) {
    super(message)
    this.retryable = retryable
  }
}

export function acquisitionUrl(value) {
  let url
  try { url = new URL(value) } catch { throw new AcquisitionError('Invalid direct file URL') }
  const denied = ['x.com', 'twitter.com', 'twimg.com', 'youtube.com', 'youtu.be', 'googlevideo.com', 'recent.design']
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !host.includes('.') || isIP(host) || host.endsWith('.local') || host.endsWith('.internal') ||
      denied.some(domain => host === domain || host.endsWith('.' + domain))) {
    throw new AcquisitionError('Use an independently accessible HTTPS creator download URL')
  }
  return url
}

export async function probeMedia(file, expected = {}) {
  let result
  try {
    const { stdout } = await exec(process.env.FFPROBE_PATH || 'ffprobe', [
      '-v', 'error', '-show_entries', 'format=format_name,duration,size:stream=codec_type,codec_name,width,height',
      '-of', 'json', file,
    ], { timeout: 30_000, maxBuffer: 64_000 })
    result = JSON.parse(stdout)
  } catch { throw new AcquisitionError('Invalid video or ffprobe unavailable') }
  const video = result.streams?.find(stream => stream.codec_type === 'video')
  const duration = Number(result.format?.duration)
  const bytes = Number(result.format?.size)
  if (!result.format?.format_name?.split(',').includes('mp4') || !video?.width || !video?.height ||
      !Number.isFinite(duration) || duration <= 0 || !Number.isSafeInteger(bytes) || bytes <= 0) throw new AcquisitionError('Invalid MP4 video stream')
  if (expected.duration && Math.abs(duration - expected.duration) > 1) throw new AcquisitionError('Video duration differs from catalog')
  if (expected.width && expected.height &&
      Math.abs((video.width / video.height) / (expected.width / expected.height) - 1) > 0.03) {
    throw new AcquisitionError('Video aspect ratio differs from catalog')
  }
  return { duration, width: video.width, height: video.height, codec: video.codec_name, bytes }
}

async function digest(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function fetchFile(url, path, fetchFileResponse) {
  const initial = acquisitionUrl(url)
  let current = initial
  for (let redirects = 0; redirects <= 4; redirects++) {
    let response
    try {
      response = await fetchFileResponse(current, { redirect: 'manual', signal: AbortSignal.timeout(60_000) })
    } catch { throw new AcquisitionError('Network failure', true) }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel()
      const next = acquisitionUrl(new URL(response.headers.get('location'), current))
      if (next.hostname !== initial.hostname) throw new AcquisitionError('Cross-host redirect requires a reviewed final URL')
      current = next
      continue
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new AcquisitionError('Download HTTP ' + response.status, response.status === 408 || response.status === 429 || response.status >= 500)
    }
    const type = response.headers.get('content-type')?.split(';')[0].toLowerCase()
    if (response.status !== 200 || !response.body || !['video/mp4', 'application/octet-stream', 'application/mp4'].includes(type)) {
      await response.body?.cancel()
      throw new AcquisitionError('Expected a complete MP4 response')
    }
    let size = 0
    const expectedSize = Number(response.headers.get('content-length'))
    if (expectedSize > MAX_FILE) {
      await response.body.cancel()
      throw new AcquisitionError('Download exceeds per-file limit')
    }
    const limiter = new Transform({
      transform(chunk, encoding, callback) {
        size += chunk.length
        callback(size > MAX_FILE ? new AcquisitionError('Download exceeds per-file limit') : null, chunk)
      },
    })
    try {
      await pipeline(Readable.fromWeb(response.body), limiter, createWriteStream(path, { flags: 'wx' }))
    } catch (error) {
      if (error instanceof AcquisitionError) throw error
      throw new AcquisitionError('Download interrupted', true)
    }
    if (!size) throw new AcquisitionError('Empty response')
    if (expectedSize > 0 && !response.headers.get('content-encoding') && size !== expectedSize) {
      throw new AcquisitionError('Incomplete download', true)
    }
    return
  }
  throw new AcquisitionError('Too many redirects')
}

async function saveState(directory, state) {
  const path = join(directory, '.acquisition-state.json')
  const temporary = path + '.tmp'
  await writeFile(temporary, JSON.stringify(state, null, 2) + '\n')
  await rename(temporary, path)
}

export async function acquireMedia({ directory, videos, fetchFileResponse = fetch, limit = 20 }) {
  await mkdir(directory, { recursive: true })
  const names = await readdir(directory)
  const catalog = new Map(videos.map(video => [video.id, video]))
  let state = {}
  try { state = JSON.parse(await readFile(join(directory, '.acquisition-state.json'), 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  let stagedBytes = 0
  for (const name of names.filter(name => name.endsWith('.mp4'))) {
    stagedBytes += (await stat(join(directory, name))).size
  }
  let processed = 0
  const results = []
  for (const name of names.filter(name => /^[-\w]+\.acquire\.json$/.test(name)).sort()) {
    const id = name.slice(0, -'.acquire.json'.length)
    const video = catalog.get(id)
    if (!video || processed >= limit) continue
    const file = join(directory, id + '.mp4')
    const temporary = file + '.part'
    let fingerprint
    try {
      const raw = await readFile(join(directory, name), 'utf8')
      fingerprint = createHash('sha256').update(raw).digest('hex')
      let request
      try { request = JSON.parse(raw) } catch { throw new AcquisitionError('Invalid acquisition manifest') }
      const previous = state[id]
      if (typeof request.downloadBasis !== 'string' || !request.downloadBasis.trim()) {
        throw new AcquisitionError('Specify the creator-provided or licensed download basis')
      }
      acquisitionUrl(request.url)
      try {
        const existing = await stat(file)
        if (existing.isFile()) {
          const metadata = await probeMedia(file, video)
          const sha256 = await digest(file)
          const retained = previous?.sha256 === sha256 ? previous : { origin: 'existing-file' }
          state[id] = { ...retained, status: 'staged', fingerprint: retained.fingerprint || fingerprint, sha256, ...metadata }
          results.push({ id, status: 'staged', reused: true })
          continue
        }
      } catch (error) { if (error.code !== 'ENOENT') throw error }
      if (previous?.fingerprint === fingerprint &&
          (previous.status === 'blocked' || (previous.status === 'retry' && Date.now() < previous.retryAfter))) {
        results.push({ id, status: previous.status, reason: previous.reason })
        continue
      }
      if (stagedBytes >= MAX_STAGED) break
      processed++
      await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
      await fetchFile(request.url, temporary, fetchFileResponse)
      const metadata = await probeMedia(temporary, video)
      const sha256 = await digest(temporary)
      if (stagedBytes + metadata.bytes > MAX_STAGED) throw new AcquisitionError('Staging storage limit reached')
      const duplicate = Object.entries(state).find(([otherId, entry]) =>
        otherId !== id && catalog.has(otherId) && entry.status === 'staged' && entry.sha256 === sha256)
      if (duplicate) {
        const duplicateFile = join(directory, duplicate[0] + '.mp4')
        const duplicateHash = await digest(duplicateFile).catch(() => null)
        if (duplicateHash === sha256) await link(duplicateFile, file)
        else await rename(temporary, file)
      } else await rename(temporary, file)
      stagedBytes += metadata.bytes
      state[id] = { status: 'staged', origin: 'download', fingerprint, sha256, ...metadata, sourceUrl: request.sourceUrl || request.url, downloadBasis: request.downloadBasis }
      results.push({ id, status: 'staged', ...metadata })
    } catch (error) {
      const retryable = error.retryable === true
      const reason = error instanceof AcquisitionError ? error.message : 'Local acquisition error'
      state[id] = { status: retryable ? 'retry' : 'blocked', fingerprint, reason,
        ...(retryable ? { retryAfter: Date.now() + RETRY_DELAY } : {}) }
      results.push({ id, status: state[id].status, reason })
    } finally {
      await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error })
      await saveState(directory, state)
    }
  }
  return results
}
