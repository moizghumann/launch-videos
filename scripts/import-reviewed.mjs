import {readFile} from 'node:fs/promises'
import {normalize,classify,mergeCatalog} from './catalog.mjs'
const [,,path,reviewPath] = process.argv
if(!path||!reviewPath) throw new Error('Usage: node scripts/import-reviewed.mjs dataset.json reviewed.json')
const rows = JSON.parse(await readFile(path,'utf8'))
const reviewed = JSON.parse(await readFile(reviewPath,'utf8'))
const entries = rows.map(normalize).filter(Boolean).filter(v=>Object.hasOwn(reviewed,v.id)).map(video=>({
  ...video,...classify(video,true),title:reviewed[video.id],
}))
const catalog = await mergeCatalog(entries)
console.log({input:rows.length,validReviewed:entries.length,catalog:catalog.length})
