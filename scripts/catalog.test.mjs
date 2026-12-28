import test from 'node:test'
import assert from 'node:assert/strict'
import {normalize,classify,categories,launchEligibility} from './catalog.mjs'
import { filmList } from './film-list.mjs'
import {readFile} from 'node:fs/promises'

test('the live catalog contains real, uniquely sourced launch records',async()=>{
  const rows=JSON.parse(await readFile(new URL('../live-videos.json',import.meta.url),'utf8'))
  assert(rows.length>=100)
  assert.equal(new Set(rows.map(v=>v.id)).size,rows.length)
  assert.equal(new Set(rows.map(v=>v.posterUrl)).size,rows.length)
  for(const v of rows){
    if (v.source === 'creator') {
      assert(/^creator-[\w-]+$/.test(v.id))
      assert(new URL(v.sourceUrl).protocol === 'https:')
      assert(v.startup ? v.posterUrl === '/posters/' + v.id + '.jpg' : new URL(v.posterUrl).protocol === 'https:')
      assert(v.title && v.author.name && v.categories.length)
      continue
    }
    if (v.source === 'youtube') {
      assert(/^yt-[\w-]{11}$/.test(v.id))
      assert(v.sourceUrl.endsWith('v=' + v.id.slice(3)))
      assert(new URL(v.posterUrl).hostname === 'i.ytimg.com')
      assert(v.title && v.author.name)
      continue
    }
    assert(/^x-\d+$/.test(v.id))
    assert(v.title&&v.description&&v.author.handle&&v.duration>0)
    assert(v.sourceUrl.endsWith('/status/'+v.id.slice(2)))
    assert(v.posterUrl==='/posters/'+v.id+'.jpg'||new URL(v.posterUrl).hostname==='pbs.twimg.com')
    assert(/^video(-cf)?\.twimg\.com$/.test(new URL(v.videoUrl).hostname))
    assert(v.categories.length&&v.categories.every(tag=>categories.includes(tag)))
  }
})

// Until someone names it, a film is called by the first line of its post.
test('every film is named after its product, not with a sentence from its post', async () => {
  const rows = JSON.parse(await readFile(new URL('../live-videos.json', import.meta.url), 'utf8'))
  const names = rows.filter(video => !video.excludedFromCatalog).map(video => video.title)
  const sentence = /\b(we|our|is|are|can|world.s|launch videos?)\b/i
  assert.deepEqual(names.filter(name => name.length > 45 || sentence.test(name)), [])
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), [], 'two films share a name')
})

// Many posts are by whoever made the film, and talk about that. What a founder needs to read is what the product does.
test('every description is about the product, not about the video or the money raised', async () => {
  const rows = JSON.parse(await readFile(new URL('../live-videos.json', import.meta.url), 'utf8'))
  const video = /\b(launch (video|film)s?|brand film|great video)\b|\bvideos? (we|i)\b|^by /i
  const money = /\b(raised|seed round|series [a-e]\b|led by|backed by)\b/i
  assert.deepEqual(filmList(rows).filter(film => video.test(film.note) || money.test(film.note)).map(film => film.name), [])
  // On a phone's list only the start of it shows, so a line written by hand is short and gets to the point.
  assert.deepEqual(rows.filter(({ note }) => note !== undefined && !/^[\p{Lu}\d].{18,138}\.$/u.test(note)).map(({ title }) => title), [])
})

test('normalizer rejects unavailable metadata and non-X media hosts',()=>{
  assert.equal(normalize({status:'NO_VIDEO'}),null)
  assert.equal(normalize({status:'OK',id:'1234567890123',author:{handle:'example'},media:[{type:'video',imageUrl:'https://example.org/image.jpg',videoUrl:'https://example.org/video.mp4'}]}),null)
})

test('local classifier excludes interviews, URL-only launch keywords and timestamped media',()=>{
  const author={name:'Example',handle:'example'}
  assert.equal(classify({author,description:'See how this works: https://example.org/introducing-tool'}),null)
  assert.equal(classify({author,description:'Meet the scientists. Introducing an episode of our podcast.'}),null)
  assert.equal(classify({author,description:'What would you do?\n7:52 Introducing a topic'}),null)
  assert.equal(classify({author,description:'Introducing a new AI model.'}).title,'a new AI model')
  assert(classify({author,description:'Introducing our new design toolkit.'}).categories.includes('Design'))
})

test('discovery rejects weekly roundups, integration demos and routine feature announcements', () => {
  const author = { name: 'Replit', handle: 'replit' }
  for (const description of [
    'This Week in Replit\nIntroducing Replit Missions.',
    'Launch @GoogleAds with your Replit Agent.',
    'Introducing our new integration.',
    'Introducing our new creator program.',
    'What’s new in the Webflow MCP',
    'Introducing a new feature in Agent',
  ]) {
    const video = { author, description }
    assert.equal(launchEligibility(video), false, description)
    assert.equal(classify(video), null, description)
  }
  assert.equal(launchEligibility({ author, description: 'Introducing Replit Desktop, our new app.' }), true)
  assert.equal(launchEligibility({ author, description: 'Introducing a new AI model.' }), true)
})
