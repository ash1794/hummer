// node tests/blender.mjs
// Exercise the public CLI without launching Blender or touching the game.
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {appendFileSync,chmodSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,
  readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {setTimeout as pause} from 'node:timers/promises'
import {checkModel} from './studio/model.mjs'

const dir=mkdtempSync(join(tmpdir(),'coat-check-'))
const path=file=>join(dir,file),write=(file,data)=>writeFileSync(path(file),data)
const read=file=>readFileSync(path(file),'utf8')
const calls=()=>existsSync(path('count'))?read('count').length:0
const receipt='checks/engine/blender.json',mesh='model/hummer-coat.glb',atlas='model/coat-atlas.webp'
const stage='model/build/hummer-coat.glb',ink='model/build/coat-atlas.webp'
let version='4.5.18'
const options=env=>({cwd:dir,encoding:'utf8',env:{...process.env,BLENDER:path('fake blender'),
  COUNT:path('count'),TEST_VERSION:version,SKIP_ATLAS:'',BREAK_BUILD:'',EDIT_SOURCE:'',SLOW:'',PROBE:'',...env}})
function run(args=[],env={},ok=true,preload=[]){
  const result=spawnSync(process.execPath,[...preload,'production/blender.mjs',...args],options(env))
  const summary=result.stdout+result.stderr
  assert.equal(result.status===0,ok,summary)
  assert(summary.length<550&&summary.trim().split('\n').length<=2,'unbounded summary')
  assert(!summary.includes('fixture details'))
  return summary
}

async function interrupt(signal,probe=false){
  const lock=path('checks/engine/blender.lock'),marker=path(probe?'probe':signal)
  const worker=spawn(process.execPath,['production/blender.mjs','--force','--install'],
    options({SLOW:marker,PROBE:probe?'yes':''}))
  const done=once(worker,'close')
  let pid
  try{
    for(let i=0;i<250&&(!existsSync(marker)||!readFileSync(marker).length);i++)await pause(20)
    assert(existsSync(marker),'Fake Blender did not start')
    pid=Number(readFileSync(marker))
    assert(pid>1)
    assert(existsSync(lock))
    assert.match(run(['--force'],{},false),/locked/)
    assert(existsSync(lock),'Contender released the active lock')
    assert.match(run(['--status']),/validated staged pair/)
    worker.kill(signal)
    assert.notEqual((await done)[0],0)
    assert(!existsSync(lock))
    for(const item of readdirSync(path('checks/engine')))
      assert(!existsSync(path('checks/engine/'+item+'/work')))
    assert.throws(()=>process.kill(pid,0),{code:'ESRCH'})
    pid=undefined
  }finally{
    if(worker.exitCode===null&&worker.signalCode===null)worker.kill('SIGKILL')
    if(pid>1)try{process.kill(pid,'SIGKILL')}catch(e){if(e.code!=='ESRCH')throw e}
  }
}

try{
  checkModel(dir)
  for(const sub of ['src','model/build','production','tests'])mkdirSync(path(sub),{recursive:true})
  for(const script of ['production/blender.mjs','production/process.mjs','model/install-coat.mjs'])
    copyFileSync(new URL('../'+script,import.meta.url),path(script))
  write('fake blender',[
    '#!/bin/sh','if [ "$1" = --version ] && [ -z "$PROBE" ]; then echo "Blender $TEST_VERSION"; exit; fi',
    'echo $$ > "$SLOW"','exec sleep 20'
  ].join('\n')+'\n')
  chmodSync(path('fake blender'),0o755)
  write('package.json','{"type":"module"}')
  write('package-lock.json','{}')
  write('src/cat.js',"import './rig.js'")
  write('src/rig.js','export const size=1')
  write('tests/bind.mjs',"import '../src/cat.js'")
  write('model/skin.py','# model source')
  write('model/markings.png','paint')
  write('model/build.sh',[
    'set -eu','if [ -n "$SLOW" ]; then "$BLENDER" -b; fi',
    'printf x >> "$COUNT"','node tests/bind.mjs','mkdir -p model/build',
    'echo rebuilt > model/build/groom.bin',
    'cat model/skin.py src/rig.js > model/build/hummer-coat.glb',
    'if [ -n "$SKIP_ATLAS" ]; then exit 0; fi',
    'cp model/markings.png model/build/coat-atlas.webp',
    'echo "fixture details"','if [ -n "$BREAK_BUILD" ]; then exit 7; fi',
    'if [ -n "$EDIT_SOURCE" ]; then echo changed >> "$EDIT_SOURCE"; fi'
  ].join('\n')+'\n')
  write(mesh,'prior mesh');write(atlas,'prior atlas')
  write(stage,'untrusted stage');write(ink,'untrusted paint')
  write('model/build/stale.bin','unused')
  write('model/build/Hummer-motion.blend','studio scene')
  assert.match(run(['--status']),/build required/)
  assert(!existsSync(path('checks'))&&calls()===0,'status must not write')
  assert.match(run(),/built and validated/)
  assert(!existsSync(path('model/build/stale.bin')))
  assert.equal(read('model/build/groom.bin'),'rebuilt\n')
  const original=read(stage),saved=read(receipt)
  assert.equal(read(join(dirname(JSON.parse(saved).log),'previous/Hummer-motion.blend')),'studio scene')
  assert(read(JSON.parse(saved).log).includes('fixture details'))
  assert.equal(read(mesh),'prior mesh')
  assert.equal(read(atlas),'prior atlas')
  write('src/menu.js','export const unrelated=true')
  assert.match(run(),/reused validated stage/)
  assert.match(run(['--status']),/validated staged pair/)
  write('windows.mjs',[
    'import path from "node:path";import {syncBuiltinESMExports} from "node:module"',
    'const relative=path.relative',
    'path.relative=(...args)=>relative(...args).replaceAll("/",String.fromCharCode(92))',
    'syncBuiltinESMExports()'
  ].join('\n'))
  assert.match(run(['--status'],{},true,['--import','./windows.mjs']),/validated staged pair/)
  for(const signal of ['SIGTERM','SIGINT'])await interrupt(signal)
  await interrupt('SIGTERM',true)
  assert.equal(read(receipt),saved)
  assert.equal(calls(),1)
  run(['--install'])
  assert.equal(read(mesh),original)
  assert.equal(read(atlas),'paint')
  write(stage,'corrupt');rmSync(path(ink))
  assert.match(run(['--status']),/validated installed pair/)
  assert.equal(read(stage),'corrupt')
  assert.match(run(),/restored validated installed pair/)
  assert(!existsSync(path('model/build/groom.bin')),'Restored pair retained unrelated intermediates')
  assert.equal(read(stage),original)
  assert.equal(read(ink),'paint')
  assert.equal(calls(),1)

  // Never combine a partially valid stage with a partially valid install.
  write(stage,'corrupt');write(atlas,'corrupt')
  assert.match(run(),/built and validated/)
  assert.equal(read(atlas),'corrupt')
  assert.equal(calls(),2)
  for(const change of ['src/rig.js','model/skin.py','model/markings.png','tests/bind.mjs','package-lock.json']){
    appendFileSync(path(change),'\n')
    assert.match(run(['--status']),/build required/)
    assert.match(run(),/built and validated/)
  }
  version='4.5.19'
  assert.match(run(),/built and validated/)
  assert.equal(calls(),8)
  write(receipt,'{')
  assert.match(run(),/built and validated/)
  const bad=JSON.parse(read(receipt))
  write(receipt,JSON.stringify({...bad,passed:false}))
  assert.match(run(),/built and validated/)
  assert.equal(calls(),10)
  const before=[read(mesh),read(atlas),read(stage),read(ink)],valid=read(receipt)
  write('model/build/groom.bin','last good')
  write('fault.mjs',[
    'import fs from "node:fs";import {syncBuiltinESMExports} from "node:module"',
    'const rename=fs.renameSync',
    'fs.renameSync=(from,to)=>{if(to.endsWith("blender.json"))throw Error("receipt fault");return rename(from,to)}',
    'syncBuiltinESMExports()'
  ].join('\n'))
  assert.match(run(['--force'],{},false,['--import','./fault.mjs']),/receipt fault/)
  for(const failure of [{BREAK_BUILD:'yes'},{SKIP_ATLAS:'yes'},{EDIT_SOURCE:path('model/skin.py')}]){
    assert.match(run(['--force','--install'],failure,false),/Build log/)
    assert.equal(read(receipt),valid)
    assert.equal(read('model/build/groom.bin'),'last good')
    assert.deepEqual([read(mesh),read(atlas),read(stage),read(ink)],before)
    assert.match(run(['--status']),failure.EDIT_SOURCE?/build required/:/validated staged pair/)
  }
  const logs=readdirSync(path('checks/engine'))
  run(['--status','--install'],{},false)
  assert.deepEqual(readdirSync(path('checks/engine')),logs)
  run(['--force','--install'])
  assert.equal(read(mesh),read(stage))
  assert.equal(read(atlas),read(ink))
  assert.equal(calls(),15)
  console.log('Blender cache, isolated staging, explicit installation and failure cases passed.')
}finally{rmSync(dir,{recursive:true,force:true})}
