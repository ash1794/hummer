// node tests/late/run.mjs --count 1000 [--out checks/late/batch]
// node tests/late/run.mjs --start 353 --count 1 --seed 1701
// Every invocation also runs the named counterexamples in cases.mjs.
import {appendFileSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {campus} from '../swarm/campus.mjs'
import {cases} from './cases.mjs'
import {match} from './match.mjs'
import {plan} from './policies.mjs'

const string={type:'string'}
const {values}=parseArgs({options:{count:string,start:string,seed:string,out:string}})
function number(value,min,max){
  if(!/^\d+$/.test(value)||+value<min||+value>max)throw Error('Expected integer in '+min+'..'+max)
  return +value
}
const period=2147483646
const seed=number(values.seed??1701,1,period)
const start=number(values.start??0,0,period-1)
const count=number(values.count??1000,1,Math.min(period-start,100000))
if(values.out)mkdirSync(values.out,{recursive:true})
else mkdirSync('checks/late',{recursive:true})
const dir=values.out??mkdtempSync('checks/late/run-')
const write=(name,data)=>writeFileSync(join(dir,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const file=join(dir,'matches.jsonl')
writeFileSync(file,'',{flag:'wx'})
console.log('Photo Finish',count,'matches in',dir)

globalThis.fetch=globalThis.WebSocket=function(){throw Error('Unexpected network operation')}
const {terrain}=campus()
const map={solids:terrain.solids.length,benches:terrain.benches.length}
if(map.solids<600||map.benches<26)throw Error('Incomplete campus')
const failures=[],checks={},groups={}
function fail(name,error,log,replay){
  const issue={name,reason:error.message,replay}
  failures.push(issue)
  write(name+'.json',{...issue,log})
  console.error(name,error.message,replay)
}
for(const [name,check] of Object.entries(cases)){
  const log={}
  try{
    check(terrain,log)
    checks[name]=true
  }catch(error){
    checks[name]=false
    fail(name,error,log,'node tests/late/run.mjs --count 1')
  }
}
for(let index=start;index<start+count;index++){
  const botSeed=1+(seed-1+index*104729)%period
  const log={index,seed:botSeed}
  try{
    const spec=plan(index,botSeed)
    log.spec=spec
    match(terrain,spec,log)
    const g=groups[spec.tactic]??={count:0,wins:0,min:8,max:0,photos:0,firstBy8:0}
    g.count++
    if(log.finish)g.wins++
    if(log.first&&log.first<=8)g.firstBy8++
    g.min=Math.min(g.min,log.score)
    g.max=Math.max(g.max,log.score)
    g.photos+=log.score
  }catch(error){
    log.error=error.message
    fail('case-'+index,error,log,'node tests/late/run.mjs --seed '+seed+' --start '+index+' --count 1')
  }
  appendFileSync(file,JSON.stringify(log)+'\n')
}
for(const g of Object.values(groups))g.mean=+(g.photos/g.count).toFixed(3)
const passed=Object.values(groups).reduce((n,g)=>n+g.count,0)
write('report.json',{seed,start,count,passed,failed:count-passed,map,checks,groups,failures})
console.table(groups)
console.log(passed,'/',count,'matches and',Object.values(checks).filter(Boolean).length,'/',Object.keys(checks).length,'checks passed')
if(failures.length)process.exitCode=1
