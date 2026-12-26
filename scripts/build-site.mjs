import { spawnSync } from 'node:child_process'
import { readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
const site = new URL('../.site-build/', import.meta.url)

export function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env })
  if (result.error || result.status !== 0) throw new Error(command + ' failed')
}

// Visits are counted in Cloudflare Web Analytics under launch.moiz.fyi, apart from moiz.fyi, and nowhere but on that address.
// The counter waits for a quiet moment after the page has loaded. Its token is public: every visitor's browser gets it.
const counter = `<script>
if (location.hostname === 'launch.moiz.fyi') addEventListener('load', () => (window.requestIdleCallback ?? setTimeout)(() => {
  const script = document.createElement('script')
  script.src = 'https://static.cloudflareinsights.com/beacon.min.js'
  script.dataset.cfBeacon = '{"token":"40d8cb723c8241d09458430d887c8ed6"}'
  document.body.append(script)
}))
</script>
`

export function withCounter(html) {
  const end = html.lastIndexOf('</body>')
  if (end < 0) throw new Error('This page has no end to put the visit counter at')
  return html.slice(0, end) + counter + html.slice(end)
}

// Builds the site as it is published, in .site-build, with nothing in it that the site doesn't use.
export async function buildSite() {
  run('npm', ['run', 'build', '--', '--outDir', '.site-build', '--emptyOutDir'], { ...process.env, VITE_CLOUD_DEPLOY: '1' })
  // Media is served by the independently configured storage URLs. Private local originals never leave this computer.
  // The font is for the review page, which is never published.
  for (const name of ['media/', 'brands/', 'InterVariable.woff2', 'Inter-LICENSE.txt']) await rm(new URL(name, site), { recursive: true, force: true })
  for (const name of ['index.html', 'ai.html']) {
    const page = new URL(name, site)
    await writeFile(page, withCounter(await readFile(page, 'utf8')))
  }
  // Of the pictures saved in the project, only those that films up close still use.
  const used = new Set(JSON.parse(await readFile(new URL('pictures/large.json', site), 'utf8')))
  const posters = new URL('posters/', site)
  for (const file of await readdir(posters)) if (!used.has('/posters/' + file)) await rm(new URL(file, posters))
}
