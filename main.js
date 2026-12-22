import videos from './videos.json'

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

function videoPath(video) {
  return '/videos/' + video.id
}

function posterPath(video) {
  return '/posters/' + video.id + '.webp'
}

function renderBadges(video, container) {
  container.replaceChildren()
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

function renderDetail(video) {
  const title = detail.querySelector('h1')
  const media = detail.querySelector('video')
  title.textContent = video.title
  media.pause()
  media.poster = posterPath(video)
  media.setAttribute('aria-label', video.title)
  media.closest('.detail-media').classList.toggle('square-media', Boolean(video.square))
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
  const video = videos.find(item => videoPath(item) === location.pathname)
  catalog.hidden = Boolean(video)
  detail.hidden = !video
  document.title = video ? video.title + ' · Launch Videos' : 'Launch Videos'

  if (video) {
    renderDetail(video)
    window.scrollTo(0, 0)
    if (focus) detail.querySelector('h1').focus({ preventScroll: true })
  } else {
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
