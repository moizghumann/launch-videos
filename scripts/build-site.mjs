import { spawnSync } from 'node:child_process'
import { readFile, readdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('../', import.meta.url))
const site = new URL('../.site-build/', import.meta.url)

export function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env })
  if (result.error || result.status !== 0) throw new Error(command + ' failed')
}

// Builds the site as it is published, in .site-build, with nothing in it that the site doesn't use.
export async function buildSite() {
  run('npm', ['run', 'build', '--', '--outDir', '.site-build', '--emptyOutDir'], { ...process.env, VITE_CLOUD_DEPLOY: '1' })
  // Media is served by the independently configured storage URLs. Private local originals never leave this computer.
  // The font is for the review page, which is never published.
  for (const name of ['media/', 'brands/', 'InterVariable.woff2', 'Inter-LICENSE.txt']) await rm(new URL(name, site), { recursive: true, force: true })
  // Of the pictures saved in the project, only those that films up close still use.
  const used = new Set(JSON.parse(await readFile(new URL('pictures/large.json', site), 'utf8')))
  const posters = new URL('posters/', site)
  for (const file of await readdir(posters)) if (!used.has('/posters/' + file)) await rm(new URL(file, posters))
}
