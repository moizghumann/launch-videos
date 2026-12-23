import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { parse } from 'parse5'
import { chromium } from 'playwright-core'
import { creatorLinks, creatorUrl } from './creator-links.mjs'
import { loadCatalog } from './catalog.mjs'
import { nativePlaybackSource } from './playback-source.mjs'
import { discoverCreatorPages } from './creator-discovery.mjs'

const root = new URL('../', import.meta.url)
const registry = new URL('creator-playback-sources.json', root)
const attemptsPath = new URL('.creator-source-attempts.json', root)
const inbox = new URL('media-inbox/', root)

async function readJson(path) {
  try { return JSON.parse(await readFile(path, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return {}; throw error }
}

async function saveJson(path, data) {
  const temp = new URL(path.href + '.' + process.pid + '.tmp')
  await writeFile(temp, JSON.stringify(data, null, 2) + '\n')
  await rename(temp, path)
}

export function pageVideos(html, pageUrl, handle) {
  const found = new Set()
  const headings = []
  const content = node => node.value ?? (node.childNodes ?? []).map(content).join(' ')
  function visit(node, inVideo = false) {
    if (['title', 'h1', 'h2'].includes(node.nodeName)) headings.push(content(node))
    const download = node.nodeName === 'a' && node.attrs?.some(attr => attr.name === 'download')
    if (download || node.nodeName === 'video' || (inVideo && node.nodeName === 'source')) {
      const src = node.attrs?.find(attr => attr.name === (download ? 'href' : 'src'))?.value || node.attrs?.find(attr => attr.name === 'data-src')?.value
      if (src) {
        try {
          const url = creatorUrl(handle, new URL(src, pageUrl), true)
          if (url && /\.(mp4|webm|m4v)$/i.test(url.pathname)) found.add(url.href)
        } catch {}
      }
    }
    for (const child of node.childNodes ?? []) visit(child, inVideo || node.nodeName === 'video')
  }
  visit(parse(html))
  return { headings: headings.join(' '), urls: [...found] }
}

export function matchesTitle(title, headings, handle = '') {
  const words = value => value.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []
  const stop = new Set(['the','and','for','with','introducing','announcing','launch','new','now','available'])
  const brand = {linear:'linear',framer:'framer',vercel:'vercel',openai:'openai',notionhq:'notion',perplexity_ai:'perplexity',figma:'figma',replit:'replit'}[handle.toLowerCase()]
  const terms = [...new Set(words(title).filter(word => !stop.has(word) && word !== brand))]
  const page = new Set(words(headings))
  return terms.length > 0 && terms.filter(word => page.has(word)).length >= Math.min(terms.length, 2)
}

export function matchesMedia(video, actual) {
  return actual.width > 0 && actual.height > 0 &&
    Math.round(actual.duration) === video.duration &&
    Math.abs((actual.width / actual.height) / (video.width / video.height) - 1) < 0.03
}

async function getPage(handle, url) {
  for (let redirects = 0; redirects <= 4; redirects++) {
    if (!creatorUrl(handle, url)) throw new Error('Unapproved announcement domain')
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(12000) })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel()
      url = new URL(response.headers.get('location'), url).href
      continue
    }
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel()
      throw new Error('Announcement HTTP ' + response.status)
    }
    const chunks = []
    let length = 0
    for await (const chunk of response.body) {
      length += chunk.length
      if (length > 6_000_000) throw new Error('Announcement exceeds size limit')
      chunks.push(chunk)
    }
    return { url, ...pageVideos(Buffer.concat(chunks).toString('utf8'), url, handle) }
  }
  throw new Error('Too many announcement redirects')
}

async function verify(page, video, url) {
  await page.setContent('<video controls playsinline preload="metadata" style="width:800px;height:450px"></video>')
  await page.locator('video').evaluate((element, src) => { element.src = src }, url)
  try {
    await page.waitForFunction(() => {
      const element = document.querySelector('video')
      return element.readyState > 0 || element.error
    }, {}, { timeout: 12000 })
    const state = await page.locator('video').evaluate(v => ({
      width: v.videoWidth, height: v.videoHeight, duration: v.duration, error: v.error?.code,
      url: v.currentSrc,
    }))
    if (state.error || !matchesMedia(video, state)) return false
    await page.locator('video').evaluate(async v => { v.muted = true; await v.play() })
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0.2, {}, { timeout: 10000 })
    return true
  } catch { return false }
  finally {
    await page.locator('video').evaluate(v => { v.pause(); v.removeAttribute('src'); v.load() }).catch(() => {})
  }
}

export async function syncCreatorSources({ limit = 30, discover = true, rendered = false } = {}) {
  const catalog = await loadCatalog()
  const existing = await readJson(new URL('playback-sources.json', root))
  const sources = await readJson(registry)
  const attempts = await readJson(attemptsPath)
  const staged = await readJson(new URL('.acquisition-state.json', inbox))
  const pending = catalog.filter(v => v.source === 'x' && !nativePlaybackSource(v, { ...sources, ...existing }))
  const discovered = discover ? await discoverCreatorPages(pending) : new Map()
  const linked = pending.map(video => ({ video, links: [...new Set([...creatorLinks(video.author.handle, video.creatorLinks, video.description), ...(discovered.get(video.id) ?? [])])] }))
    .filter(item => item.links.length)
  const eligible = linked.filter(({video, links}) => {
    if (existsSync(new URL(video.id + '.acquire.json', inbox))) return false
    const previous = attempts[video.id]
    return !previous || (rendered && !previous.renderedAt) || previous.links !== links.join(' ') || (previous.matchRevision !== 2 && /^(Linear|Notion|Framer)\b/i.test(video.title)) || Date.now() - previous.time > 7 * 86400000
  }).slice(0, limit)
  let queued = 0
  if (eligible.length) {
    await mkdir(inbox, { recursive: true })
    const server = createServer((req, res) => res.end('<!doctype html><title>Playback verification</title>'))
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    let browser
    try {
      browser = await chromium.launch({ channel: 'chrome' })
      const page = await browser.newPage({ viewport: { width: 960, height: 700 } })
      let activeHandle
      await page.route('**/*', route => {
        if (route.request().resourceType() === 'media' && !creatorUrl(activeHandle, route.request().url(), true)) return route.abort()
        return route.continue()
      })
      await page.goto('http://127.0.0.1:' + server.address().port)
      const pageCache = new Map()
      const pageFor = (handle, url) => {
        if (!pageCache.has(url)) pageCache.set(url, (async () => {
          const result = await getPage(handle, url)
          if (!rendered || result.urls.length) return result
          const announcement = await browser.newPage()
          try {
            const response = await announcement.goto(result.url, { waitUntil: 'domcontentloaded', timeout: 15000 })
            if (!response?.ok() || !creatorUrl(handle, announcement.url())) return result
            await announcement.locator('video, a[download]').first().waitFor({ state: 'attached', timeout: 3000 }).catch(() => {})
            const renderedPage = pageVideos(await announcement.content(), announcement.url(), handle)
            return { url: announcement.url(), headings: result.headings + ' ' + renderedPage.headings, urls: renderedPage.urls }
          } catch { return result }
          finally { await announcement.close() }
        })().catch(error => ({error: error.message})))
        return pageCache.get(url)
      }
      for (let offset = 0; offset < eligible.length; offset += 4) {
        const batch = eligible.slice(offset, offset + 4)
        await Promise.all(batch.flatMap(({video, links}) => links.map(url => pageFor(video.author.handle, url))))
        for (const { video, links } of batch) {
          activeHandle = video.author.handle
          const matches = new Map()
          for (const url of links) {
            try {
              const result = await pageFor(activeHandle, url)
              if (result.error) throw new Error(result.error)
              if (!matchesTitle(video.title, result.headings, activeHandle)) continue
              for (const src of result.urls.slice(0, 8)) {
                if (await verify(page, video, src)) matches.set(src, result.url)
              }
            } catch (error) { console.log(video.id, error.message) }
          }
          if (matches.size === 1) {
            const [[url, sourceUrl]] = matches
            const request = {
              url, sourceUrl,
              downloadBasis: 'Publicly playable video on the creator’s linked announcement; verified duration and aspect ratio. Private technical validation; publication approval pending.',
            }
            const manifest = new URL(video.id + '.acquire.json', inbox)
            try {
              await writeFile(manifest, JSON.stringify(request, null, 2) + '\n', { flag: 'wx' })
              queued++
            } catch (error) { if (error.code !== 'EEXIST') throw error }
          }
          attempts[video.id] = { links: links.join(' '), time: Date.now(), matchRevision: 2, renderedAt: rendered ? Date.now() : attempts[video.id]?.renderedAt, status: matches.size === 1 ? 'queued' : matches.size > 1 ? 'ambiguous' : 'no-verified-match' }
          await saveJson(attemptsPath, attempts)
          console.log(video.title, attempts[video.id].status)
        }
      }
    } finally {
      await browser?.close()
      server.close()
    }
  }
  console.log({ catalog: catalog.length, xAwaitingNative: pending.length, xUnstaged: catalog.filter(v => v.source === 'x' && staged[v.id]?.status !== 'staged').length, withOfficialLinks: linked.length, checked: eligible.length, queued, native: catalog.filter(v => !v.excludedFromCatalog && nativePlaybackSource(v, { ...sources, ...existing })).length })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await syncCreatorSources({ limit: process.argv.includes('--all') ? 250 : 30, rendered: process.argv.includes('--rendered') })
