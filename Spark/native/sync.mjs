// Local staging only. The Spark editor handles publishing and Google consent.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,copyFileSync,existsSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {out,root} from '../tools/assemble.mjs'
import assert from 'node:assert/strict'
const args=process.argv.slice(2)
const mode=args[0]??'code'
assert(['code','full','hero','areas','check','accepted'].includes(mode),'Use full, code, hero, areas, check or accepted')
const run=(bin,...params)=>execFileSync(bin,params,{cwd:root,stdio:'inherit',env:process.env})
const node=(path,...params)=>run(process.execPath,'Spark/'+path+'.mjs',...params)
const bake=join(out,'bake')
const read=(place)=>readFileSync(join(out,place))
const hash=data=>createHash('sha256').update(data).digest('hex')
const record=join(bake,'accepted.json')
if(mode==='full'){
  for(const task of ['ground','adventure','hero','world','world-friends','assemble'])node('tools/'+task)
  run('bash','Spark/native/effects.sh')
}
if(mode==='full'||mode==='hero'){
  run('bash','Spark/native/bake.sh')
  const py=process.env.SPARK_PYTHON|| (existsSync(join(out,'venv/bin/python'))?join(out,'venv/bin/python'):'python3')
  run(py,'Spark/native/deform.py')
  run(py,'Spark/native/hero.py','--game')
}
if(mode==='areas')node('tools/world','--areas-only')
if(['hero','areas','full'].includes(mode))node('native/assets')
if(mode!=='accepted')node('native/pack')
node('tests/Native')
if(mode==='check'||mode==='full'){
  const folder=join(root,'Spark/tests')
  for(const file of readdirSync(folder).filter(x=>x.endsWith('.test.luau')).sort()){
    run(join(out,'bin/luau'),'-O2',join(folder,file))
  }
  const replay=process.env.SPARK_REPLAY||join(root,'checks/engine/motor/replay.bytes')
  if(existsSync(replay))node('tests/Motor.replay',replay)
  else console.log('Motor comparison skipped. Point SPARK_REPLAY at the Unity oracle to include it.')
  node('tools/hero-check','--fitted')
}
const manifest=JSON.parse(read('bake/batch.json'))
const gameHash=hash(read('bake/HummerGame.luau'))
const current={edition:manifest.edition,assets:Object.fromEntries(manifest.files.map(f=>[f.name,f.sha256])),script:gameHash}
const data=JSON.stringify(current,null,2)+'\n'
const signature=hash(data).slice(0,16)
if(mode==='accepted'){
  assert(args[1]===signature,'Use the exact verified revision from the previous command.')
  writeFileSync(record,data)
  console.log('Recorded the operator-verified editor revision',signature)
}else{
  const previous=existsSync(record)?JSON.parse(readFileSync(record,'utf8')):{assets:{}}
  const delta=manifest.files.filter(f=>f.sha256!==previous.assets[f.name])
  const dir=join(out,'changes',signature,hash(JSON.stringify(previous)).slice(0,10))
  const drop=join(dir,'Assets')
  mkdirSync(drop,{recursive:true})
  for(const f of delta){
    assert(/^[A-Za-z0-9_.-]+$/.test(f.name))
    copyFileSync(join(out,'drop',f.name),join(drop,f.name))
  }
  assert.deepEqual(readdirSync(drop).sort(),delta.map(f=>f.name).sort(),'Unexpected staged file, review this local folder before use.')
  const script=gameHash!==previous.script
  if(script)copyFileSync(join(bake,'HummerGame.luau'),join(dir,'HummerGame.luau'))
  const removed=Object.keys(previous.assets).filter(name=>!current.assets[name])
  writeFileSync(join(dir,'receipt.json'),data)
  console.log('Editor revision',signature,'|',delta.length,'changed imports |',script?'1 script replacement':'script unchanged')
  if(delta.length)console.log('Drop only the contents of',drop,'into the Spark Project tab.')
  if(removed.length)console.log('Previous asset names to check for obsolete scene bindings:',removed.join(', '))
  if(script)console.log('Paste into the existing camera component:',join(dir,'HummerGame.luau'))
  if(delta.length||script)console.log('Only after confirming this revision in the editor: node Spark/native/sync.mjs accepted '+signature)
}
