// A local rehearsal. No uploads, external preview URLs or public stats.
// npm run test:unity [-- --editor --mac --mutations --site DIR --portal DIR --tracker FILE]
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync} from 'node:fs'
import {join,basename,relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {checkGroup,save} from './process.mjs'
import {auditCoverage,job,suite} from './suites.mjs'
import {serve} from './serve.mjs'
import {serveSite} from '../tests/unity-host.mjs'

const {values}=parseArgs({options:{
  editor:{type:'boolean'},mac:{type:'boolean'},mutations:{type:'boolean'},site:{type:'string'},
  portal:{type:'string',multiple:true,default:[]},tracker:{type:'string'}
}})
assert(!values.mac||process.platform==='darwin','The Mac validation player needs macOS')
assert(!values.tracker||values.site,'A saved tracker needs a site directory')
const cwd=fileURLToPath(new URL('../',import.meta.url))
process.chdir(cwd)
auditCoverage()
const base=join(cwd,'checks/engine')
mkdirSync(base,{recursive:true})
const logDir=mkdtempSync(join(base,'review-'))
const stamp=basename(logDir)
const controller=new AbortController()
for(const name of ['SIGINT','SIGTERM'])process.once(name,()=>controller.abort())
const report={passed:false,results:[]}
const write=()=>save(join(logDir,'result.json'),report)
const options={cwd,logDir,signal:controller.signal,record(entry){
  report.results.push(entry)
  console.log(entry.ok?'PASS':'FAIL',entry.name,entry.ms+'ms')
  write()
}}
const run=task=>checkGroup([task],options)
const sh=(name,path,...args)=>run({name,cmd:'sh',args:[path,...args],timeout:420})
console.log('Evidence · '+relative(cwd,logDir))
write()
const fast=suite('unit',{focus:['delivery']}).filter(t=>t.name.startsWith('unit-unity-')||t.name==='unit-source-audit')
await checkGroup([job('preflight','production/preflight.mjs'),...fast],options,2)
if(values.editor||values.mac||values.mutations){
  await run(job('assets','Unity/sync.mjs',['--status']))
  const status=readFileSync(join(logDir,'assets.log'),'utf8').trim()
  assert(/ · pending none$/.test(status),'Run node Unity/sync.mjs first. '+status)
}
if(values.editor){
  const motor='Unity/Assets/Hummer/Movement/Tests~/'
  await run(job('campus','Unity/Export/campus.test.mjs',['Unity/Assets/Hummer']))
  await sh('events','tests/unity-stats.sh')
  await sh('leaves','Unity/Assets/Hummer/Adventure/Tests~/verify-leaf.sh')
  await serve(cwd,null,url=>sh('movement',motor+'verify.sh',url))
  await run(job('editor','Unity/cli.mjs',['check'],{},2400))
  await sh('rounds',motor+'rounds.sh','10000')
}
if(values.mac){
  await run(job('mac-build','Unity/cli.mjs',['mac'],{HUMMER_REVIEW:'1'},2400))
  for(const [name,width,height,compact] of [['landscape',1280,800,false],['portrait',430,932,true]]){
    const path=join(logDir,name)
    const log=path+'-player.log'
    const cmd=join(base,'review/Mac/Hummer.app/Contents/MacOS/Hummer Review')
    await run({name,cmd,args:['-screen-fullscreen','0','-screen-width',String(width),
      '-screen-height',String(height),...compact?['-reviewCompact']:[],'-reviewPath',path,'-logFile',log],timeout:240})
    const result=readFileSync(log,'utf8')
    assert.match(result,/^HUMMER_PLAYED count=8 .* errors=0 signedOff=True/m)
    for(const expected of ['HUMMER_ADVENTURE friends=5 catch=True sunset=True saved=True','HUMMER_DOORS passed=12/12',
      'HUMMER_CLASS_KEY phases=3','HUMMER_TEARDOWN Adventure','HUMMER_TEARDOWN Class',
      'HUMMER_TIER '+(compact?'compact=True hair=False':'compact=False hair=True')])
      assert(result.includes(expected),name+' missing '+expected)
    for(const state of ['licenses','studio','adventure','touch-adventure','journal','leaf','trails','touch-landing','class'])
      assert(result.includes('HUMMER_UI '+state+' paints='),name+' missing UI check for '+state)
  }
}
if(values.mutations)await run(job('mutations','production/unity-mutations.mjs',[],{},3600))
async function play(name,source,modes){
  for(const mode of modes){
    const tag=stamp+'-'+name+'-'+mode
    await run(job(name+'-'+mode,'tests/unity-play.mjs',[source,tag,mode],{},420))
  }
}
if(values.site){
  const host=await serveSite(values.site)
  try{
    report.build=host.id
    await play('web',host.url,['desktop','touch','webkit'])
  }finally{host.close()}
  await run(job('touch-actions','tests/unity-actions.mjs',[values.site,stamp+'-actions'],{},240))
  for(const mode of ['desktop','touch','webkit'])
    await run(job('leaves-'+mode,'tests/unity-leaves.mjs',[values.site,stamp+'-leaves-'+mode,mode],{},240))
  await run(job('stats','tests/unity-stats.mjs',[values.site,values.tracker||'--fixture'],{},240))
  await run(job('delivery','tests/unity-delivery.mjs',[values.site,stamp+'-delivery','12'],{},240))
}
for(const [i,path] of values.portal.entries()){
  const {unity,profile}=JSON.parse(readFileSync(join(path,'distribution.json')))
  if(report.build)assert.equal(unity,report.build,'Portal and site builds differ')
  report.build=unity
  await play('portal-'+i,path,profile==='unity-br'?['desktop','webkit']:['touch'])
}
report.passed=true
write()
console.log(report.results.length+' checks passed'+(report.build?' · '+report.build:''))
