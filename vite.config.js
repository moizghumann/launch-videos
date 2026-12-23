import { defineConfig } from 'vite'
import { readFile } from 'node:fs/promises'
import { filmList, machinePages } from './scripts/film-list.mjs'
import { decide, loadReview } from './scripts/films.mjs'

const json = async name => JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'))

async function loadFilms() {
  const sources = { ...(await json('./creator-playback-sources.json')), ...(await json('./playback-sources.json')) }
  // Local media files never leave this computer.
  if (process.env.VITE_CLOUD_DEPLOY === '1') for (const [id, { url }] of Object.entries(sources)) if (url.startsWith('/media/')) delete sources[id]
  return filmList(await json('./live-videos.json'), sources)
}

// The browser gets a short list with only what it shows. Machines get the same list in their own formats.
const VIRTUAL = '\0virtual:films'
const films = {
  name: 'film-list',
  resolveId: id => (id === 'virtual:films' ? VIRTUAL : undefined),
  load: async id => (id === VIRTUAL ? 'export default ' + JSON.stringify(await loadFilms()) : undefined),
  async generateBundle() {
    for (const [fileName, source] of Object.entries(machinePages(await loadFilms()))) this.emitFile({ type: 'asset', fileName, source })
  },
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      const path = request.url.split('?')[0]
      const name = path === '/ai' ? 'ai.html' : path.slice(1)
      if (!['ai.html', 'llms.txt', 'films.json'].includes(name)) return next()
      try {
        response.setHeader('content-type', { html: 'text/html', txt: 'text/plain', json: 'application/json' }[name.split('.')[1]] + '; charset=utf-8')
        response.end(machinePages(await loadFilms())[name])
      } catch (error) { next(error) }
    })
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
  plugins: [films, review],
  // Saved decisions must not reload the page someone is reviewing or watching.
  server: { watch: { ignored: ['**/.review-queue.json*', '**/.startup-queue.json*', '**/.live-videos.tmp', '**/.founders.json*', '**/live-videos.json'] } },
})
