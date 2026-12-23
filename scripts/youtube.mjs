import { XMLParser } from 'fast-xml-parser'
import { existsSync, realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { classify, mergeCatalog } from './catalog.mjs'

// Public channel IDs, resolved and checked against each channel's displayed name.
export const defaultChannels = [
  'UCXZCJLdBC09xxGZ6gcdrc6A', // OpenAI
  'UCQsVmhSa4X-G3lHlUtejzLA', // Figma
  'UCrDwWp7EBBv4NwvScIpBDOA', // Anthropic
  'UCP7jMXSY2xbc3KCAE0MHQ-A', // Google DeepMind
  'UCW5gUZ7lKGrAbLOkHv2xfbw', // Framer
  'UCWivgq8xSp7QcXVyPHml-Aw', // Linear
  'UCoSvlWS5XcwaSzIcbuJ-Ysg', // Notion
  'UCgoJjdR6-7AMu9fDitb6nVw', // Replit
  'UCj593rprmaby5DxBXl4fYvQ', // Perplexity
  'UCjP2e4BrQ8e4QXvNBivMkrA', // Cursor
  'UCPvOHaaP9E6FqSqG1NMV_Hw', // Raycast
  'UCELSb-IYi_d5rYFOxWeOz5g', // Webflow
  'UCEDLeLo3HNQZiJOTR2svg2A', // Canva
  'UC5_SBQbLA9Kg7Jh5GpXoP3g', // Adobe
  'UC7c3Kb6jYCRj4JOHHZTxKsQ', // GitHub
  'UCNTVzV1InxHV-YR0fSajqPQ', // Supabase
  'UC-ew9TfeD887qUSiWWAAj1w', // ElevenLabs
  'UCUBqu_z5uP0AZhYtuyFZB3g', // Runway
  'UC45T0I4p7A3dI0XvhivafZQ', // Luma
  'UCg_u9QlUisVk89RizEpEvFA', // Descript
  'UCRaz_dquopKtb4ptswKcxTA', // Mistral
  'UCHlNU7kIZhRgSbhHvFoy72w', // Hugging Face
  'UCK8sQmJBp8GCxrOtXWBpyEA', // Google
  'UCFtEEv80fQVKkD4h1PF-Xqw', // Microsoft
  'UCHuiy8bXnmK5nisYHUd1J5g', // NVIDIA
]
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
  async function fetchChannel(channel) {
    try {
      const url = new URL('https://www.youtube.com/feeds/videos.xml')
      url.searchParams.set('channel_id', channel)
      const response = await fetch(url, {signal:AbortSignal.timeout(15000)})
      if (!response.ok) throw new Error('HTTP ' + response.status)
      entries.push(...parseFeed(await response.text(), channel))
    } catch (error) { console.log('YouTube feed deferred:', channel, error.message) }
  }
  for (let index = 0; index < channels.length; index += 5) {
    await Promise.all(channels.slice(index, index + 5).map(fetchChannel))
  }
  if (entries.length) await mergeCatalog(entries)
  console.log('YouTube launch feed results:', entries.length)
  return entries
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) await syncYouTube()
