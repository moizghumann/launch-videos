// Puts the built site on a temporary public Cloudflare address, to try it on a phone. Ctrl+C takes it down.
import { spawn, spawnSync } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
if (spawnSync('cloudflared', ['--version']).error) {
  console.error('cloudflared is missing. Install it with: brew install cloudflared')
  process.exit(1)
}
// The built site, not the dev server: that one has the review page, which can change the catalog.
const build = spawnSync('npm', ['run', 'build', '--', '--outDir', '.site-build', '--emptyOutDir'], { cwd: root, stdio: 'inherit', env: { ...process.env, VITE_CLOUD_DEPLOY: '1' } })
if (build.status !== 0) process.exit(1)
// Private local originals never leave this computer.
for (const directory of ['media', 'brands']) await rm(new URL('../.site-build/' + directory + '/', import.meta.url), { recursive: true, force: true })

const server = await preview({ root, build: { outDir: '.site-build' }, preview: { host: '127.0.0.1', port: 4180 } })
const { port } = server.httpServer.address()
const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--http-host-header', 'localhost', '--url', 'http://127.0.0.1:' + port], { stdio: ['ignore', 'pipe', 'pipe'] })
let log = ''
let found = false
const read = chunk => {
  if (found) return
  log += chunk
  const link = log.match(/https:\/\/(?!api\.)[\w-]+\.trycloudflare\.com/)?.[0]
  if (!link) return
  found = true
  console.log(`\nOpen this on your phone (give it a few seconds):\n\n  ${link}\n\nAnyone with the link can see it. Keep this window open and the computer awake. Ctrl+C stops it.\n`)
}
tunnel.stdout.on('data', read)
tunnel.stderr.on('data', read)
tunnel.on('exit', code => {
  if (!found) console.error('The tunnel didn’t start:\n' + log)
  process.exit(code ?? 0)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => tunnel.kill())
