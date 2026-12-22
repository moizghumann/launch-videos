import { XMLParser } from 'fast-xml-parser'
import { existsSync, realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { classify, mergeCatalog } from './catalog.mjs'

const defaultChannels = ['UCXZCJLdBC09xxGZ6gcdrc6A', 'UCQsVmhSa4X-G3lHlUtejzLA', 'UCrDwWp7EBBv4NwvScIpBDOA', 'UCP7jMXSY2xbc3KCAE0MHQ-A'] // OpenAI, Figma, Anthropic, Google DeepMind
const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false, processEntities: true })

export function parseFeed(xml, channel) {
  const feed = parser.parse(xml).feed
  if (!feed || ![channel, channel.slice(2)].includes(feed['yt:channelId'])) throw new Error('Invalid YouTube channel feed')
  const entries = [feed.entry ?? []].flat()
  return entries.flatMap(entry => {
    const id = entry['yt:videoId']
    const title = String(entry.title || '').trim()
    const group = entry['media:group']
    const description = String(group?.['media:description'] || '').trim()
    const publishedAt = new Date(entry.published)
    if (!/^[\w-]{11}$/.test(id ?? '') || !title || Number.isNaN(publishedAt.getTime())) return []
    const name = String(entry.author?.name || feed.title || '').trim()
    if (!name) return []
    const video = { id:'yt-' + id, source:'youtube', sourceUrl:'https://www.youtube.com/watch?v=' + id, title, description: description || title, author:{ name, handle:name.toLowerCase().replace(/\W/g,'') }, posterUrl:'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg', duration:null, width:16, height:9, brands:[], square:false, publishedAt:publishedAt.toISOString() }
    const launchTitle = /\b(introducing|announcing|launch(?:ing|ed)?|release(?:d)?|now available|what[’']s new|meet the new|new (?:model|feature|app|product))\b/i
    const otherFormat = /\b(podcast|interview|tutorial|webinar|keynote|for beginners|case study|how to|livestream|behind the scenes)\b/i
    if (!launchTitle.test(title) || otherFormat.test(title) || /^(how|why)\b/i.test(title)) return []
    const decision = classify({ ...video, description:title + '\n' + description }, true)
    return decision ? [{...video, categories:decision.categories, classification:'rules'}] : []
  })
}

export async function syncYouTube() {
  const channels = [...new Set((process.env.YOUTUBE_CHANNEL_IDS?.split(',') || defaultChannels).map(s => s.trim()).filter(s => /^UC[\w-]{22}$/.test(s)))].slice(0,100)
  const entries = []
  for (const channel of channels) {
    try {
      const url = new URL('https://www.youtube.com/feeds/videos.xml')
      url.searchParams.set('channel_id', channel)
      const response = await fetch(url, {signal:AbortSignal.timeout(15000)})
      if (!response.ok) throw new Error('HTTP ' + response.status)
      entries.push(...parseFeed(await response.text(), channel))
    } catch (error) { console.log('YouTube feed deferred:', channel, error.message) }
  }
  if (entries.length) await mergeCatalog(entries)
  console.log('YouTube launch feed results:', entries.length)
  return entries
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await syncYouTube()
