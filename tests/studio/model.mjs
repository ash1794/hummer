import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {chmodSync,copyFileSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {delimiter,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {paws} from '../../model/paws.mjs'

function centreline(side){
  const nodes=[1,1,-1,-1].map((z,i)=>({name:'Paw_'+i,translation:[i%2?side:-side,0,z],scale:[1,1,1]}))
  const doc={nodes,skins:[{joints:[0,1,2,3],inverseBindMatrices:2}],accessors:[{normalized:true}]}
  const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
  const arrays=[Array(8).fill(255),[0,0],nodes.flatMap(()=>identity)]
  const pos=[0,.05,.08,-0,.06,-.04],wet=[0,0,0,0,0,0],nor=[0,1,0,0,1,0]
  paws({doc,pos,wet,nor,a:{COLOR_0:0,_SURFACE:1},array:i=>arrays[i]})
  const result=[...pos,...nor,...wet,...arrays[0]]
  assert(result.every(Number.isFinite))
  return result
}

export function checkModel(dir){
  assert.deepEqual(centreline(-1),centreline(1),'Centreline depends on joint ordering')
  assert.throws(()=>centreline(0),/Missing paw frame for vertex 0/)
  const cwd=join(dir,'recipe'),file=name=>join(cwd,name)
  const source=name=>fileURLToPath(new URL('../../model/'+name,import.meta.url))
  const write=(name,text)=>writeFileSync(file(name),text)
  const read=name=>readFileSync(file('model/'+name),'utf8')
  const names=['hummer-coat.glb','coat-atlas.webp']
  mkdirSync(file('model/build'),{recursive:true})
  copyFileSync(source(names[0]),file('model/'+names[0]))
  copyFileSync(source(names[0]),file('model/build/'+names[0]))
  write('model/build/Hummer.glb','truncated')
  const validate=(...args)=>spawnSync(process.execPath,[source('validate.mjs'),...args],{cwd,encoding:'utf8'})
  const live=validate()
  assert.equal(live.status,0,live.stderr)
  assert(!live.stdout.includes('model/build/'))
  assert.notEqual(validate('--staged').status,0,'Broken handoff passed staged validation')

  // Run the real shell install path with the expensive bake steps stubbed.
  for(const name of ['build.sh','install-coat.mjs'])copyFileSync(source(name),file('model/'+name))
  for(const name of names)write('model/'+name,'old '+name)
  write('node',[
    '#!/bin/sh','set -eu',
    'case "$1" in',
    '  model/ruff.mjs) echo new > model/build/hummer-coat.glb ;;',
    '  model/bake-atlas.mjs) echo paint > model/build/coat-atlas.webp ;;',
    '  model/install-coat.mjs) exec "$REAL_NODE" --import ./fault.mjs "$@" ;;',
    'esac'
  ].join('\n'))
  chmodSync(file('node'),0o755)
  write('fault.mjs',[
    'import fs from "node:fs";import {syncBuiltinESMExports} from "node:module"',
    'const rename=fs.renameSync',
    'fs.renameSync=(from,to)=>{',
    '  const failure=process.env.FAIL_INSTALL',
    '  if(["atlas","rollback"].includes(failure)&&to.endsWith("coat-atlas.webp"))throw Error("atlas rename failed")',
    '  if(failure==="rollback"&&from.endsWith("old-hummer-coat.glb"))throw Error("rollback failed")',
    '  rename(from,to)',
    '  if(process.env.FAIL_INSTALL==="signal"&&to.endsWith("hummer-coat.glb"))process.kill(process.pid,"SIGTERM")',
    '}',
    'syncBuiltinESMExports()'
  ].join('\n'))
  const run=fail=>spawnSync('sh',['model/build.sh','--install'],{cwd,encoding:'utf8',env:{...process.env,
    PATH:cwd+delimiter+process.env.PATH,REAL_NODE:process.execPath,BLENDER:'true',FAIL_INSTALL:fail}})
  mkdirSync(file('checks/engine/blender.lock'),{recursive:true})
  assert.match(run('').stderr,/another build/)
  rmSync(file('checks/engine/blender.lock'),{recursive:true})
  const failed=run('atlas')
  assert.notEqual(failed.status,0)
  assert.match(failed.stderr,/atlas rename failed/)
  assert.deepEqual(names.map(read),names.map(name=>'old '+name))
  assert.deepEqual(readdirSync(file('checks/engine')),[])
  assert(!readdirSync(file('model')).some(name=>name.startsWith('.coat-')))
  // Interrupt the installer precisely between the two replacements.
  run('signal')
  assert.deepEqual(names.map(read),['new\n','paint\n'])
  assert.deepEqual(readdirSync(file('checks/engine')),[])
  for(const name of names)write('model/'+name,'old '+name)
  const installed=run('')
  assert.equal(installed.status,0,installed.stderr)
  assert.deepEqual(names.map(read),['new\n','paint\n'])
  for(const name of names)write('model/'+name,'prior '+name)
  assert.match(run('rollback').stderr,/rollback failed/)
  const recovery=readdirSync(file('model')).find(name=>name.startsWith('.coat-'))
  assert(recovery)
  for(const name of names)assert.equal(read(join(recovery,'old-'+name)),'prior '+name)
}
