import { readFile, writeFile, rename } from 'node:fs/promises'
import { XMLParser } from 'fast-xml-parser'
import { creatorUrl } from './creator-links.mjs'

// Public English release indexes declared by the creators in their sitemaps.
const sitemapUrls = {
  framer: ['https://www.framer.com/sitemap.xml'],
  linear: ['https://linear.app/sitemap.xml'],
  openai: ['https://openai.com/sitemap.xml/product/', 'https://openai.com/sitemap.xml/release/', 'https://openai.com/sitemap.xml/research/', 'https://openai.com/sitemap.xml/chatgpt/'],
  notionhq: ['https://www.notion.com/releases/sitemap.xml', 'https://www.notion.com/blog/sitemap.xml'],
  perplexity_ai: ['https://www.perplexity.ai/marketing/sitemap/sanity.xml'],
  figma: ['https://www.figma.com/sitemaps/index.xml'],
  replit: ['https://replit.com/marketing-sitemap-blog-0.xml'],
  vercel: ['https://vercel.com/crawled-sitemap.xml'],
}
const paths = {
  framer: /^\/(updates|blog)\//,
  linear: /^\/(changelog|blog|releases)\//,
  openai: /^\/index\//,
  notionhq: /^\/(releases|blog)\//,
  perplexity_ai: /^\/(hub\/blog|changelog|blog)\//,
  figma: /^\/(blog|release-notes)\//,
  replit: /^\/blog\//,
  vercel: /^\/(blog|changelog)\//,
}
const root = new URL('../', import.meta.url)
const cachePath = new URL('.creator-page-index.json', root)
const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false })
const stop = new Set(['the','and','for','with','introducing','announcing','launch','new','now','available','in','on','to','from','your','this','today','meet','app','product','feature','update','updates','openai','notion','framer','linear','replit','vercel','figma','perplexity'])
const words = value => [...new Set((value.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(w => w.length >= 2 && !stop.has(w)))]

export function matchReleasePages(video, urls, limit = 2) {
  const handle = video.author.handle.toLowerCase()
  const title = words(video.title)
  const date = video.publishedAt?.slice(0, 10)
  const versions = video.title.match(/\d+(?:\.\d+)+/g) ?? []
  if (!title.length) return []
  const ranked = []
  for (const raw of urls) {
    const url = creatorUrl(handle, raw)
    if (!url || !paths[handle]?.test(url.pathname)) continue
    const slug = url.pathname.split('/').filter(Boolean).at(-1)
    const normalizedSlug = slug.replace(/[-_]/g, '.')
    const published = slug.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
    const dateDistance = published && date ? Math.abs(Date.parse(published) - Date.parse(date)) / 86400000 : Infinity
    const dateMatch = date && url.pathname.includes(date)
    if (handle === 'notionhq' && /^\d{4}-\d{2}-\d{2}$/.test(slug)) {
      if (dateDistance <= 1) ranked.push({ url: url.href, score: dateMatch ? 5 : 2 })
      continue
    }
    if (versions.some(version => !new RegExp('(?:^|[^0-9])' + version.replaceAll('.', '\\.') + '(?:[^0-9]|$)').test(normalizedSlug))) continue
    const slugWords = new Set(words(slug))
    const matched = title.filter(word => slugWords.has(word))
    if (handle === 'linear' && dateDistance <= 1 && !matched.length) {
      ranked.push({ url: url.href, score: 1 })
      continue
    }
    if (matched.length < Math.min(title.length, 2)) {
      if (!(matched.length === 1 && matched[0].length >= 5 && dateMatch)) continue
    }
    const overlap = matched.length / title.length
    if (overlap < 0.5 && !dateMatch) continue
    const score = overlap * 4 + matched.length + (dateMatch ? 3 : 0)
    ranked.push({ url: url.href, score })
  }
  return ranked.sort((a, b) => b.score - a.score).slice(0, limit).map(item => item.url)
}

async function getSitemap(handle, raw) {
  let url = raw
  for (let redirect = 0; redirect <= 2; redirect++) {
    if (!creatorUrl(handle, url)) throw new Error('Sitemap outside creator domain')
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000) })
    if ([301,302,303,307,308].includes(response.status)) {
      await response.body?.cancel()
      url = new URL(response.headers.get('location'), url).href
      continue
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error('Sitemap HTTP ' + response.status)
    }
    const chunks = []
    let bytes = 0
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > 20_000_000) throw new Error('Sitemap exceeds limit')
      chunks.push(chunk)
    }
    const xml = parser.parse(Buffer.concat(chunks).toString('utf8'))
    return [xml.urlset?.url ?? []].flat().map(item => item.loc).filter(url => typeof url === 'string')
  }
  throw new Error('Too many sitemap redirects')
}

export async function discoverCreatorPages(videos) {
  const handles = [...new Set(videos.map(v => v.author.handle.toLowerCase()))]
  let cache = {}
  try { cache = JSON.parse(await readFile(cachePath, 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  for (let offset = 0; offset < handles.length; offset += 3) {
    await Promise.all(handles.slice(offset, offset + 3).map(async handle => {
      if (!sitemapUrls[handle] || (cache[handle] && Date.now() - cache[handle].time < 7 * 86400000)) return
      const urls = new Set()
      for (const sitemap of sitemapUrls[handle]) {
        try {
          for (const value of await getSitemap(handle, sitemap)) {
            const url = creatorUrl(handle, value)
            if (url && paths[handle]?.test(url.pathname)) urls.add(url.href)
          }
        } catch (error) { console.log(handle, error.message) }
      }
      cache[handle] = { time: Date.now(), urls: [...urls] }
      console.log('Creator release index', handle, urls.size)
    }))
  }
  const temporary = new URL(cachePath.href + '.tmp')
  await writeFile(temporary, JSON.stringify(cache) + '\n')
  await rename(temporary, cachePath)
  return new Map(videos.map(video => [video.id, matchReleasePages(video, cache[video.author.handle.toLowerCase()]?.urls ?? [])]))
}
