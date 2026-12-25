export function configuredPlaybackSource(video, sources) {
  const entry = sources?.[video.id]
  if (!entry || typeof entry.url !== 'string') return null
  const url = entry.url.trim()
  if (/^\/media\/[\w./-]+\.(mp4|webm|m4v)$/i.test(url) && !url.includes('..')) return url
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href
  } catch {}
  return null
}

// Native playback is limited to independently configured media or an official creator file.
export function nativePlaybackSource(video, sources) {
  return configuredPlaybackSource(video, sources) || (video.source === 'creator' && video.videoUrl ? configuredPlaybackSource(video, { [video.id]: { url: video.videoUrl } }) : null)
}

// Apify record downloads return whole files; Blob URLs give native controls a seekable local object.
export function isApifyRecordSource(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'api.apify.com' &&
      /^\/v2\/key-value-stores\/[^/]+\/records\/[^/]+$/.test(url.pathname) &&
      Boolean(url.searchParams.get('signature'))
  } catch { return false }
}

// Every catalog film plays: the startup's own file first, then the platform's video-only player.
export function playback(video, sources) {
  const native = nativePlaybackSource(video, sources)
  if (native && !isApifyRecordSource(native)) return { type: 'native', url: native }
  if (video.source === 'x' && /^x-\d{12,24}$/.test(video.id)) return { type: 'embed', url: 'https://platform.twitter.com/embed/Tweet.html?id=' + video.id.slice(2) + '&maxWidth=1920' }
  if (video.source === 'youtube' && /^yt-[\w-]{11}$/.test(video.id)) return { type: 'embed', url: 'https://www.youtube-nocookie.com/embed/' + video.id.slice(3) + '?rel=0&playsinline=1' }
  return null
}
