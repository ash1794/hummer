// node tests/swarm/run.mjs [--count 10000] [--seed 1523] [--start 0] [--jobs 4]
// node tests/swarm/run.mjs --replay checks/swarm/<run>/case-0.json
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {availableParallelism} from 'node:os'
import {dirname,join} from 'node:path'
import {parseArgs} from 'node:util'
import {isMainThread,parentPort,Worker,workerData} from 'node:worker_threads'
import {campus} from './campus.mjs'
import {plan} from './plans.mjs'
import {simulator} from './session.mjs'

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const write=(file,value)=>writeFileSync(file,JSON.stringify(value,null,2)+'\n')
const prime=2147483647
const step=104729
function number(value,min,max){
  if(!/^\d+$/.test(value)||+value<min||+value>max)throw Error('Expected an integer in '+min+'..'+max)
  return +value
}
function options(){
  const string={type:'string'}
  const {values:v}=parseArgs({options:{seed:string,start:string,count:string,jobs:string,replay:string,out:string,smoke:{type:'boolean'}}})
  if(v.replay){
    if(Object.keys(v).length!==1)throw Error('Use --replay on its own')
    const read=file=>JSON.parse(readFileSync(file,'utf8'))
    const data=read(v.replay)
    const saved=data.spec?[data.spec]:data.failures?.map(({name})=>{
      if(!/^case-\d+\.json$/.test(name))throw Error('Invalid case filename')
      return read(join(dirname(v.replay),name)).spec
    })
    if(!saved?.length)throw Error('Expected a saved case or a report with failures')
    for(const spec of saved){
      if(!Array.isArray(spec?.tape))throw Error('Missing input tape')
      number(spec.index,0,prime-2);number(spec.seed,1,prime-1);number(spec.hz,1,240)
    }
    return {start:0,seed:data.seed,count:saved.length,jobs:1,saved}
  }
  if(v.smoke&&(v.count||v.start||v.seed))throw Error('Use --smoke without a custom range')
  const start=number(v.start??0,0,prime-2)
  const count=number(v.smoke?45:v.count??10000,1,Math.min(100000,prime-1-start))
  const jobs=number(v.jobs??Math.min(4,availableParallelism()),1,8)
  return {start,count,out:v.out??'checks/swarm',smoke:v.smoke,seed:number(v.seed??1523,1,prime-1),jobs:Math.min(jobs,count)}
}

function runBatch({start,end,seed,dir,saved,smoke}){
  // No dev server, browser, remote clients, or shared progress. A future
  // gameplay dependency that tries to fetch should fail this test.
  globalThis.fetch=globalThis.WebSocket=function(){throw Error('Unexpected network operation')}
  const world=campus(),g=world.terrain,simulate=simulator(world)
  const map={solids:g.solids.length,benches:g.benches.length,occupied:g.solids.filter(b=>b.occupied).length,
    perches:world.perches.length,digest:hash([g.solids,world.perches])}
  if(map.solids<600||map.benches<26||map.occupied<8||map.perches<6)throw Error('Incomplete campus')
  const stats={frames:0,metres:0,moves:0,banks:0,repeatBanks:0,catches:0,landings:0,splashes:0,wins:0,escapes:0,
    invitations:0,perches:0,wings:0,writes:0,coins:0,explorerEvents:0,discoveryCoins:0,areas:new Set()}
  const modes={},failures=[],results=[],inputs=[],sites={bench:new Set(),crossing:new Set(),route:new Set(),collision:new Set()}
  // Every short check includes each previously observed snap and overlap.
  const repro=[879,6989,7109,5179,7829]
  for(let i=start;i<end;i++){
    const replay=saved?.[i],index=replay?.index??(smoke?repro[i-40]??i:i)
    const botSeed=1+((seed-1+index*step)%(prime-1))
    const cursor={command:-1,frame:0}
    let spec
    try{
      spec=replay??plan(world,index,botSeed)
      modes[spec.mode]=(modes[spec.mode]??0)+1
      sites[spec.mode]?.add(spec.site)
      inputs.push(hash([spec.start,spec.hz,spec.tape]))
      const endState=simulate(spec,stats,cursor)
      results.push(hash([spec,endState]))
    }catch(error){
      const name='case-'+index+'.json'
      const issue={name,index,seed:spec?.seed??botSeed,mode:spec?.mode??'setup',reason:error.message}
      failures.push(issue)
      const stack=String(error.stack).split('\n').slice(1,6).map(line=>line.replace(/.*\/(src|tests)\//,'$1/'))
      write(join(dir,name),{...issue,spec,cursor,details:error.details,stack,map})
      results.push(hash([spec,issue.reason,cursor]))
    }
  }
  return {map,stats,modes,sites,results,inputs,failures}
}

function worker(data){
  return new Promise((resolve,reject)=>{
    const work=new Worker(new URL(import.meta.url),{workerData:data})
    let report
    work.once('message',value=>report=value)
    work.once('error',reject)
    work.once('exit',code=>code||!report?reject(Error('Simulation worker stopped at batch '+data.start)):resolve(report))
  })
}

async function main(){
  const {start,seed,count,jobs,saved,smoke,out='checks/swarm'}=options()
  mkdirSync(out,{recursive:true})
  const dir=mkdtempSync(join(out,'run-'))
  console.log('Campus swarm',count,'bots in',jobs,'workers. Results in',dir)
  const began=performance.now()
  const batches=await Promise.all(Array.from({length:jobs},(_,i)=>worker({seed,dir,saved,smoke,
    start:start+Math.floor(count*i/jobs),end:start+Math.floor(count*(i+1)/jobs)})))
  const {map}=batches[0]
  if(batches.some(b=>b.map.digest!==map.digest))throw Error('Different campus across workers')
  const failures=batches.flatMap(b=>b.failures),results=batches.flatMap(b=>b.results)
  if(results.length!==count)throw Error('Incomplete batch')
  const sum=name=>{
    const totals={}
    for(const batch of batches)for(const [k,v] of Object.entries(batch[name])){
      if(typeof v==='number')totals[k]=(totals[k]??0)+v
    }
    return totals
  }
  const stats=sum('stats'),modes=sum('modes')
  stats.metres=Math.round(stats.metres)
  const areas=[...new Set(batches.flatMap(b=>[...b.stats.areas]))].sort()
  const sites={}
  for(const key of Object.keys(batches[0].sites))
    sites[key]=new Set(batches.flatMap(b=>[...b.sites[key]])).size
  const inputTraces=new Set(batches.flatMap(b=>b.inputs)).size
  const report={seed,start,count,jobs,smoke,inputTraces,replayed:saved?.map(x=>x.index),passed:count-failures.length,failed:failures.length,map,modes,sites,areas,
    stats,digest:hash(results),failures}
  write(join(dir,'report.json'),report)
  console.log(report.passed+' passed, '+report.failed+' failed, '+stats.frames+' frames in '+
    ((performance.now()-began)/1000).toFixed(1)+'s. Digest '+report.digest)
  if(!saved&&seed===1523&&!start&&(smoke||count===10000)&&inputTraces<count)
    throw Error('Repeated inputs in default movement suite')
  if(failures.length){
    for(const issue of failures.slice(0,5))console.log(issue.mode,issue.reason,'— node tests/swarm/run.mjs --replay',join(dir,issue.name))
    process.exitCode=1
  }
}
if(isMainThread)await main()
else parentPort.postMessage(runBatch(workerData))
