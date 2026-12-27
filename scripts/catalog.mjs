import { readFile, writeFile, rename } from 'node:fs/promises'
import { creatorLinks } from './creator-links.mjs'

export const categories = ['AI', 'Developer', 'Design', 'Productivity', 'Consumer', 'Hardware', 'iOS', 'Founder-led']
const catalogPath = new URL('../live-videos.json', import.meta.url)

function xMediaUrl(value, host) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === host ? url.href : null
  } catch { return null }
}

export function normalize(row) {
  if (row.status !== 'OK' || row.isReply || row.isQuote || row.possiblySensitive) return null
  if (!/^\d{12,24}$/.test(row.id ?? '') || !/^[\w]{1,15}$/.test(row.author?.handle ?? '')) return null
  const media = row.media?.find(item => item.type === 'video' && item.available !== false)
  const posterUrl = xMediaUrl(media?.imageUrl, 'pbs.twimg.com')
  const variants = (media?.videoVariants ?? []).filter(item =>
    xMediaUrl(item.url, 'video.twimg.com') && item.url.includes('.mp4'))
  const best = variants.filter(item => item.width <= 1280).sort((a,b) => b.width - a.width || b.bitrate - a.bitrate)[0]
  const videoUrl = xMediaUrl(best?.url || media?.videoUrl || row.videoUrl, 'video.twimg.com')
  const publishedAt = new Date(row.createdAt)
  if (!posterUrl || !videoUrl || !media?.width || !media?.height ||
      !Number.isFinite(media.durationMs) || media.durationMs <= 0 || Number.isNaN(publishedAt.getTime())) return null
  const description = String(row.text ?? '').trim()
  if (!description) return null
  const author = {
    name: String(row.author.name || row.author.handle),
    handle: row.author.handle,
    avatarUrl: xMediaUrl(row.author.avatarUrl, 'pbs.twimg.com'),
  }
  const links = creatorLinks(author.handle, row.links ?? [], description)
  return {
    id: 'x-' + row.id,
    source: 'x',
    sourceUrl: 'https://x.com/' + author.handle + '/status/' + row.id,
    title: '',
    description,
    ...(links.length ? { creatorLinks: links } : {}),
    categories: [],
    brands: [],
    author,
    posterUrl,
    videoUrl,
    duration: Math.round(media.durationMs / 1000),
    width: media.width,
    height: media.height,
    square: media.width === media.height,
    publishedAt: publishedAt.toISOString(),
  }
}

// Discovery requires an actual launch announcement, with obvious demo and roundup formats excluded.
export function launchEligibility(video) {
  const text = String(video.description ?? '').replace(/https?:\/\/\S+/g, '')
  const heading = [video.title, ...text.split(/\n/).map(line => line.trim()).filter(Boolean).slice(0, 2)].filter(Boolean).join(' ')
  const exclusion = /\b(podcast|case stud(?:y|ies)|webinar|conference|early bird|interview|researchers? discuss|meet the people|meet the scientists|behind the scenes|we sat down|join us at|register now|tutorial|walkthrough|feature demo|product demo|this week in|what[’']s new|weekly (?:update|roundup)|roundup|changelog|how to|creator program)\b/i
  const minorUpdate = /\b(new feature|new integration|new connector|now available (?:in|on|for)|rolling out|now supports?|now you can|launch (?:your|@)|with your agent)\b/i
  const launch = /\b(introduc(?:ing|e)|launch(?:ing|ed)|announc(?:ing|e)|releas(?:ing|ed)|now available|generally available|new (?:model|app|product)|meet the new)\b/i
  return launch.test(heading) && !exclusion.test(heading) && !minorUpdate.test(heading) &&
    !/^(?:how|why)\b/i.test(heading) && !/(?:^|\n)\s*\d{1,2}:\d{2}\s/m.test(text)
}

// Local fallback when a free cloud model is unavailable. Only explicit announcements pass.
export function classify(video, reviewed = false) {
  const text = video.description.replace(/https?:\/\/\S+/g, '')
  const lines = text.split(/\n/).map(line => line.trim()).filter(Boolean)
  const first = lines[0] ?? ''
  const launch = /\b(introduc(?:ing|e)|launch(?:ing|ed)|announc(?:ing|e)|releas(?:ing|ed)|now available|generally available|now in beta|new (?:model|feature|product|app|way)|meet your|rolling out)\b/i
  if (!reviewed && !launchEligibility(video)) return null
  const handle = video.author.handle.toLowerCase()
  const tags = new Set()
  if (/\b(ai|agent|model|claude|gpt|llm|machine learning)\b/i.test(text) || ['openai','anthropicai','perplexity_ai','build','cursor_ai','elevenlabsio','googledeepmind','runwayml'].includes(handle)) tags.add('AI')
  if (/\b(api|sdk|code|coding|developer|deploy|cli|github|mcp|infrastructure|compute)\b/i.test(text) || ['vercel','build','cursor_ai','github','supabase','neondatabase','replit'].includes(handle)) tags.add('Developer')
  if (/\b(design|font|shader|canvas|website builder|image generation)\b/i.test(text) || ['framer','figma','adobe','canva','runwayml'].includes(handle)) tags.add('Design')
  if (/\b(workflow|productivity|project management|collaborat\w*|automations?|workbench|workspace|teammates)\b/i.test(text) || ['linear','notionhq','raycast'].includes(handle)) tags.add('Productivity')
  if (/\b(iphone|android|ios|mobile|chatgpt|browser|game|personal)\b/i.test(text)) tags.add('Consumer')
  if (/\b(hardware|robot|gpu|chip|device|headset|smartphone)\b/i.test(text)) tags.add('Hardware')
  const announcingLine = lines.slice(0, 2).find(line => launch.test(line)) || first
  const title = announcingLine.replace(/https?:\/\/\S+/g,'').replace(/\s+/g,' ').trim().replace(/^(today,?\s+)?(we(?:'re|’re)\s+)?(introducing|announcing|launching)\s+/i,'').replace(/[.!:…]+$/,'').slice(0,100)
  const matched = categories.filter(tag => tags.has(tag))
  return { title: title || video.author.name + ' launch', categories: matched.length ? matched : ['Consumer'], classification: reviewed ? 'reviewed' : 'rules' }
}

export async function loadCatalog() {
  try { return JSON.parse(await readFile(catalogPath, 'utf8')) }
  catch (error) { if (error.code === 'ENOENT') return []; throw error }
}

// Only for films someone has said yes to. Anything found automatically goes to suggest() in films.mjs,
// which puts it on the review page. scripts/approval.test.mjs checks who uses this.
export async function addApproved(entries) {
  const other = entries.find(item => item.source !== 'x')
  if (other) throw new Error(`${other.title} isn’t from X. Every film shown plays from its launch post there.`)
  const existing = await loadCatalog()
  const index = new Map(existing.map(video => [video.id, video]))
  const posters = new Set(existing.map(video => video.posterUrl))
  for (const item of entries) {
    if (index.has(item.id) || posters.has(item.posterUrl)) continue
    index.set(item.id, item)
    posters.add(item.posterUrl)
  }
  const merged = [...index.values()].sort((a,b) => b.publishedAt.localeCompare(a.publishedAt))
  if (!merged.length) return merged
  const temporary = new URL('../.live-videos.tmp', import.meta.url)
  await writeFile(temporary, JSON.stringify(merged, null, 2) + '\n')
  await rename(temporary, catalogPath)
  return merged
}
