import fixtures from './videos.json'
import liveVideos from './live-videos.json'
import playbackSources from './playback-sources.json'
import { configuredPlaybackSource } from './scripts/playback-source.mjs'

const videos = liveVideos.length ? liveVideos : fixtures
const routes = [...liveVideos, ...fixtures]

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
let embedRequest = 0
let widgetPromise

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
  const results = videos.filter(video => category === 'All' || video.categories.includes(category))
  if (sort.value === 'Oldest') results.reverse()
  list.replaceChildren(...results.map(preview))
  status.textContent = results.length + ' videos'
  layout(list)
}

function relatedVideos(video) {
  const others = videos.filter(item => item.id !== video.id)
  const matches = others.filter(item => item.categories.some(tag => video.categories.includes(tag)))
  const remaining = others.filter(item => !matches.includes(item))
  return [...matches, ...remaining].slice(0, 4)
}

function loadXVideoWidget() {
  if (window.twttr?.widgets?.createVideo) return Promise.resolve(window.twttr.widgets)
  if (!widgetPromise) {
    widgetPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://platform.x.com/widgets.js'
      script.async = true
      const timer = setTimeout(() => reject(new Error('Video player request timed out')), 12000)
      script.onload = () => {
        clearTimeout(timer)
        if (window.twttr?.widgets?.createVideo) resolve(window.twttr.widgets)
        else reject(new Error('Video player unavailable'))
      }
      script.onerror = () => { clearTimeout(timer); reject(new Error('Video player unavailable')) }
      document.head.append(script)
    }).catch(error => { widgetPromise = undefined; throw error })
  }
  return widgetPromise
}

async function playXVideo(video) {
  const request = ++embedRequest
  const media = detail.querySelector('video')
  const embed = detail.querySelector('.x-embed')
  const button = detail.querySelector('.play-video')
  const note = detail.querySelector('.playback-note')
  button.disabled = true
  note.hidden = false
  note.textContent = 'Loading video…'
  let timer
  try {
    const widgets = await loadXVideoWidget()
    if (request !== embedRequest) return
    const container = document.createElement('div')
    container.className = 'x-video-container'
    embed.replaceChildren(container)
    embed.classList.add('video-only-embed')
    embed.hidden = false
    const result = await Promise.race([
      widgets.createVideo(video.id.slice(2), container, { align:'center', status:'hidden', dnt:true, width:Math.min(550, Math.round(embed.getBoundingClientRect().width)), mediaMaxWidth:560 }),
      new Promise((_,reject) => { timer = setTimeout(() => reject(new Error('Video unavailable')),12000) }),
    ])
    if (request !== embedRequest) return
    if (!result) throw new Error('Video unavailable')
    media.hidden = true
    embed.classList.add('video-embed-loaded')
    button.hidden = true
    note.hidden = true
  } catch {
    if (request !== embedRequest) return
    embed.replaceChildren()
    embed.hidden = true
    embed.classList.remove('video-only-embed', 'video-embed-loaded')
    media.hidden = false
    handlePlaybackFailure()
  } finally { clearTimeout(timer) }
}

function playYouTube(video) {
  const embed = detail.querySelector('.x-embed')
  const iframe = document.createElement('iframe')
  iframe.src = 'https://www.youtube.com/embed/' + video.id.slice(3) + '?autoplay=1'
  iframe.title = video.title + ' – YouTube video player'
  iframe.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
  iframe.allowFullscreen = true
  embed.replaceChildren(iframe)
  embed.classList.add('youtube-embed')
  embed.hidden = false
  detail.querySelector('video').hidden = true
  detail.querySelector('.play-video').hidden = true
  detail.querySelector('.playback-note').hidden = true
  iframe.focus()
}

async function playVideo(video, sourceUrl = video.videoUrl) {
  const media = detail.querySelector('video')
  const button = detail.querySelector('.play-video')
  const note = detail.querySelector('.playback-note')
  const request = ++embedRequest
  button.disabled = true
  note.hidden = false
  note.textContent = 'Loading video…'
  media.controls = true
  media.src = sourceUrl
  let timer
  try {
    await Promise.race([
      media.play(),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Video request timed out')),8000)}),
    ])
    if (request !== embedRequest) return
    button.hidden = true
    note.hidden = true
    media.onerror = () => {
      if(request === embedRequest) {
        media.pause()
        media.removeAttribute('src')
        media.load()
        media.controls = false
        handlePlaybackFailure()
      }
    }
  } catch {
    if (request !== embedRequest) return
    media.pause()
    media.onerror = null
    media.removeAttribute('src')
    media.load()
    media.controls = false
    await handlePlaybackFailure()
  } finally {
    clearTimeout(timer)
  }
}

function handlePlaybackFailure() {
  const button = detail.querySelector('.play-video')
  const note = detail.querySelector('.playback-note')
  button.disabled = false
  button.hidden = false
  note.hidden = false
  note.textContent = 'This video is unavailable for in-page playback. Try again or watch it from the original source.'
}

function resetPlayer() {
  embedRequest++
  const media = detail.querySelector('video')
  media.pause()
  media.onerror = null
  media.removeAttribute('src')
  media.load()
  media.controls = false
  media.hidden = false
  const embed = detail.querySelector('.x-embed')
  embed.replaceChildren()
  embed.classList.remove('youtube-embed', 'video-only-embed', 'video-embed-loaded')
  embed.hidden = true
  const button = detail.querySelector('.play-video')
  button.disabled = false
  button.hidden = true
  button.onclick = null
}

function renderDetail(video) {
  const title = detail.querySelector('h1')
  const media = detail.querySelector('video')
  title.textContent = video.title
  resetPlayer()
  media.controls = false
  media.poster = posterPath(video)
  media.setAttribute('aria-label', video.title)
  media.closest('.detail-media').classList.toggle('square-media', Boolean(video.square))
  const notice = detail.querySelector('.preview-notice')
  const note = detail.querySelector('.playback-note')
  const metadata = detail.querySelector('.detail-metadata')
  const source = detail.querySelector('.detail-source')
  const description = detail.querySelector('.detail-description')
  const play = detail.querySelector('.play-video')
  const directSource = configuredPlaybackSource(video, playbackSources)
  const playableSource = directSource || video.videoUrl
  const youtube = video.source === 'youtube' && /^yt-[\w-]{11}$/.test(video.id)
  const canPlay = Boolean(playableSource || youtube)
  play.hidden = !canPlay
  if (directSource) play.onclick = () => playVideo(video, directSource)
  else if (video.source === 'x') play.onclick = () => playXVideo(video)
  else if (playableSource) play.onclick = () => playVideo(video, playableSource)
  else if (youtube) play.onclick = () => playYouTube(video)
  notice.hidden = canPlay
  note.hidden = canPlay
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
  const license = detail.querySelector('.detail-license')
  license.hidden = !video.licenseUrl
  if (video.licenseUrl) license.href = video.licenseUrl
  note.textContent = 'Playback will be available when the video source is connected.'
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
  if (video.source === 'x' && !directSource) playXVideo(video)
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
