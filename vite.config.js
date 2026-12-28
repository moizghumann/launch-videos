import { defineConfig } from 'vite'
import { readFile } from 'node:fs/promises'
import { breakdowns, filmList, largePictures, machinePages, packed } from './scripts/film-list.mjs'
import { decide, loadReview } from './scripts/films.mjs'
import { pictures } from './scripts/pictures.mjs'

const json = async name => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'))

async function loadFilms() {
  const sources = { ...(await json('./creator-playback-sources.json')), ...(await json('./playback-sources.json')) }
  // Local media files never leave this computer.
  if (process.env.VITE_CLOUD_DEPLOY === '1') for (const [id, { url }] of Object.entries(sources)) if (url.startsWith('/media/')) delete sources[id]
  return filmList(await json('./live-videos.json'), sources, await json('./launch-tags.json'), await json('./launch-numbers.json'))
}

// The browser gets a short list with only what it shows. Machines get the same list in their own formats.
const VIRTUAL = '\0virtual:films'
const films = {
  name: 'film-list',
  resolveId: id => (id === 'virtual:films' ? VIRTUAL : undefined),
  async load(id) {
    if (id !== VIRTUAL) return
    const list = await loadFilms()
    const { grid, bands, blur, marks } = await pictures(list)
    // A film that was in the catalog twice keeps the address of the copy that's gone.
    const moved = Object.fromEntries((await json('./live-videos.json')).filter(video => video.replacedBy).map(video => [video.id, video.replacedBy]))
    const data = { ...packed(list, moved, marks), grid, blur, sheet: bands.map(({ name }) => '/pictures/' + name) }
    // Browsers read JSON much faster than the same thing as code.
    return `export default JSON.parse(${JSON.stringify(JSON.stringify(data))})`
  },
  async generateBundle() {
    const list = await loadFilms()
    const { bands, cards } = await pictures(list)
    const files = { ...machinePages(list), 'launches.json': JSON.stringify(breakdowns(list)), 'pictures/large.json': JSON.stringify(largePictures(list)), _headers: CACHING }
    for (const { name, file } of [...bands, ...cards]) files['pictures/' + name] = await readFile(file)
    for (const [fileName, source] of Object.entries(files)) this.emitFile({ type: 'asset', fileName, source })
  },
  configureServer(server) {
    server.middlewares.use('/pictures', async (request, response, next) => {
      try {
        const list = await loadFilms()
        const name = decodeURIComponent(request.url.split('?')[0].slice(1))
        if (name === 'large.json') return response.setHeader('content-type', 'application/json').end(JSON.stringify(largePictures(list)))
        const { bands, cards } = await pictures(list)
        const found = [...bands, ...cards].find(picture => picture.name === name)
        if (!found) return next()
        response.setHeader('content-type', name.endsWith('.avif') ? 'image/avif' : 'image/webp')
        response.setHeader('cache-control', 'max-age=600')
        response.end(await readFile(found.file))
      } catch (error) { next(error) }
    })
    server.middlewares.use(async (request, response, next) => {
      const path = request.url.split('?')[0]
      const name = path === '/ai' ? 'ai.html' : path.slice(1)
      if (!['ai.html', 'llms.txt', 'films.json', 'launches.json'].includes(name)) return next()
      try {
        response.setHeader('content-type', { html: 'text/html', txt: 'text/plain', json: 'application/json' }[name.split('.')[1]] + '; charset=utf-8')
        const list = await loadFilms()
        response.end(name === 'launches.json' ? JSON.stringify(breakdowns(list)) : machinePages(list)[name])
      } catch (error) { next(error) }
    })
  },
}

// How long browsers may keep things. Names with a code in them never change what they hold.
const CACHING = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
/pictures/sheet-*
  Cache-Control: public, max-age=31536000, immutable
/pictures/s/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000
/pictures/m/*
  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000
`

// The whole app fits in the page itself, so opening the site takes a single request.
const onePage = {
  name: 'one-page',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    const page = bundle['index.html']
    for (const [name, file] of Object.entries(bundle)) {
      const path = '/' + name.replaceAll('.', '\\.')
      if (file.type === 'chunk') {
        const code = file.code.replace(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--')
        page.source = page.source
          .replace(new RegExp(`\\s*<script type="module"[^>]*src="${path}"></script>`), '')
          .replace('</body>', () => `  <script type="module">${code}</script>\n  </body>`)
      } else if (name.endsWith('.css')) {
        page.source = page.source.replace(new RegExp(`<link rel="stylesheet"[^>]*href="${path}">`), () => `<style>${file.source}</style>`)
      } else continue
      delete bundle[name]
    }
    if (/<script[^>]*src=|<link rel="stylesheet"/.test(page.source)) this.error('Something wasn’t put into the page')
  },
}

// The keep/drop page writes to local files, so it exists only on the local dev server.
const review = {
  name: 'film-review',
  apply: 'serve',
  configureServer(server) {
    let last = Promise.resolve()
    server.middlewares.use('/api/review', async (request, response) => {
      const reply = (code, body) => { response.statusCode = code; response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(body)) }
      try {
        if (request.method === 'GET') return reply(200, await loadReview())
        const origin = request.headers.origin
        if (request.method !== 'POST' || !/^application\/json/.test(request.headers['content-type'] ?? '') || !origin || new URL(origin).host !== request.headers.host) return reply(403, { error: 'Not allowed' })
        let body = ''
        for await (const chunk of request) { body += chunk; if (body.length > 1000) return reply(413, { error: 'Too large' }) }
        const { id, status, founderLed } = JSON.parse(body)
        if (!['kept', 'dropped', 'pending'].includes(status)) return reply(400, { error: 'Unknown choice' })
        // One write at a time, so quick decisions cannot overwrite each other.
        const work = last.then(() => decide(id, status, founderLed))
        last = work.catch(() => {})
        reply(200, await work)
      } catch (error) { reply(500, { error: error.message }) }
    })
    server.middlewares.use((request, _response, next) => {
      // The watcher skips the catalog, so each page load picks up films kept since the last one.
      if (request.headers.accept?.includes('text/html')) {
        const module = server.moduleGraph.getModuleById(VIRTUAL)
        if (module) server.moduleGraph.invalidateModule(module)
      }
      if (request.url === '/review') request.url = '/review.html'
      next()
    })
  },
}

export default defineConfig({
  plugins: [films, review, onePage],
  build: { modulePreload: false, target: 'es2022' },
  // Saved decisions must not reload the page someone is reviewing or watching.
  server: { watch: { ignored: ['**/.review-queue.json*', '**/.startup-queue.json*', '**/.live-videos.tmp', '**/.founders.json*', '**/live-videos.json'] } },
})
