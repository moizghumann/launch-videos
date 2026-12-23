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
