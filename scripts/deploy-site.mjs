import { spawnSync } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env })
  if (result.error || result.status !== 0) throw new Error(command + ' failed')
}

run('npm', ['run', 'build', '--', '--outDir', '.site-build', '--emptyOutDir'], { ...process.env, VITE_CLOUD_DEPLOY: '1' })
// Media is served by the independently configured storage URLs. Never deploy private local originals.
for (const directory of ['media', 'posters', 'brands']) {
  await rm(new URL('../.site-build/' + directory + '/', import.meta.url), { recursive: true, force: true })
}
run('npx', ['--no-install', 'wrangler', 'deploy', '--config', 'wrangler.site.jsonc'])
