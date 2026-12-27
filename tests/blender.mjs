// node tests/blender.mjs
// Exercise the public CLI without launching Blender or touching the game.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {appendFileSync,chmodSync,copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,
  readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const dir=mkdtempSync(join(tmpdir(),'coat-check-'))
const path=file=>join(dir,file),write=(file,data)=>writeFileSync(path(file),data)
const read=file=>readFileSync(path(file),'utf8')
const calls=()=>existsSync(path('count'))?read('count').length:0
const receipt='checks/engine/blender.json',mesh='model/hummer-coat.glb',atlas='model/coat-atlas.webp'
const stage='model/build/hummer-coat.glb',ink='model/build/coat-atlas.webp'
let version='4.5.18'
function run(args=[],env={},ok=true){
  const result=spawnSync(process.execPath,['production/blender.mjs',...args],{cwd:dir,encoding:'utf8',
    env:{...process.env,BLENDER:path('fake blender'),COUNT:path('count'),TEST_VERSION:version,
      SKIP_ATLAS:'',BREAK_BUILD:'',EDIT_SOURCE:'',...env}})
  const summary=result.stdout+result.stderr
  assert.equal(result.status===0,ok,summary)
  assert(summary.length<550&&summary.trim().split('\n').length<=2,'unbounded summary')
  assert(!summary.includes('fixture details'))
  return summary
}

try{
  for(const sub of ['src','model/build','production','tests'])mkdirSync(path(sub),{recursive:true})
  copyFileSync(new URL('../production/blender.mjs',import.meta.url),path('production/blender.mjs'))
  write('fake blender','#!/bin/sh\necho "Blender $TEST_VERSION"\n')
  chmodSync(path('fake blender'),0o755)
  write('package.json','{"type":"module"}')
  write('package-lock.json','{}')
  write('src/cat.js',"import './rig.js'")
  write('src/rig.js','export const size=1')
  write('tests/bind.mjs',"import '../src/cat.js'")
  write('model/skin.py','# model source')
  write('model/markings.png','paint')
  write('model/build.sh',[
    'set -eu','printf x >> "$COUNT"','node tests/bind.mjs','mkdir -p model/build',
    'cat model/skin.py src/rig.js > model/build/hummer-coat.glb',
    'if [ -n "$SKIP_ATLAS" ]; then exit 0; fi',
    'cp model/markings.png model/build/coat-atlas.webp',
    'echo "fixture details"','if [ -n "$BREAK_BUILD" ]; then exit 7; fi',
    'if [ -n "$EDIT_SOURCE" ]; then echo changed >> "$EDIT_SOURCE"; fi'
  ].join('\n')+'\n')
  write(mesh,'prior mesh');write(atlas,'prior atlas')
  write(stage,'untrusted stage');write(ink,'untrusted paint')
  assert.match(run(['--status']),/build required/)
  assert(!existsSync(path('checks'))&&calls()===0,'status must not write')
  assert.match(run(),/built and validated/)
  const original=read(stage),saved=read(receipt)
  assert(read(JSON.parse(saved).log).includes('fixture details'))
  assert.equal(read(mesh),'prior mesh')
  assert.equal(read(atlas),'prior atlas')
  write('src/menu.js','export const unrelated=true')
  assert.match(run(),/reused validated stage/)
  assert.match(run(['--status']),/validated staged pair/)
  assert.equal(read(receipt),saved)
  assert.equal(calls(),1)
  run(['--install'])
  assert.equal(read(mesh),original)
  assert.equal(read(atlas),'paint')
  write(stage,'corrupt');rmSync(path(ink))
  assert.match(run(['--status']),/validated installed pair/)
  assert.equal(read(stage),'corrupt')
  assert.match(run(),/restored validated installed pair/)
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
  const before=[read(mesh),read(atlas),read(stage),read(ink)]
  for(const failure of [{BREAK_BUILD:'yes'},{SKIP_ATLAS:'yes'},{EDIT_SOURCE:path('model/skin.py')}]){
    assert.match(run(['--force','--install'],failure,false),/Build log/)
    assert(!existsSync(path(receipt)))
    assert.deepEqual([read(mesh),read(atlas),read(stage),read(ink)],before)
    assert.match(run(['--status']),/build required/)
  }
  const logs=readdirSync(path('checks/engine'))
  run(['--status','--install'],{},false)
  assert.deepEqual(readdirSync(path('checks/engine')),logs)
  run(['--force','--install'])
  assert.equal(read(mesh),read(stage))
  assert.equal(read(atlas),read(ink))
  assert.equal(calls(),14)
  console.log('Blender cache, isolated staging, explicit installation and failure cases passed.')
}finally{rmSync(dir,{recursive:true,force:true})}
