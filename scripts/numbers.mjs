import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { loadCatalog } from './catalog.mjs'
import { openingOf, postOf } from './film-list.mjs'

// Refreshes launch-numbers.json: how far each launch post went, and who passed it on. Everything in it is public.
// A film whose launch post nobody could find gets the numbers of the post it's from, and the site says whose they are.
// It only looks at films that are already in the catalog and tagged in launch-tags.json, and never adds one.
const root = new URL('../', import.meta.url)
const API = 'https://api.fxtwitter.com/'
const LARGE = 100_000 // Followers that make an account a large one.
const PAGES = 10 // Of reposters, about a hundred on each. X shows the newest first.

// Pages about quotes, self-help, memes or sport: a big audience that has nothing to do with the product.
// A page like that is named after its subject. People who only mention one in their bio aren't meant.
const GENERAL = /quotes?\b|_qu$|philos|filosof|psycholog|\bpsy_|stoic|mindful|mind ?(over|haste|set)|haste\b|limitless mind|sabi[ao]|wisdom|memes?\b|manliness|manifest_|men's care|sports?\b|golf|baseball|degen|nosebleed|gambling|big league|history nerd|roman updates|self care|life pad|seek wiser|law of|wealth (inc|pill)|perfect guid|mastering life|power beast|take action|despertar|impactoeterno|mentalidad|culture desk|catch up\b/i
export const general = ({ name, screen_name: handle }) => GENERAL.test(name + ' ' + handle)
const WORKS = /founder|partner|\bceo\b|\bcto\b|\bcmo\b|president|invest|\bvc\b|venture|capital|engineer|design|research|head of|building @|we help founders|it.s time to build/i

// What we keep about one launch.
export function launchOf(post, thread, reposters, hn) {
  const own = post.author.screen_name.toLowerCase()
  const others = reposters.filter(account => account.screen_name.toLowerCase() !== own)
  const large = others.filter(account => account.followers >= LARGE)
  const names = large.filter(account => !general(account))
  const rank = account => (WORKS.test(account.description ?? '') ? 1e10 : 0) + account.followers
  const named = [...new Set([...post.text.matchAll(/(?<![\w/])@(\w{2,15})/g)].map(match => match[1].toLowerCase()))].filter(handle => handle !== own)
  const passed = new Set(others.map(account => account.screen_name.toLowerCase()))
  const after = thread.filter(({ created_timestamp: at }) => at >= post.created_timestamp)
  return {
    views: post.views, likes: post.likes, reposts: post.retweets, quotes: post.quotes, replies: post.replies, saves: post.bookmarks ?? 0,
    followers: post.author.followers,
    posts: Math.max(1, after.length),
    ...(after.length > 1 && { next: after[1].created_timestamp - post.created_timestamp }),
    seen: others.length,
    names: names.length,
    pages: large.length - names.length,
    ...(names.length && { by: names.sort((a, b) => rank(b) - rank(a)).slice(0, 6).map(account => [account.screen_name, account.followers]) }),
    ...(named.length && { named: named.length, thanked: named.filter(handle => passed.has(handle)).length }),
    ...(hn && { hn }),
  }
}

async function ask(path) {
  for (let again = 2; ; again--) {
    const response = await fetch(API + path, { headers: { 'user-agent': 'launch-numbers/1.0' }, signal: AbortSignal.timeout(20_000) }).catch(() => null)
    if (response?.ok) return response.json()
    if (!again || (response && response.status < 500 && response.status !== 429)) throw new Error(`${path}: ${response?.status ?? 'no answer'}`)
    await wait(3000)
  }
}

// Now and then a post is missing from one list and there in the other.
async function read(id) {
  try { return (await ask('status/' + id)).tweet } catch (error) {
    const { status } = await ask('2/thread/' + id)
    if (!status) throw error
    return { ...status, retweets: status.reposts }
  }
}

// Only how it was received: whoever made a film, or put money into it, didn't run its launch.
const received = ({ views, likes, retweets: reposts, quotes, replies, bookmarks, author }) => ({ views: views ?? 0, likes, reposts, quotes: quotes ?? 0, replies, saves: bookmarks ?? 0, followers: author.followers })

// What YouTube's own page says about a film nobody could find on X. It leaves out likes when a channel hides them.
export function countsOf(page) {
  const count = pattern => Number((page.match(pattern)?.[1] ?? '0').replaceAll(',', ''))
  const views = count(/"originalViewCount":"?(\d+)/)
  return views ? { views, likes: count(/along with ([\d,]+) other people/) } : null
}
async function watch(id) {
  // YouTube sometimes wants proof that a visitor is human. Then the film keeps the numbers it had.
  const response = await fetch('https://www.youtube.com/watch?hl=en&v=' + id, { headers: { 'accept-language': 'en' }, redirect: 'manual', signal: AbortSignal.timeout(20_000) })
  const counts = response.ok && countsOf(await response.text())
  if (!counts) throw new Error('YouTube didn’t show its numbers')
  return counts
}

async function look({ id, linked }, by, { hn, open } = {}) {
  const tweet = await read(id)
  if (by === 'studio' || by === 'backer' || !tweet.views) return received(tweet)
  const { thread } = await ask('2/thread/' + id)
  const found = new Map()
  let cursor = ''
  for (let page = 0; page < PAGES && found.size < tweet.retweets; page++) {
    const { results = [], cursor: next } = await ask(`2/status/${id}/reposts?count=100${cursor && '&cursor=' + encodeURIComponent(cursor)}`)
    const before = found.size
    for (const account of results) found.set(account.screen_name, account)
    cursor = next?.bottom
    if (!cursor || found.size === before) break
  }
  const video = tweet.media?.videos?.[0]
  return { ...launchOf(tweet, thread ?? [], [...found.values()], hn), ...((linked || open) && { open: openingOf(tweet.text) }), ...(linked && video && { seconds: Math.round(video.duration) }) }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = new URL('launch-numbers.json', root)
  const load = async name => JSON.parse(await readFile(new URL(name, root), 'utf8'))
  const [videos, tags, numbers] = [await loadCatalog(), await load('launch-tags.json'), await load('launch-numbers.json')]
  const only = process.argv.slice(2)
  const posted = videos.filter(video => !video.excludedFromCatalog && postOf(video))
  const tube = videos.filter(video => !video.excludedFromCatalog && !postOf(video) && video.source === 'youtube')
  const waiting = [...posted.filter(({ id }) => tags[id]), ...tube].filter(({ id }) => !only.length || only.includes(id))
  const untagged = posted.filter(({ id }) => !tags[id])
  let failed = 0
  // Three at a time: the service is free and shared.
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let video; (video = waiting.shift());) {
      try { numbers.posts[video.id] = postOf(video) ? await look(postOf(video), tags[video.id].by, numbers.posts[video.id]) : await watch(video.id.slice(3)) } catch (error) {
        failed++
        console.warn(video.title, error.message)
      }
    }
  }))
  if (!only.length) numbers.checked = new Date().toISOString().slice(0, 10)
  await writeFile(file, '{\n"checked": ' + JSON.stringify(numbers.checked) + ',\n"posts": {\n' + Object.entries(numbers.posts).map(([id, launch]) => JSON.stringify(id) + ': ' + JSON.stringify(launch)).join(',\n') + '\n}\n}\n')
  console.log(`Numbers for ${Object.keys(numbers.posts).length} films.${failed ? ` ${failed} kept their old ones.` : ''}`)
  if (untagged.length) console.log('Not in launch-tags.json yet, so without numbers: ' + untagged.map(({ title }) => title).join(', '))
}
