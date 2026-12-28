import { createHash } from 'node:crypto'
import { access, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import sharp from 'sharp'

// Prepares the wall's pictures: every film on one small sheet, and a card of its own in two sizes.
// The results stay in the ignored .pictures folder, so only new films cost anything.
const root = new URL('../', import.meta.url)
const cache = new URL('.pictures/', root)
const VERSION = 1 // Raise this when anything below changes how a picture looks.
const BLUR = [16, 9]
const TILES = [[192, 108], [160, 90], [128, 72]] // The largest that fits.
const LARGEST = 4096 // What nearly every graphics chip can hold in one picture.
const BAND = 3 // The sheet comes in bands of this many rows, so no single one is slow to unpack.
const CARDS = { s: [640, 360, 62], m: [960, 540, 64] }

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 10)
// What a film's cards are saved as. A picture from the project can be swapped for a better one
// at the same address, so there what's in it counts too.
export const nameFor = ({ id, picture, ratio }, content) =>
  hash([VERSION, id, picture, ratio, ...(content ? [createHash('sha256').update(content).digest('hex')] : [])])
const exists = url => access(url).then(() => true, () => false)

// How the sheet is divided. The number of columns rarely changes, so that adding a film leaves most bands as they were.
export function gridFor(total) {
  for (const [w, h] of TILES) {
    for (let columns = 14; columns * w <= LARGEST; columns += 7) {
      const bands = Math.max(1, Math.ceil(total / columns / BAND))
      if (bands * BAND * h <= LARGEST) return { columns, rows: bands * BAND, w, h, band: BAND, bands }
    }
  }
  throw new Error(`${total} films don’t fit on one sheet`)
}

async function original(address) {
  if (address.startsWith('/')) return readFile(new URL('public' + address, root))
  const response = await fetch(address, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error('HTTP ' + response.status)
  return Buffer.from(await response.arrayBuffer())
}

// The picture's middle, in the film's own shape. Some hosts add bars or crop differently.
async function framed(source, ratio) {
  const image = sharp(source).removeAlpha()
  const { width, height } = await image.metadata()
  const [w, h] = width / height > ratio ? [Math.round(height * ratio), height] : [width, Math.round(width / ratio)]
  const { data, info } = await image
    .extract({ left: Math.floor((width - w) / 2), top: Math.floor((height - h) / 2), width: w, height: h })
    .raw().toBuffer({ resolveWithObject: true })
  return () => sharp(data, { raw: { width: w, height: h, channels: info.channels } })
}

async function prepare({ id, ratio, picture }, place) {
  const files = Object.keys(CARDS).map(size => place(id, size + '.webp'))
  const tile = place(id, 'tile')
  if ((await Promise.all([...files, tile].map(exists))).every(Boolean)) return
  const film = await framed(await original(picture), ratio)
  await Promise.all(Object.values(CARDS).map(async ([width, height, quality], i) =>
    writeFile(files[i], await film().resize(width, height, { fit: 'cover' }).webp({ quality, effort: 5 }).toBuffer())))
  // The whole film squeezed into the tile, so its edges are there too when it opens. Written last: it marks the film as done.
  await writeFile(tile, await film().resize(...TILES[0], { fit: 'fill' }).png().toBuffer())
}

async function sheet(tiles, columns, rows, [w, h]) {
  const placed = await Promise.all(tiles.map(async (file, i) => file && {
    input: await sharp(file).resize(w, h, { fit: 'fill' }).toBuffer(),
    left: (i % columns) * w,
    top: Math.floor(i / columns) * h,
  }))
  return sharp({ create: { width: columns * w, height: rows * h, channels: 3, background: '#211f1d' } }).composite(placed.filter(Boolean))
}

// `films` are { id, ratio, picture }, newest first. On the sheet the oldest comes first.
// Returns how the sheet is divided, its bands as files, the blurred sheet as a data address, where each card is,
// and a mark of what's in the pictures that can change.
export async function pictures(films, log = console.log) {
  await mkdir(cache, { recursive: true })
  const own = new Map(await Promise.all(films.filter(({ picture }) => picture.startsWith('/'))
    .map(async ({ id, picture }) => [id, await original(picture).catch(() => null)])))
  const names = new Map(films.map(film => [film.id, nameFor(film, own.get(film.id))]))
  const place = (id, kind) => new URL(names.get(id) + '-' + kind, cache)
  const queue = [...films]
  const missing = new Set()
  let last = Date.now()
  await Promise.all(Array.from({ length: availableParallelism() * 2 }, async () => {
    while (queue.length) {
      const film = queue.shift()
      try { await prepare(film, place) } catch (error) {
        missing.add(film.id)
        log(`No picture for ${film.id}: ${error.message}`)
      }
      if (Date.now() - last < 5000) continue
      last = Date.now()
      log(`Preparing pictures, ${queue.length} films to go…`)
    }
  }))
  if (missing.size > films.length * 0.05) throw new Error('Too many pictures are missing. Check the connection and try again.')

  const grid = gridFor(films.length)
  const slots = films.map(({ id }) => id).reverse()
  const tileOf = id => (missing.has(id) ? null : readFile(place(id, 'tile')))
  const nameOf = id => (missing.has(id) ? 0 : names.get(id))
  const each = grid.columns * grid.band
  const bands = await Promise.all(Array.from({ length: grid.bands }, async (_, i) => {
    const inside = slots.slice(i * each, (i + 1) * each)
    const name = `sheet-${hash([grid.columns, grid.w, inside.map(nameOf)])}.avif`
    const file = new URL(name, cache)
    if (!(await exists(file))) {
      const band = await sheet(await Promise.all(inside.map(tileOf)), grid.columns, grid.band, [grid.w, grid.h])
      await writeFile(file, await band.avif({ quality: 42, effort: 5 }).toBuffer())
    }
    return { name, file }
  }))
  const blurred = new URL(`blur-${hash([grid.columns, slots.map(nameOf)])}.webp`, cache)
  if (!(await exists(blurred))) {
    const whole = await sheet(await Promise.all(slots.map(tileOf)), grid.columns, grid.rows, BLUR)
    await writeFile(blurred, await whole.webp({ quality: 30, effort: 6 }).toBuffer())
  }
  await tidy([blurred, ...bands.map(({ file }) => file)])
  return {
    grid,
    bands,
    blur: 'data:image/webp;base64,' + (await readFile(blurred)).toString('base64'),
    marks: Object.fromEntries([...own.keys()].map(id => [id, names.get(id).slice(0, 6)])),
    cards: Object.keys(CARDS).flatMap(size => films.filter(({ id }) => !missing.has(id)).map(({ id }) => ({ name: `${size}/${id}.webp`, file: place(id, size + '.webp') }))),
  }
}

// Sheets from a month ago aren't coming back.
async function tidy(current) {
  const kept = new Set(current.map(String))
  for (const name of await readdir(cache)) {
    const file = new URL(name, cache)
    if (!/^(sheet|blur)-/.test(name) || kept.has(String(file))) continue
    if (Date.now() - (await stat(file)).mtimeMs > 30 * 864e5) await rm(file)
  }
}
