#!/usr/bin/env node
import {appendFileSync, writeFileSync} from 'node:fs'

const args = process.argv.slice(2)
const arg = key => args[args.indexOf(key)+1]
const file = arg('-logFile')
const word = arg('-executeMethod').split('.').at(-1).toLowerCase()
const secret = 'token-SECRET-123 · fake.person@example.invalid · ' + ['', 'Users', 'secret', 'Desktop', 'secret'].join('/')
const mode = process.env.TEST_MODE
const ok = 'HUMMER_OK ' + word
appendFileSync('calls.ndjson', JSON.stringify(args)+'\n')
console.log(secret, ok)
console.error(secret)
writeFileSync(file, 'mock '+secret+'\r\n')
const line = message => appendFileSync(file, message+'\r\n')
switch (mode) {
  case 'ok': line(ok); break
  case 'wrong': line('HUMMER_OK incorrect'); break
  case 'prefix': line('echo '+ok); line(ok+' '+secret); break
  case 'parity':
    line('[Licensing::Module] Error: Access token is unavailable, failed to update')
    line('[Licensing::Client] Successfully updated license')
    line('InvalidOperationException: Adventure parity: '+secret)
    process.exitCode=1
    break
  case 'failed': line(ok); process.exitCode=9; break
  case 'empty': break
  case 'shader': line("Shader error in 'Hummer/Campus': "+secret); line(ok); break
  case 'shader-late': line(ok); line("[Worker4] Shader error in 'Hummer/Campus': "+secret); break
  case 'shader-warning': line("Shader warning in 'Hummer/Campus': "+secret); line(ok); break
  case 'compiler-late': line(ok); line('error CS0433: '+secret); break
  case 'compile-zero': line('Assets/Private.cs(5,1): error CS0176: '+secret); line(ok); break
  case 'canceled': line(ok); line("Build completed with a result of 'Cancelled'"); break
  case 'compiler': line('Assets/Private.cs(5,1): error CS0165 '+secret); process.exitCode=1; break
  case 'license': line('No valid Unity license found '+secret); process.exitCode=1; break
  case 'busy': case 'hard':
    process.on('SIGTERM', () => { if (mode==='busy') {line(ok); process.exit(0)} })
    writeFileSync('ready', '')
    setInterval(()=>{}, 1000)
    break
  default: process.exitCode=1
}
