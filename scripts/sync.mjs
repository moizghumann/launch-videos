import { ACTORS, budget, startRun, waitForRun, dataset } from './apify.mjs'
import { launchQueries } from './sources.mjs'
import { normalize, loadCatalog } from './catalog.mjs'
import { fill, suggest } from './films.mjs'
import { classifyBatch } from './classifier.mjs'
import { syncMedia } from './media-sync.mjs'
import { syncYouTube } from './youtube.mjs'
import { syncCreatorSources } from './creator-sources.mjs'
import { archiveStaged } from './archive-staged.mjs'
import { open, unlink, readFile, writeFile, rename } from 'node:fs/promises'

const lockPath = new URL('../.sync.lock', import.meta.url)
const seenPath = new URL('../.sync-seen.json', import.meta.url)
async function loadSeen() {
  try { return new Set(JSON.parse(await readFile(seenPath,'utf8'))) }
  catch (error) { if (error.code === 'ENOENT') return new Set(); throw error }
}
async function saveSeen(seen) {
  const temporary = new URL('../.sync-seen.tmp', import.meta.url)
  await writeFile(temporary,JSON.stringify([...seen])+'\n')
  await rename(temporary,seenPath)
}

let lock
try { lock = await open(lockPath,'wx') }
catch (error) {
  if (error.code !== 'EEXIST') throw error
  const owner = Number(await readFile(lockPath,'utf8'))
  if (!Number.isInteger(owner) || owner <= 0) throw new Error('Unrecognized sync lock; inspect .sync.lock.')
  let running = true
  try { process.kill(owner,0) } catch (e) { if(e.code==='ESRCH') running=false; else throw e }
  if(running) throw new Error('A sync is already running.')
  await unlink(lockPath)
  lock = await open(lockPath,'wx')
}
await lock.writeFile(String(process.pid))
try {
  if (process.env.CATALOG_DISCOVERY_PAUSED === '1' && !process.argv.includes('--discover')) {
    console.log('Catalog discovery paused; syncing existing playback sources only.')
  } else {
    await syncYouTube().catch(error => console.error('YouTube sync deferred:', error.message))
    console.log('Free-credit usage before sync:', await budget())
    const backfill = process.argv.includes('--backfill')
    const since = new Date(Date.now()-(backfill ? 90 : 7)*86400000).toISOString().slice(0,10)
    const discovery = await startRun(ACTORS.lance,{searchQueries:launchQueries(since),sort:'latest',maxResults:backfill ? 140 : 19})
    const run = await waitForRun(discovery.id)
    const rows = await dataset(run)
    const seen = await loadSeen()
    const existing = new Set((await loadCatalog()).map(v=>v.id))
    const ids = [...new Set(rows.filter(r=>r.success && /^\d{12,24}$/.test(r.tweetId??'') && !existing.has('x-'+r.tweetId) && !seen.has(r.tweetId)).map(r=>r.tweetId))]
    if (!ids.length) console.log('No new candidate posts; existing catalog retained.')
    else {
      const lookup = await startRun(ACTORS.videoLookup,{tweets:ids,videoOnly:true,skipMissing:false,threadDepth:0})
      const enriched = await dataset(await waitForRun(lookup.id))
      const valid = enriched.map(normalize).filter(Boolean)
      const classified = await classifyBatch(valid)
      const accepted = classified.filter(r=>r.decision).map(({video,decision})=>({...video,...decision}))
      const toReview = await suggest(accepted, 'sync')
      for (const result of enriched) {
        const id = result.id || result.input
        if (['OK','NO_VIDEO'].includes(result.status) && /^\d{12,24}$/.test(id??'')) seen.add(id)
      }
      await saveSeen(seen)
      console.log({discovered:rows.length,uniqueNew:ids.length,validVideos:valid.length,accepted:accepted.length,toReview})
    }
    await fill()
    console.log('Free-credit usage after sync:', await budget())
  }
} finally {
  await syncCreatorSources().catch(error => console.error('Creator source sync deferred:', error.message))
  await syncMedia().catch(error => console.error('Media sync deferred:', error.message))
  if (process.env.MEDIA_ARCHIVE === 'apify') await archiveStaged().catch(error => console.error('Private archive deferred:', error.message))
  await lock.close()
  await unlink(lockPath)
}
