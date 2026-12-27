import assert from 'node:assert/strict'
import {classHash,readClass,compareRuns,goalText,recordRun,bestRun} from '../src/class-score.js'

// Only a score and, for a complete class, tenths of a second travel in a link.
for(let count=0;count<=8;count++){
  for(let ticks=count===8?1:450;ticks<=450;ticks++){
    const run={count,ticks}
    assert.deepEqual(readClass(classHash(run)),run)
    assert.equal(compareRuns(run,run),0)
    for(const extra of ['?a=1','/',';','#','&name=Hummer','\n'])assert.equal(readClass(classHash(run)+extra),null)
  }
}
for(const value of [null,[],'','#late=8-0','#late=08','#late=8-001','#late=1-333','#late=8-451','#late=9','#late=%38','#late=8.0','#beat=8','#late='+'9'.repeat(20000)])
  assert.equal(readClass(value),null)
assert.equal(goalText(readClass('#late=8-148')),'Beat 14.8s')
assert.equal(goalText(readClass('#late=6')),'Beat 6 of 8')
const log=new Map([['hummer.campus.v1','untouched'],['hummer.late.v1','{']])
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:key=>log.get(key)??null,setItem:(key,value)=>log.set(key,value)
},configurable:true})
const round=(count,finishAt=0,friend)=>recordRun({done:true,count,finishAt},friend)
assert.equal(bestRun(),null)
assert.throws(()=>recordRun({count:4,done:false}))
assert.throws(()=>round(8,0))
assert.throws(()=>round(9))
assert.equal(round(0).record,false)
assert.equal(round(4).record,true)
assert.equal(round(5,0,readClass('#late=8-42')).outcome,-3)
assert.equal(round(6,0,readClass('#late=4')).outcome,2)
assert.equal(round(8,28.13).record,true)
assert.equal(round(8,28.14).record,false)
assert.equal(round(8,17.2,readClass('#late=8-185')).outcome,13)
assert.equal(round(7).best,8)
assert.equal(round(8,17.22).record,false)
assert.equal(round(8,17.12).saved,true)
assert.deepEqual(JSON.parse(log.get('hummer.late.v1')),{count:8,ticks:171})
assert.equal(log.get('hummer.campus.v1'),'untouched')
log.set('hummer.late.v1',JSON.stringify({count:8,ticks:148}))
assert.equal(round(8,15.12).record,false,'Preserve a faster score from another tab')
localStorage.setItem=()=>{throw Error('quota')}
const fast=round(8,14.3)
assert.equal(fast.record,true)
assert.equal(fast.saved,false)
assert.equal(bestRun().ticks,143)
assert.equal(round(8,15.2).fastest,14.3)
assert.equal(round(8,14.3).saved,false)
localStorage.setItem=(key,value)=>log.set(key,value)
const retry=round(8,14.3)
assert.equal(retry.record,false)
assert.equal(retry.saved,true,'Persist a tab-only best on the next round after storage recovers')
assert.deepEqual(JSON.parse(log.get('hummer.late.v1')),{count:8,ticks:143})
log.set('hummer.late.v1',JSON.stringify({count:8,ticks:122}))
assert.equal(round(6).fastest,12.2)
assert.deepEqual(JSON.parse(log.get('hummer.late.v1')),{count:8,ticks:122})
assert.equal(log.get('hummer.campus.v1'),'untouched')
console.log('Validated all 458 invitation scores, malformed links, ties, faster runs, shared tabs and storage denial.')
