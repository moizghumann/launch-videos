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
