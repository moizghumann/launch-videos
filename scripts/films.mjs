// Finds startup launches that went big on X, plus launches posted by startups and founders we follow.
import { execFile } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { ACTORS, startRun, waitForRun, dataset } from './apify.mjs'
import { addApproved, classify, loadCatalog } from './catalog.mjs'

const run = promisify(execFile)
const root = new URL('../', import.meta.url)
const queuePath = new URL('.review-queue.json', root)
const accountsPath = new URL('launch-accounts.json', root)
const foundersPath = new URL('.founders.json', root)
const catalogPath = new URL('live-videos.json', root)
// The review page never holds more than this many films.
const BATCH = 20

const announces = /\b(?:introducing|introduce|announcing|meet|(?:we|i)(?:[’']re| are|[’']m| am)? (?:just )?(?:launch(?:ing|ed)|releas(?:ing|ed)|introducing)|we(?:[’']ve)? (?:just )?raised|is (?:now )?(?:live|here)|coming out of stealth|spent (?:the )?(?:last|past)|co-?founder|now on the app store)\b/i
// Sports, music, games, politics, tokens, tutorials and routine updates also go viral.
const reject = /\b(?:giveaway|airdrop|presale|memecoin|nft|pump ?fun|holders?|roster|transfer window|album|remix|concert|tour dates|teaser out|season \d+|gameplay|esports|valorant|minecraft|deadlock|gundam|hololive|dlc|wishlist|congress|senator|minister|troops|israel|gaza|iran|ukraine|maga|trump|biden|podcast|episode|tutorial|here[’']?s how (?:to|i)|prompts?|skill\.md|\/[a-z-]+ skill|changelog|grant program|hackathon|webinar|comment ["“']|dm me|reply with|now supports?|new in\b|exploit|jailbreak)\b/i
// Established companies are covered by the daily catalog sync.
const established = /^(?:openai|openaidevs|chatgptapp|anthropicai|claudeai|claudedevs|google\w*|gemini\w*|geminiapp|notebooklm|microsoft\w*|windows|surface|apple|meta|aiatmeta|amazon|awscloud|nvidia\w*|tesla\w*|spacex\w*|starlink|xai|x|grok|bot|adobe|figma|canva|notionhq|spotify|netflix|samsung\w*|sony\w*|playstation|xbox|roblox|coinbase|binance|base|pumpfun|solana|stripe|shopify|salesforce|ibm|intel|amd|alibaba_\w+|tencent\w*|bytedance\w*)$/i
const ios = /\b(?:ios|iphone|ipad|app store|testflight)\b/i

const day = 86400000
const iso = time => new Date(time).toISOString().slice(0, 10)
const tail = ' filter:videos -filter:replies'

// One search returns 19 posts at most, so each week is searched on its own.
export function viralQueries(weeks) {
  const now = Date.now()
  return Array.from({ length: weeks }, (_, n) => ' since:' + iso(now - (n + 1) * 7 * day) + ' until:' + iso(now - n * 7 * day + (n ? 0 : day))).flatMap(week => [
    'introducing min_faves:800 lang:en' + tail + week,
    '("we\'re launching" OR "I\'m launching" OR "we raised" OR "we\'ve raised" OR "out of stealth" OR "my cofounder" OR "my co-founder") min_faves:600 lang:en' + tail + week,
  ])
}

export function accountQueries(handles, days) {
  const list = []
  let group = []
  const flush = () => { if (group.length) list.push('(' + group.map(handle => 'from:' + handle).join(' OR ') + ') min_faves:400' + tail + ' since:' + iso(Date.now() - days * day)); group = [] }
  for (const handle of handles) { group.push(handle); if (group.length === 14) flush() }
  flush()
  return list
}

// "Huge" means a million views, or far more views than a small account normally gets.
export function wentBig({ views, followers, followed }) {
  return views >= 1e6 || views >= 3e5 && (followers < 30000 || views >= followers * 10) || followed && views >= 1.5e5
}

function smallest(video) {
  const sizes = (video.variants ?? []).map(item => item.url ?? item).filter(url => /\.mp4/.test(url)).map(url => [Number(url.match(/\/(\d+)x\d+\//)?.[1] ?? 9999), url]).sort((a, b) => a[0] - b[0])
  return (sizes.find(size => size[0] >= 400) ?? sizes[0])?.[1] ?? video.bestVideoUrl
}

export function filmFrom(row, followed = false) {
  const video = row.media?.videos?.[0]
  const text = String(row.text ?? '').replace(/https?:\/\/\S+/g, '').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&').trim()
  const handle = row.authorUsername
  if (!row.tweetId || !video || row.isReply || row.isRetweet || !text || established.test(handle)) return null
  if (!(video.durationSeconds >= 15 && video.durationSeconds <= 240) || Math.max(video.width, video.height) < 1080) return null
  if (!announces.test(text.slice(0, 280)) || reject.test(text + ' ' + handle)) return null
  const views = row.viewsCount ?? 0
  const followers = row.author?.followersCount ?? 0
  // Accounts this large are brands, teams and celebrities unless we chose to follow them.
  if (!followed && followers > 400_000) return null
  if (!wentBig({ views, followers, followed })) return null
  const likesPerThousand = Number(((row.likesCount ?? 0) / Math.max(views, 1) * 1000).toFixed(1))
  // Reach beyond the account's own followers counts most; a very low like rate suggests paid views.
  const score = Math.log10(views) + Math.min(Math.log10(Math.max(views / Math.max(followers, 1000), 1)), 3) * 0.7 + Math.min(likesPerThousand, 8) / 8 - (likesPerThousand < 0.7 ? 1 : 0)
  const author = { name: row.authorName || handle, handle, avatarUrl: row.author?.profileImageUrl?.replace('_normal.', '_400x400.') ?? null }
  const { title, categories } = classify({ description: text, author }, true)
  return {
    previewUrl: smallest(video), score: Number(score.toFixed(2)), status: 'found', kind: followed ? 'profile' : 'viral', views, likes: row.likesCount, followers, likesPerThousand,
    record: {
      id: 'x-' + row.tweetId, source: 'x', sourceUrl: 'https://x.com/' + handle + '/status/' + row.tweetId,
      title, description: text, categories: ios.test(text) ? [...new Set([...categories, 'iOS'])] : categories, brands: [], author,
      posterUrl: video.thumbnailUrl, videoUrl: video.bestVideoUrl, duration: Math.round(video.durationSeconds), width: video.width, height: video.height,
      square: video.width === video.height, publishedAt: new Date(row.createdAt).toISOString(), classification: 'reviewed',
    },
  }
}

async function read(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (error) { if (error.code === 'ENOENT') return fallback; throw error }
}
export const loadReview = () => read(queuePath, [])
async function save(path, data) {
  const temporary = new URL(path.href + '.tmp')
  await writeFile(temporary, JSON.stringify(data, null, 2) + '\n')
  await rename(temporary, path)
}

async function pool(items, size, work) {
  const results = []
  let next = 0
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) { const index = next++; results[index] = await work(items[index]) } }))
  return results
}

// YC's public company pages link each founder's X profile. Pages are read once and remembered.
export async function founderHandles(months = 12) {
  const known = await read(foundersPath, {})
  const response = await fetch('https://yc-oss.github.io/api/companies/all.json', { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error('YC directory returned HTTP ' + response.status)
  const since = Date.now() / 1000 - months * 30 * 86400
  const companies = (await response.json()).filter(company => company.launched_at > since && company.slug)
  let done = 0
  await pool(companies.filter(company => !known[company.slug]), 4, async company => {
    try {
      const page = await fetch('https://www.ycombinator.com/companies/' + company.slug, { signal: AbortSignal.timeout(20_000) })
      if (!page.ok) return
      const handles = [...(await page.text()).matchAll(/(?:\/\/|www\.)(?:x|twitter)\.com\/(\w{2,15})\b/g)].map(match => match[1])
      known[company.slug] = [...new Set(handles)].filter(handle => !/^(?:ycombinator|intent|share|home|i|search)$/i.test(handle))
      if (++done % 50 === 0) await writeFile(foundersPath, JSON.stringify(known))
    } catch {}
  })
  await save(foundersPath, known)
  return [...new Set(companies.flatMap(company => known[company.slug] ?? []))]
}

// X stops answering when too many searches arrive together, so they go out seven at a time.
// It also drops whole groups without an error. Those cost nothing, so they are asked again later.
export async function search(texts, onRows = () => {}) {
  const rows = []
  let groups = []
  for (let i = 0; i < texts.length; i += 7) groups.push(texts.slice(i, i + 7))
  for (let round = 0; round < 4 && groups.length; round++) {
    if (round) await new Promise(resolve => setTimeout(resolve, 20_000))
    const dropped = []
    for (const searchQueries of groups) {
      let found = []
      try {
        const finished = await waitForRun((await startRun(ACTORS.lance, { searchQueries, sort: 'top', maxResults: 19 })).id)
        if (finished.status === 'SUCCEEDED') found = (await dataset(finished)).filter(row => row.tweetId)
      } catch (error) {
        // A lost connection should not throw away what earlier searches found. Spending limits still stop the run.
        if (!(error instanceof TypeError || error.name === 'TimeoutError')) throw error
        console.error('Connection problem: ' + error.message)
      }
      if (!found.length) dropped.push(searchQueries)
      rows.push(...found)
      onRows(rows)
    }
    groups = dropped
  }
  if (groups.length) console.error(groups.flat().length + ' searches got no answer from X. Run again later to fill them in.')
  return rows
}

// Counts sampled frames that show a person up close, using the Mac's own face detection.
export async function closeUps(film) {
  const binary = fileURLToPath(new URL('node_modules/.cache/faces', root))
  try { await access(binary) } catch {
    await mkdir(new URL('node_modules/.cache/', root), { recursive: true })
    await run('swiftc', ['-O', fileURLToPath(new URL('faces.swift', import.meta.url)), '-o', binary])
  }
  const folder = await mkdtemp(join(tmpdir(), 'film-'))
  try {
    const every = Math.max(film.record.duration / 10, 1)
    await run('ffmpeg', ['-v', 'error', '-i', film.previewUrl, '-vf', 'fps=1/' + every + ',scale=480:-2', '-frames:v', '10', join(folder, '%02d.jpg')], { timeout: 60_000 })
    const files = (await readdir(folder)).map(name => join(folder, name))
    const sizes = (await run(binary, files)).stdout.trim().split('\n').map(Number)
    return sizes.filter(size => size > 0.012).length / sizes.length
  } finally { await rm(folder, { recursive: true, force: true }) }
}

export async function discover({ weeks = 3, profiles = true } = {}) {
  const queue = await loadReview()
  const known = new Set([...queue.map(film => film.record.id), ...(await loadCatalog()).map(video => video.id)])
  const accounts = await read(accountsPath, [])
  const founders = profiles ? await founderHandles().catch(error => { console.error('Skipped founder profiles: ' + error.message); return [] }) : []
  const followed = profiles ? accountQueries([...new Set([...accounts, ...founders])], Math.max(weeks * 7, 30)) : []
  const viral = viralQueries(weeks)
  const byQuery = new Set(followed)
  const chosen = new Set(accounts.map(handle => handle.toLowerCase()))
  const rows = await search([...viral, ...followed])
  if (!rows.length) return console.error('X search returned no posts. This happens at times; run again later.')
  const fresh = []
  for (const row of rows) {
    const film = filmFrom(row, byQuery.has(row.inputValue) || chosen.has(row.authorUsername?.toLowerCase()))
    if (!film || known.has(film.record.id)) continue
    known.add(film.record.id)
    fresh.push(film)
  }
  await pool(fresh, 4, async film => {
    film.closeUps = await closeUps(film).catch(() => null)
    if (film.closeUps >= 0.3) film.record.categories.push('Founder-led')
  })
  const saved = [...queue, ...fresh].sort((a, b) => b.score - a.score)
  await save(queuePath, saved)
  console.log({ searches: viral.length + followed.length, posts: rows.length, launches: fresh.length, founderLed: fresh.filter(film => film.closeUps >= 0.3).length })
}

// The queue with these finds at the end, minus those that were already found, kept or dropped, or aren't from X.
export function withFinds(queue, catalog, records, kind) {
  const ids = new Set([...queue.map(film => film.record.id), ...catalog.map(video => video.id)])
  const posters = new Set([...queue.map(film => film.record.posterUrl), ...catalog.map(video => video.posterUrl)])
  const fresh = []
  for (const record of records) {
    if (record.source !== 'x' || ids.has(record.id) || posters.has(record.posterUrl)) continue
    ids.add(record.id)
    posters.add(record.posterUrl)
    fresh.push({ previewUrl: record.videoUrl ?? null, score: 0, status: 'found', kind, record })
  }
  return [...queue, ...fresh]
}

// For the scheduled sync and other searches: puts their finds up for review. The catalog isn't touched.
export async function suggest(records, kind) {
  const queue = await loadReview()
  const next = withFinds(queue, await loadCatalog(), records, kind)
  if (next.length > queue.length) await save(queuePath, next)
  return next.length - queue.length
}

// Moves films onto the review page: the ones named, or the highest scoring until the page is full.
export async function fill(ids = []) {
  const queue = await loadReview()
  let room = BATCH - queue.filter(film => film.status === 'pending').length
  for (const film of ids.length ? ids.map(id => queue.find(item => item.record.id === id)) : queue) {
    if (room > 0 && film?.status === 'found') { film.status = 'pending'; room-- }
  }
  await save(queuePath, queue)
  console.log('To review:', queue.filter(film => film.status === 'pending').length, '· waiting:', queue.filter(film => film.status === 'found').length)
}

export async function decide(id, status, founderLed) {
  const queue = await loadReview()
  const film = queue.find(item => item.record.id === id)
  if (!film) throw new Error('Unknown film: ' + id)
  if (typeof founderLed === 'boolean') film.record.categories = [...film.record.categories.filter(name => name !== 'Founder-led'), ...(founderLed ? ['Founder-led'] : [])]
  if (film.status === 'kept' && status !== 'kept') await save(catalogPath, (await loadCatalog()).filter(video => video.id !== id))
  if (status === 'kept') await addApproved([{ ...film.record, classification: 'reviewed' }])
  film.status = status
  await save(queuePath, queue)
  return film
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, ...rest] = process.argv.slice(2)
  if (command === 'show') await fill(rest)
  else { await discover({ weeks: command === 'deep' ? 52 : 3 }); await fill() }
}
