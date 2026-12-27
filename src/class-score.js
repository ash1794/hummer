// The link describes a challenge, never an award or a player's identity.
// Full classes race the clock. Partial groups compare head counts only.
const key='hummer.late.v1'
let memory=null,pending=false
function valid(value){
  return Number.isInteger(value?.count)&&value.count>=0&&value.count<=8&&
    Number.isInteger(value.ticks)&&value.ticks>0&&value.ticks<=450&&
    (value.count===8||value.ticks===450)
}
export function readClass(hash){
  if(typeof hash!=='string'||hash.length>11)return null
  const match=/^#late=([0-8])(?:-([1-9]\d{0,2}))?$/.exec(hash)
  if(!match||match[2]&&match[1]!=='8')return null
  const result={count:+match[1],ticks:+(match[2]??450)}
  return valid(result)?result:null
}
export const classHash=({count,ticks})=>valid({count,ticks})?'#late='+count+(count===8?'-'+ticks:''):''
export const compareRuns=(a,b)=>a.count-b.count||b.ticks-a.ticks
export const goalText=run=>run.count===8?'Beat '+(run.ticks/10).toFixed(1)+'s':'Beat '+run.count+' of 8'
export function bestRun(){
  try{
    const saved=JSON.parse(localStorage.getItem(key))
    if(valid(saved)&&(!memory||compareRuns(saved,memory)>=0)){
      memory={count:saved.count,ticks:saved.ticks}
      pending=false
    }
  }catch{}
  return memory
}
export function recordRun(f,friend=null){
  const count=f.count,ticks=count===8?Math.round(f.finishAt*10):450
  const run={count,ticks}
  if(!f.done||!valid(run))throw Error('Incomplete class photo')
  const past=bestRun()
  const record=!!count&&(!past||compareRuns(run,past)>0)
  const best=record?run:past??run
  let saved=false
  if(record){memory=run;pending=true}
  // A transient storage failure should not require beating the same score
  // again. bestRun() also discards a pending write superseded by another tab.
  try{
    if(pending)localStorage.setItem(key,JSON.stringify(best))
    const disk=JSON.parse(localStorage.getItem(key))
    saved=valid(disk)&&compareRuns(disk,best)>=0
    if(saved)pending=false
  }catch{}
  return {...run,time:ticks/10,best:best.count,fastest:best.ticks/10,record,saved,
    target:friend?.count??0,friend,outcome:friend?compareRuns(run,friend):null}
}
