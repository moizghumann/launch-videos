import { readFile, writeFile, rename } from 'node:fs/promises'
import { configuredPlaybackSource } from './playback-source.mjs'

const [,, id, url, attribution] = process.argv
if (!id || !url) {
  throw new Error('Usage: npm run video:source -- <video-id> <HTTPS video URL or /media/file.mp4> [source attribution]')
}
const catalog = JSON.parse(await readFile(new URL('../live-videos.json', import.meta.url), 'utf8'))
const fixtures = JSON.parse(await readFile(new URL('../videos.json', import.meta.url), 'utf8'))
if (![...catalog, ...fixtures].some(video => video.id === id)) throw new Error('Unknown catalog video ID.')
const path = new URL('../playback-sources.json', import.meta.url)
const values = JSON.parse(await readFile(path, 'utf8'))
values[id] = { url, ...(attribution ? { attribution } : {}) }
if (!configuredPlaybackSource({ id }, values)) throw new Error('Use an HTTPS media URL or a local /media/ MP4 or WebM path.')
const temporary = new URL('../.playback-sources.tmp', import.meta.url)
await writeFile(temporary, JSON.stringify(values, null, 2) + '\n')
await rename(temporary, path)
console.log('Native playback source saved for', id)
