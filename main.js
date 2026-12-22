import videos from './videos.json'

const filters = document.querySelector('.filters')
const sort = document.querySelector('select')
const list = document.querySelector('ul')
const status = document.querySelector('[role="status"]')
const template = document.querySelector('#preview')
let category = 'All'

function preview(video) {
  const card = template.content.firstElementChild.cloneNode(true)
  const poster = card.querySelector('.poster')
  poster.src = `/posters/${video.id}.webp`
  poster.alt = video.title
  if (video.square) card.classList.add('square')

  video.brands.forEach((id, index) => {
    const badge = new Image(28, 28)
    badge.src = `/brands/${id}.webp`
    badge.alt = ''
    if (index === 0 && video.squareLogo) badge.className = 'logo'
    card.querySelector('.brands').append(badge)
  })
  return card
}

// Pack each preview into the shortest column, keeping source order for readers.
function layout() {
  const style = getComputedStyle(list)
  const gap = parseFloat(style.gap)
  const columns = Number(style.getPropertyValue('--columns'))
  const width = (list.getBoundingClientRect().width - gap * (columns - 1)) / columns
  const heights = Array(columns).fill(0)
  for (const card of list.children) {
    const column = heights.indexOf(Math.min(...heights))
    card.style.width = width + 'px'
    card.style.insetInlineStart = column * (width + gap) + 'px'
    card.style.insetBlockStart = heights[column] + 'px'
    heights[column] += width * (card.classList.contains('square') ? 1 : 9 / 16) + gap
  }
  list.style.height = Math.max(gap, ...heights) - gap + 'px'
}

function render() {
  for (const button of filters.children) {
    button.setAttribute('aria-pressed', button.textContent === category)
  }
  const results = videos.filter(video => category === 'All' || video.categories.includes(category))
  if (sort.value === 'Oldest') results.reverse()
  list.replaceChildren(...results.map(preview))
  status.textContent = `${results.length} videos`
  layout()
}

for (const name of ['All', 'AI', 'Developer', 'Design', 'Productivity', 'Consumer', 'Hardware']) {
  const button = document.createElement('button')
  button.textContent = name
  button.onclick = () => {
    category = name
    render()
  }
  filters.append(button)
}
sort.onchange = render
render()
new ResizeObserver(layout).observe(list)
