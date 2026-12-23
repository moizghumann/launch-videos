const domains = {
  framer: ['framer.com', 'framer.link'],
  linear: ['linear.app'],
  vercel: ['vercel.com', 'vracing.vercel.app'],
  openai: ['openai.com', 'chatgpt.com'],
  notionhq: ['notion.com', 'notion.so'],
  perplexity_ai: ['perplexity.ai'],
  figma: ['figma.com'],
  replit: ['replit.com'],
  anthropicai: ['anthropic.com'],
  anthropic: ['anthropic.com'],
  build: ['x.ai', 'grok.com'],
}

const mediaDomains = {
  framer: ['framerusercontent.com'],
  notionhq: ['videos.ctfassets.net'],
  openai: ['videos.ctfassets.net'],
  vercel: ['vercel-storage.com'],
  perplexity_ai: ['pplx-res.cloudinary.com', 'cdn.sanity.io'],
  figma: ['cdn.sanity.io', 'videos.ctfassets.net'],
  replit: ['cdn.sanity.io'],
}

export function creatorUrl(handle, value, media = false) {
  try {
    const url = new URL(value)
    const key = handle.toLowerCase()
    const hosts = [...(domains[key] ?? []), ...(media ? mediaDomains[key] ?? [] : [])]
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !hosts.some(host => url.hostname === host || url.hostname.endsWith('.' + host))) return null
    return url
  } catch { return null }
}

export function creatorLinks(handle, links = [], description = '') {
  const candidates = [...links, ...(description.match(/https:\/\/[^\s<>"\]]+/g) ?? [])]
  return [...new Set(candidates.flatMap(value => {
    const url = creatorUrl(handle, value)
    if (!url) return []
    url.hash = ''
    for (const key of [...url.searchParams.keys()]) {
      if (key.startsWith('utm_') || key === 'dub_id') url.searchParams.delete(key)
    }
    return [url.href]
  }))]
}
