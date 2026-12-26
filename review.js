import { playback } from './scripts/playback-source.mjs'

const $ = selector => document.querySelector(selector)
const history = []
let queue = (await (await fetch('/api/review')).json()).filter(film => film.status === 'pending')
let busy = false

function show() {
  const film = queue[0]
  $('#film').hidden = !film
  $('#empty').hidden = Boolean(film)
  $('#undo-last').hidden = Boolean(film) || !history.length
  $('#undo').hidden = !history.length
  $('#left').textContent = film ? queue.length + ' to review' : ''
  const media = $('.detail-media')
  media.replaceChildren()
  if (!film) return
  const { record } = film
  media.style.setProperty('--detail-ratio', Math.max(record.width / record.height, 1))
  const frame = document.createElement('iframe')
  frame.className = 'detail-embed ready'
  frame.title = record.title
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'
  frame.src = playback(record, {}).url
  const poster = new Image()
  poster.className = 'detail-poster'
  poster.src = record.posterUrl
  poster.alt = ''
  frame.classList.remove('ready')
  frame.onload = () => frame.classList.add('ready')
  media.append(poster, frame)
  $('#video-title').textContent = record.title
  $('#meta').textContent = [record.author.name + ' (@' + record.author.handle + ')', record.duration && record.duration + 's', film.views > 0 && Number(film.views).toLocaleString('en') + ' views', film.likesPerThousand < 0.7 && 'few likes for its views, may be promoted'].filter(Boolean).join(' · ')
  $('#founder').checked = record.categories.includes('Founder-led')
  $('.review-text').textContent = record.description
  $('#source').href = record.sourceUrl
  $('#source').textContent = record.source === 'youtube' ? 'Open on YouTube' : 'Open on X'
}

async function choose(film, status) {
  if (busy || !film) return
  busy = true
  $('#error').textContent = ''
  try {
    const response = await fetch('/api/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: film.record.id, status, ...(status === 'kept' && { founderLed: $('#founder').checked }) }) })
    if (!response.ok) throw new Error((await response.json()).error)
    if (status === 'pending') { history.pop(); queue.unshift(film) } else { film.record.categories = (await response.json()).record.categories; queue.shift(); history.push(film) }
    show()
  } catch (error) { $('#error').textContent = 'Could not save that choice: ' + error.message }
  busy = false
}

$('#keep').onclick = () => choose(queue[0], 'kept')
$('#drop').onclick = () => choose(queue[0], 'dropped')
$('#undo').onclick = $('#undo-last').onclick = () => choose(history.at(-1), 'pending')
document.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
  const action = { k: '#keep', d: '#drop', u: '#undo', f: '#founder' }[event.key.toLowerCase()]
  if (action && !$(action).hidden) $(action).click()
})
show()
