import { buildSite, run } from './build-site.mjs'

await buildSite()
run('npx', ['--no-install', 'wrangler', 'deploy', '--config', 'wrangler.site.jsonc'])
