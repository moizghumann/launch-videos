// Finds launch films that startups host on their own sites. See docs/superpowers/specs.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { handles as largeAccounts } from './sources.mjs'
import { classify, loadCatalog, mergeCatalog } from './catalog.mjs'
import { ACTORS, startRun, waitForRun, dataset } from './apify.mjs'

const run = promisify(execFile)
const root = new URL('../', import.meta.url)
const queuePath = new URL('.startup-queue.json', root)
const posters = new URL('public/posters/', root)
const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg'
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe'
const MAX_FOLLOWERS = 100_000
const MAX_BYTES = 80_000_000
const large = new Set([...largeAccounts, 'build', 'xai', 'grok', 'apple', 'meta', 'amazon', 'samsung', 'tesla', 'claudeai', 'chatgptapp', 'geminiapp', 'cursor'].map(h => h.toLowerCase()))
const platforms = /(^|\.)(twimg\.com|x\.com|twitter\.com|t\.co|youtube\.com|youtu\.be|googlevideo\.com|vimeo\.com|loom\.com|tiktok\.com|instagram\.com|facebook\.com|linkedin\.com|github\.com|producthunt\.com|ycombinator\.com|apple\.com|google\.com|discord\.gg|discord\.com|npmjs\.com|huggingface\.co|arxiv\.org|substack\.com|medium\.com|notion\.site|calendly\.com)$/i
const unwanted = /(loop|testimonial|review|customer|case-?stud|tutorial|walkthrough|webinar|podcast|interview|background|\bbg\b|ambient|preview|thumb)/i
const launchWords = /(launch|film|trailer|reveal|announce|intro|manifesto|teaser)/i

export function publicUrl(value, base) {
  try {
    const url = new URL(value, base)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null
    if (!url.hostname.includes('.') || /^[\d.]+$|^\[|\.(local|internal|localhost|test)$/i.test(url.hostname)) return null
    return url
  } catch { return null }
}

export function pageMedia(html, pageUrl) {
  const text = html.replaceAll('\\u002F', '/').replaceAll('\\/', '/').replaceAll('&amp;', '&')
  const found = new Set()
  for (const [raw] of text.matchAll(/(?:https?:\/\/|\/)[^\s"'<>\\()]+?\.(?:mp4|webm)(?![\w])(?:\?[^\s"'<>\\)]*)?/gi)) {
    const url = publicUrl(raw, pageUrl)
    if (url && !platforms.test(url.hostname)) found.add(url.href)
  }
  return [...found]
}

export function isLaunchFilm(url, probe) {
  return probe.audio && probe.duration >= 15 && probe.duration <= 240 &&
    Math.max(probe.width, probe.height) >= 720 && (probe.bytes ?? 0) <= MAX_BYTES &&
    !unwanted.test(decodeURIComponent(new URL(url).pathname))
}

export function filmScore(url, probe, post) {
  let score = launchWords.test(new URL(url).pathname) ? 4 : 0
  if (probe.duration >= 25 && probe.duration <= 150) score += 2
  if (probe.width >= 1920) score += 1
  if (post) score += 5 + Math.log10(Math.max(post.views, 1)) + Math.min(Math.log10(Math.max(post.ratio, 1)) * 2, 6)
  return Number(score.toFixed(2))
}

export function breakout(row) {
  const video = row.media?.videos?.[0]
  const followers = row.author?.followersCount
  if (!row.success || !video || !Number.isFinite(followers) || followers > MAX_FOLLOWERS) return null
  if (large.has(String(row.authorUsername).toLowerCase())) return null
  const views = row.viewsCount ?? 0
  return { id: row.tweetId, url: row.url, handle: row.authorUsername, text: row.text ?? '', views, likes: row.likesCount ?? 0, followers,
    ratio: Math.round(views / Math.max(followers, 1000)), date: row.createdAt,
    duration: video.durationSeconds, width: video.width, height: video.height }
}

export function startupSite(row, directory) {
  const links = [row.urls ?? []].flat().map(item => publicUrl(typeof item === 'string' ? item.replace(/^http:/, 'https:') : item?.expandedUrl ?? item?.url))
    .filter(url => url && !platforms.test(url.hostname))
  if (links.length) return [...new Set(links.flatMap(url => [url.href, url.origin + '/']))]
  // Try the longest name before "(YC F26)" first, so "Introducing Spine (YC F26)" resolves to Spine.
  const words = row.text?.match(/((?:@?[\w.-]+ ){0,2}@?[\w.-]+)\s*\(YC [A-Z]\d\d\)/)?.[1]?.toLowerCase().replaceAll('@', '').split(' ') ?? []
  const names = words.map((_, index) => words.slice(index).join(' '))
  const company = names.map(name => directory.find(c => c.name.toLowerCase() === name)).find(Boolean)
  const site = company && publicUrl(company.website)
  return site ? [site.href] : []
}

// Many posts omit the link. A guessed site is only ever used when its film matches the post.
export function likelySites(row) {
  const introduced = row.text?.match(/(?:introducing|launching|announcing|meet)\s*:?\s+(?:the\s+)?@?([A-Za-z][\w-]{2,24})/i)?.[1]
  const mentioned = (row.mentions ?? []).map(m => typeof m === 'string' ? m : m?.username).slice(0, 2)
  const common = new Set(['the', 'our', 'today', 'with', 'this', 'your', 'first', 'new', 'live', 'something', 'world'])
  const names = [introduced, row.authorUsername, ...mentioned].filter(Boolean)
    .map(name => name.toLowerCase().replace(/(dotdev|_?ai|_?hq|labs|_?app|_)$/, '').replaceAll('_', ''))
    .filter(name => name.length > 2 && !common.has(name) && !large.has(name))
  return [...new Set(names)].flatMap(name => ['.com', '.ai', '.dev', '.app', '.co'].map(tld => 'https://' + name + tld + '/'))
}

export function matchesPost(probe, post) {
  return Math.abs(probe.duration - post.duration) <= 1.5 &&
    Math.abs((probe.width / probe.height) / (post.width / post.height) - 1) < 0.05
}

export function toRecord(item) {
  const slug = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const author = { name: item.name, handle: item.post?.handle ?? slug }
  const description = (item.about || item.post?.text || item.name + ' launch film.').replace(/https:\/\/t\.co\/\S+/g, '').trim()
  const { categories } = classify({ description, author }, true)
  const { width, height, duration } = item.probe
  return {
    id: 'creator-' + slug + '-launch', source: 'creator', startup: true,
    sourceUrl: item.site, ...(item.post ? { launchPostUrl: item.post.url } : {}),
    title: item.name, description, categories, brands: [], author,
    videoUrl: item.url, duration: Math.round(duration), width, height, square: width === height,
    publishedAt: new Date(item.date).toISOString(), classification: 'reviewed',
  }
}

async function pool(items, size, work) {
  const results = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      try { results[index] = await work(items[index]) } catch { results[index] = null }
    }
  }))
  return results.filter(Boolean)
}

async function fetchPage(value) {
  let url = publicUrl(value)
  for (let hop = 0; url && hop < 5; hop++) {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; launch-catalog/1.0)' } })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      url = publicUrl(response.headers.get('location'), url)
      continue
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) { await response.body?.cancel(); return null }
    const chunks = []
    let bytes = 0
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > 6_000_000) break
      chunks.push(chunk)
    }
    return { url: url.href, html: Buffer.concat(chunks).toString('utf8') }
  }
  return null
}

async function probeFilm(url) {
  const { stdout } = await run(FFPROBE, ['-v', 'error', '-protocol_whitelist', 'https,tls,tcp', '-rw_timeout', '10000000',
    '-show_entries', 'format=duration,size:stream=codec_type,width,height', '-of', 'json', url], { timeout: 20_000 })
  const data = JSON.parse(stdout)
  const video = data.streams?.find(s => s.codec_type === 'video')
  if (!video) return null
  return { duration: Number(data.format.duration), bytes: Number(data.format.size) || 0, width: video.width, height: video.height, audio: data.streams.some(s => s.codec_type === 'audio') }
}

async function ycStartups(months) {
  const response = await fetch('https://yc-oss.github.io/api/companies/all.json', { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error('YC directory HTTP ' + response.status)
  const since = Date.now() / 1000 - months * 30 * 86400
  return (await response.json()).filter(c => c.website && c.status === 'Active' && c.launched_at > since)
    .map(c => ({ name: c.name, about: c.one_liner, website: c.website, date: c.launched_at * 1000 }))
}

async function launchHN(days) {
  const since = Math.floor(Date.now() / 1000) - days * 86400
  const response = await fetch('https://hn.algolia.com/api/v1/search_by_date?query=%22Launch%20HN%22&tags=story&hitsPerPage=200&numericFilters=created_at_i%3E' + since, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error('Hacker News HTTP ' + response.status)
  return (await response.json()).hits.flatMap(hit => {
    const [, name, about] = hit.title.match(/^Launch HN: (.+?)(?: \(YC \w+\))? [–-] (.+)$/) ?? []
    const link = [hit.url, ...((hit.story_text ?? '').replaceAll('&#x2F;', '/').match(/https:\/\/[^\s"<>)]+/g) ?? [])].map(u => u && publicUrl(u)).find(u => u && !platforms.test(u.hostname))
    return name && link ? [{ name, about, website: link.origin, date: hit.created_at }] : []
  })
}

export function startupQueries(since) {
  const suffix = ' filter:videos lang:en -filter:replies since:' + since
  return [
    '(introducing OR "today we\'re launching") ("YC" OR "Y Combinator")' + ' min_faves:200' + suffix,
    '(introducing OR launching OR announcing) ("we raised" OR "just raised" OR "backed by")' + ' min_faves:300' + suffix,
    '("excited to launch" OR "we\'re launching" OR "launching today") -crypto -token' + ' min_faves:400' + suffix,
    '("launch video" OR "launch film") (our OR we)' + ' min_faves:300' + suffix,
    '"introducing" ("the first" OR "world\'s first")' + ' min_faves:500' + suffix,
    '"introducing" (robot OR hardware OR wearable OR device)' + ' min_faves:400' + suffix,
    '("left my job" OR "quit my job" OR cofounder) (introducing OR launching)' + ' min_faves:300' + suffix,
    '"introducing" (agent OR agents OR AI) startup' + ' min_faves:400' + suffix,
  ]
}

async function xBreakouts(days, savedRun) {
  const unique = rows => [...new Map(rows.filter(breakout).map(row => [row.tweetId, row])).values()]
  if (savedRun) return unique(await dataset(await waitForRun(savedRun)))
  const day = offset => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10)
  const started = await startRun(ACTORS.lance, { searchQueries: startupQueries(day(days)), sort: 'top', maxResults: 19 })
  const rows = await dataset(await waitForRun(started.id))
  if (!rows.some(row => row.tweetId)) console.error('X search returned no posts for any query. This happens at times; run again later.')
  return unique(rows)
}

// Opens each film in Chrome from a local page, exactly as the catalog plays it.
async function playsInBrowser(items) {
  const { chromium } = await import('playwright-core')
  const server = createServer((_, res) => res.end('<!doctype html><video muted playsinline></video>'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    return await pool(items, 5, async item => {
      const page = await browser.newPage()
      try {
        await page.goto('http://127.0.0.1:' + server.address().port)
        await page.evaluate(url => { const v = document.querySelector('video'); v.src = url; v.play().catch(() => {}) }, item.url)
        await page.waitForFunction(() => document.querySelector('video').currentTime > 0.3 && document.querySelector('video').videoWidth > 0, {}, { timeout: 15_000 })
        return item
      } catch { return null } finally { await page.close() }
    })
  } finally { await browser.close(); server.close() }
}

// Reads the page after its scripts run, for sites that add their film in the browser.
async function renderedMedia(browser, url) {
  const page = await browser.newPage()
  const requested = new Set()
  page.on('request', request => { if (/\.(mp4|webm)(\?|$)/i.test(request.url())) requested.add(request.url()) })
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 12_000 })
    await page.waitForTimeout(2500)
    const html = await page.content()
    return pageMedia(html + [...requested].map(u => ' "' + u + '" ').join(''), page.url())
  } catch { return [] } finally { await page.close() }
}

async function savePoster(item, id) {
  await mkdir(posters, { recursive: true })
  await run(FFMPEG, ['-v', 'error', '-y', '-protocol_whitelist', 'file,https,tls,tcp', '-ss', String(item.probe.duration * 0.3), '-i', item.url,
    '-frames:v', '1', '-vf', 'scale=960:-2', '-q:v', '3', new URL(id + '.jpg', posters).pathname], { timeout: 40_000 })
}

async function loadQueue() {
  try { return JSON.parse(await readFile(queuePath, 'utf8')) } catch (error) { if (error.code === 'ENOENT') return []; throw error }
}
async function saveQueue(queue) {
  const temporary = new URL(queuePath.href + '.tmp')
  await writeFile(temporary, JSON.stringify(queue, null, 2) + '\n')
  await rename(temporary, queuePath)
}

export async function discoverStartups({ months = 15, days = 90, limit = 120, xRun, xOnly = false, x = Boolean(process.env.APIFY_TOKEN) } = {}) {
  const defer = label => error => { console.error(label, 'deferred:', error.message); return [] }
  const wantX = x || xRun
  const [yc, hn, rows] = await Promise.all([
    ycStartups(months).catch(defer('YC directory')), launchHN(days).catch(defer('Launch HN')),
    wantX ? xBreakouts(days, xRun).catch(defer('X search')) : [],
  ])
  const targets = new Map()
  const add = (site, data) => {
    const url = publicUrl(site)
    if (!url || platforms.test(url.hostname)) return
    const key = url.hostname.replace(/^www\./, '')
    const current = targets.get(key) ?? { pages: new Set(), posts: [] }
    current.pages.add(url.href)
    if (data.post) current.posts.push(data.post)
    current.guessed = Boolean(data.guessed) && current.guessed !== false
    targets.set(key, { ...data, ...current, name: current.name ?? data.name, about: current.about ?? data.about, date: current.date ?? data.date })
  }
  if (!xOnly) for (const company of [...yc, ...hn]) add(company.website, company)
  for (const row of rows) {
    const post = breakout(row)
    const sites = startupSite(row, yc)
    for (const site of sites) add(site, { post, date: post.date })
    if (!sites.length) for (const site of likelySites(row)) add(site, { post, date: post.date, guessed: true })
  }
  const queue = await loadQueue()
  const known = new Set([...(await loadCatalog()).map(v => v.videoUrl), ...queue.map(v => v.url)])
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({ channel: 'chrome' })
  const rendering = []
  // At most four pages render at once.
  const render = async url => {
    while (rendering.length >= 4) await Promise.race(rendering)
    const task = renderedMedia(browser, url).finally(() => rendering.splice(rendering.indexOf(task), 1))
    rendering.push(task)
    return task
  }
  const films = await pool([...targets.values()], 40, async target => {
    const urls = new Map()
    let site
    for (const page of target.pages) {
      const result = await fetchPage(page).catch(() => null)
      if (!result) continue
      site ??= result.url
      const media = pageMedia(result.html, result.url)
      if (target.posts.length) media.push(...await render(result.url))
      for (const url of media) if (!urls.has(url) && !unwanted.test(new URL(url).pathname)) urls.set(url, result.url)
    }
    const options = await pool([...urls].slice(0, target.posts.length ? 45 : 10), 3, async ([url, page]) => {
      const probe = await probeFilm(url)
      if (!probe || !isLaunchFilm(url, probe)) return null
      const post = target.posts.find(p => matchesPost(probe, p))
      if (target.guessed && !post) return null
      return { url, page, probe, post, score: filmScore(url, probe, post) }
    })
    const best = options.sort((a, b) => b.score - a.score)[0]
    if (!best || known.has(best.url)) return null
    const host = new URL(site).hostname.replace(/^www\./, '')
    return { ...best, site: best.page, name: target.name ?? host.split('.')[0], about: target.about, date: best.post?.date ?? target.date }
  })
  await browser.close()
  const top = films.sort((a, b) => b.score - a.score).slice(0, limit)
  const playable = await playsInBrowser(top)
  const added = await pool(playable, 5, async item => {
    const record = toRecord(item)
    try { await savePoster(item, record.id) }
    catch (error) { console.error('Poster failed:', record.id, error.message.split('\n').slice(0, 3).join(' ')); return null }
    return { ...item, id: record.id, status: 'pending' }
  })
  await saveQueue([...queue, ...added].sort((a, b) => b.score - a.score))
  console.log({ startups: targets.size, xBreakouts: rows.length, films: films.length, checked: top.length, playable: playable.length, queued: added.length, matchedToX: added.filter(i => i.post).length })
  return added
}

export async function approveStartups(ids) {
  const queue = await loadQueue()
  const chosen = queue.filter(item => ids.includes(item.id) && item.status === 'pending')
  await mergeCatalog(chosen.map(item => {
    const record = toRecord(item)
    return { ...record, posterUrl: '/posters/' + record.id + '.jpg' }
  }))
  for (const item of chosen) item.status = 'approved'
  await saveQueue(queue)
  console.log('Approved', chosen.length, 'of', ids.length)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [command, ...ids] = process.argv.slice(2)
  if (command === 'approve') await approveStartups(ids)
  else if (command === 'list') for (const i of (await loadQueue()).filter(i => i.status === 'pending')) console.log(i.score, i.id, Math.round(i.probe.duration) + 's', i.post ? i.post.views + ' views' : '', i.url)
  else await discoverStartups({ xOnly: command === 'x', xRun: command === 'x' ? ids[0] : undefined })
}
