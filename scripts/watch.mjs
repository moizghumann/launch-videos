import {spawn} from 'node:child_process'
const interval = 12*60*60*1000
let active = null
function run() {
  if (active) return
  active = spawn(process.execPath,['scripts/sync.mjs'],{stdio:'inherit',env:process.env})
  active.once('exit',()=>{active=null})
}
run()
const timer = setInterval(run,interval)
for (const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{clearInterval(timer);active?.kill('SIGTERM');process.exit(0)})
