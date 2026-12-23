import fixtures from './videos.json'
import liveVideos from './live-videos.json'
import configuredSources from './playback-sources.json'
import creatorSources from './creator-playback-sources.json'
const cloudBuild = import.meta.env.VITE_CLOUD_DEPLOY === '1'
const playbackSources = { ...creatorSources, ...configuredSources }
if (cloudBuild) {
  for (const [id, source] of Object.entries(playbackSources)) {
    if (source.url.startsWith('/media/')) delete playbackSources[id]
  }
}
import { nativePlaybackSource, isApifyRecordSource } from './scripts/playback-source.mjs'

const videos = (cloudBuild || liveVideos.length ? liveVideos : fixtures).filter(video => !video.excludedFromCatalog)
const routes = cloudBuild ? liveVideos.filter(video => !video.excludedFromCatalog) : [...liveVideos, ...fixtures]

const catalog = document.querySelector('#catalog')
const detail = document.querySelector('#detail')
const filters = catalog.querySelector('.filters')
const sort = catalog.querySelector('select')
const list = catalog.querySelector('ul')
const relatedList = detail.querySelector('ul')
const status = catalog.querySelector('[role="status"]')
const template = document.querySelector('#preview')
let category = 'All'
let catalogScroll = 0
let catalogFocus = null
let playableOnly = true
let activeMediaRequest = 0
let activeMediaFetch = null
let activeMediaObject = null

function videoPath(video) {
  return '/videos/' + video.id
}

function posterPath(video) {
  return video.posterUrl || '/posters/' + video.id + '.webp'
}

function renderBadges(video, container) {
  container.replaceChildren()
  if (video.author?.avatarUrl) {
    const badge = new Image(28, 28)
    badge.src = video.author.avatarUrl
    badge.alt = ''
    badge.loading = 'lazy'
    container.append(badge)
    return
  }
  video.brands.forEach((id, index) => {
    const badge = new Image(28, 28)
    badge.src = '/brands/' + id + '.webp'
    badge.alt = ''
    if (index === 0 && video.squareLogo) badge.className = 'logo'
    container.append(badge)
  })
}

function preview(video) {
  const card = template.content.firstElementChild.cloneNode(true)
  const link = card.querySelector('a')
  link.href = videoPath(video)
  link.dataset.video = video.id
  const poster = card.querySelector('.poster')
  poster.src = posterPath(video)
  poster.alt = video.title
  poster.loading = 'lazy'
  poster.decoding = 'async'
  if (video.square) card.classList.add('square')
  renderBadges(video, card.querySelector('.brands'))
  return card
}

// Pack each preview into the shortest column, keeping source order for readers.
function layout(grid) {
  if (!grid.offsetWidth) return
  const style = getComputedStyle(grid)
  const gap = parseFloat(style.gap)
  const columns = Number(style.getPropertyValue('--columns'))
  const width = (grid.getBoundingClientRect().width - gap * (columns - 1)) / columns
  const heights = Array(columns).fill(0)
  for (const card of grid.children) {
    const column = heights.indexOf(Math.min(...heights))
    card.style.width = width + 'px'
    card.style.insetInlineStart = column * (width + gap) + 'px'
    card.style.insetBlockStart = heights[column] + 'px'
    heights[column] += width * (card.classList.contains('square') ? 1 : 9 / 16) + gap
  }
  grid.style.height = Math.max(gap, ...heights) - gap + 'px'
}

function renderCatalog() {
  for (const button of filters.children) {
    button.setAttribute('aria-pressed', button.textContent === category)
  }
  const results = videos.filter(video => (category === 'All' || video.categories.includes(category)) && (!playableOnly || nativePlaybackSource(video, playbackSources)))
  const nativeCount = videos.filter(video => nativePlaybackSource(video, playbackSources)).length
  document.querySelector('#playable-only').setAttribute('aria-pressed', String(playableOnly))
  document.querySelector('#playable-only').textContent = `Playable only (${nativeCount})`
  if (sort.value === 'Oldest') results.reverse()
  list.replaceChildren(...results.map(preview))
  status.textContent = results.length + ' videos'
  const empty = document.querySelector('.catalog-empty')
  empty.hidden = Boolean(results.length)
  empty.querySelector('p').textContent = playableOnly ? 'No playable videos in this category.' : 'No videos in this category.'
  empty.querySelector('button').hidden = !playableOnly
  layout(list)
}

function relatedVideos(video) {
  const others = videos.filter(item => item.id !== video.id)
  const playable = others.filter(item => nativePlaybackSource(item, playbackSources))
  const available = playable.length ? playable : others
  const matches = available.filter(item => item.categories.some(tag => video.categories.includes(tag)))
  const remaining = available.filter(item => !matches.includes(item))
  return [...matches, ...remaining].slice(0, 4)
}

function releaseMediaObject() {
  activeMediaFetch?.abort()
  activeMediaFetch = null
  if (activeMediaObject) URL.revokeObjectURL(activeMediaObject)
  activeMediaObject = null
}

function resetPlayer() {
  activeMediaRequest++
  releaseMediaObject()
  const media = detail.querySelector('video')
  media.pause()
  media.onerror = null
  media.onloadedmetadata = null
  media.removeAttribute('src')
  media.load()
  media.hidden = true
  media.controls = false
  detail.querySelector('.detail-poster').hidden = false
  const retry = detail.querySelector('.play-video')
  retry.hidden = true
  retry.onclick = null
}

function connectPlayer(video, sourceUrl) {
  const request = ++activeMediaRequest
  releaseMediaObject()
  const media = detail.querySelector('video')
  const poster = detail.querySelector('.detail-poster')
  const note = detail.querySelector('.playback-note')
  const retry = detail.querySelector('.play-video')
  retry.hidden = true
  note.hidden = true
  poster.hidden = true
  media.hidden = false
  media.controls = true
  media.poster = posterPath(video)
  const fail = () => {
    if (request !== activeMediaRequest) return
    releaseMediaObject()
    media.pause()
    media.onerror = null
    media.onloadedmetadata = null
    media.removeAttribute('src')
    media.load()
    media.hidden = true
    media.controls = false
    poster.hidden = false
    note.textContent = 'Video could not be loaded. Try again or open the original source.'
    note.hidden = false
    retry.hidden = false
    retry.onclick = () => connectPlayer(video, sourceUrl)
  }
  media.onerror = fail
  media.onloadedmetadata = () => {
    if (request !== activeMediaRequest || !media.videoWidth || !media.videoHeight) return
    setPlayerAspect(media.videoWidth, media.videoHeight)
  }
  if (!isApifyRecordSource(sourceUrl)) {
    media.src = sourceUrl
    return
  }

  media.controls = false
  note.hidden = false
  note.textContent = 'Loading video…'
  const controller = new AbortController()
  activeMediaFetch = controller
  const timeout = setTimeout(() => controller.abort(), 90_000)
  fetch(sourceUrl, { credentials: 'omit', signal: controller.signal })
    .then(response => {
      if (!response.ok) throw new Error('Video unavailable')
      return response.blob()
    })
    .then(blob => {
      if (request !== activeMediaRequest) return
      if (!blob.size || blob.type !== 'video/mp4') throw new Error('Invalid video file')
      activeMediaObject = URL.createObjectURL(blob)
      media.controls = true
      media.src = activeMediaObject
      note.hidden = true
    })
    .catch(fail)
    .finally(() => {
      clearTimeout(timeout)
      if (activeMediaFetch === controller) activeMediaFetch = null
    })
}

function setPlayerAspect(width, height) {
  const ratio = Number.isFinite(width / height) && width > 0 && height > 0 ? width / height : 16 / 9
  detail.querySelector('.detail-media').style.setProperty('--detail-ratio', String(ratio))
}

function renderDetail(video) {
  const title = detail.querySelector('h1')
  const media = detail.querySelector('video')
  title.textContent = video.title
  resetPlayer()
  media.setAttribute('aria-label', video.title)
  const poster = detail.querySelector('.detail-poster')
  poster.src = posterPath(video)
  setPlayerAspect(video.width, video.height)
  const notice = detail.querySelector('.preview-notice')
  const note = detail.querySelector('.playback-note')
  const metadata = detail.querySelector('.detail-metadata')
  const source = detail.querySelector('.detail-source')
  const description = detail.querySelector('.detail-description')
  const playableSource = nativePlaybackSource(video, playbackSources)
  const youtube = video.source === 'youtube'
  notice.hidden = Boolean(playableSource)
  note.hidden = Boolean(playableSource)
  note.textContent = video.sourceUrl ? 'In-page playback is unavailable. Watch this video at its original source.' : 'Video preview. Playback will be available when a video source is connected.'
  if (playableSource) connectPlayer(video, playableSource)
  metadata.hidden = !video.author
  source.hidden = !video.sourceUrl
  description.hidden = !video.description
  if (video.author) {
    const date = new Intl.DateTimeFormat(undefined, {dateStyle:'medium'}).format(new Date(video.publishedAt))
    const parts = [video.author.name, date]
    if (Number.isFinite(video.duration) && video.duration > 0) parts.push(Math.floor(video.duration / 60) + ':' + String(video.duration % 60).padStart(2,'0'))
    metadata.textContent = parts.join(' · ')
  }
  if (video.sourceUrl) {
    source.href = video.sourceUrl
    source.firstChild.textContent = youtube ? 'Watch on YouTube ' : video.source === 'x' ? 'View original post on X ' : 'View original video '
  }
  description.textContent = video.description?.replace(/https?:\/\/t\.co\/\S+/g,'').trim() || ''
  const creatorSource = detail.querySelector('.detail-video-source')
  const independentSource = playbackSources[video.id]?.sourceUrl
  creatorSource.hidden = !independentSource
  if (independentSource) creatorSource.href = independentSource
  const license = detail.querySelector('.detail-license:not(.detail-video-source)')
  license.hidden = !video.licenseUrl
  if (video.licenseUrl) license.href = video.licenseUrl
  renderBadges(video, detail.querySelector('.detail-brands'))
  const categories = video.categories.map(category => {
    const tag = document.createElement('span')
    tag.className = 'category-tag'
    tag.textContent = category
    return tag
  })
  detail.querySelector('.detail-categories').replaceChildren(...categories)
  relatedList.replaceChildren(...relatedVideos(video).map(preview))
  layout(relatedList)
}

function showRoute({ focus = false } = {}) {
  const video = routes.find(item => videoPath(item) === location.pathname)
  catalog.hidden = Boolean(video)
  detail.hidden = !video
  document.title = video ? video.title + ' · Launch Videos' : 'Launch Videos'

  if (video) {
    renderDetail(video)
    window.scrollTo(0, 0)
    if (focus) detail.querySelector('h1').focus({ preventScroll: true })
  } else {
    resetPlayer()
    layout(list)
    window.scrollTo(0, catalogScroll)
    if (focus) {
      const target = catalog.querySelector('[data-video="' + catalogFocus + '"]')
      if (target) target.focus({ preventScroll: true })
      else filters.querySelector('button[aria-pressed="true"]').focus({ preventScroll: true })
    }
  }
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[data-video], a[data-catalog]')
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey ||
      event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (!catalog.hidden) {
    catalogScroll = window.scrollY
    catalogFocus = link.dataset.video
  }
  if (location.pathname !== link.pathname) history.pushState(null, '', link.pathname)
  showRoute({ focus: true })
})

for (const name of ['All', 'AI', 'Developer', 'Design', 'Productivity', 'Consumer', 'Hardware']) {
  const button = document.createElement('button')
  button.textContent = name
  button.onclick = () => {
    category = name
    renderCatalog()
  }
  filters.append(button)
}
document.querySelector('#playable-only').onclick = () => { playableOnly = !playableOnly; renderCatalog() }
document.querySelector('.catalog-empty button').onclick = () => { playableOnly = false; renderCatalog() }
sort.onchange = renderCatalog
renderCatalog()
history.scrollRestoration = 'manual'
window.addEventListener('popstate', () => showRoute({ focus: true }))
showRoute()
const observer = new ResizeObserver(entries => {
  for (const entry of entries) layout(entry.target)
})
observer.observe(list)
observer.observe(relatedList)
