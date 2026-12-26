import {cats,centre,flutterSpots,limit,spawn} from './layout.js'

const key='hummer.campus.v1'
const journalVersion=1
const finite=Number.isFinite
const indexes=(arr,max)=>Array.isArray(arr)?[...new Set(arr.filter(i=>Number.isInteger(i)&&i>=0&&i<max))]:[]
const ends={cat:'friends',butterfly:'found',perch:'climbs'}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const butterflies=flutterSpots.map(([x,z],i)=>({x,z,name:'Butterfly '+(i+1)}))
export function objective(state){
  const i=cats.findIndex((_,i)=>!state.friends.includes(i))
  if(i>=0)return {type:'cat',index:i}
  if(!state.finished)return {type:'stage',index:0}
  return null
}
export function validTarget(state,mark){
  if(!mark||!Number.isInteger(mark.index))return false
  if(mark.type==='stage')return mark.index===0
  if(!Object.hasOwn(ends,mark.type))return false
  const list=mark.type==='perch'?state.perches:mark.type==='cat'?cats:butterflies
  return Boolean(list[mark.index])&&!state[ends[mark.type]].includes(mark.index)
}
export function resolve(state,mark=state.target){
  if(!mark)return null
  if(mark.type==='stage')return centre
  return (mark.type==='cat'?cats:mark.type==='butterfly'?butterflies:state.perches)[mark.index]
}
export function advance(state){
  if(!validTarget(state,state.target))state.target=objective(state)
  if(state.finished&&state.target?.type==='stage')state.target=null
}
export function restore(perches,data=null){
  const source=data?.version===journalVersion?data:{}
  const state={friends:indexes(source.friends,cats.length),found:indexes(source.found,butterflies.length),
    climbs:indexes(source.climbs,perches.length),perches,finished:false,player:{...spawn},target:null}
  state.finished=state.friends.length===cats.length&&source.finished===true
  if(validTarget(state,source.target))state.target={type:source.target.type,index:source.target.index}
  else state.target=objective(state)
  const p=source.player
  if(p&&finite(p.x)&&finite(p.z)&&finite(p.angle)&&Math.abs(p.angle)<500&&
      p.x>=limit.west+.25&&p.z>=limit.north+.25&&p.x<=limit.east-.25&&p.z<=limit.south-.25){
    state.player={x:p.x,z:p.z,angle:p.angle}
  }
  return state
}
export function readProgress(){
  try{
    const record=JSON.parse(localStorage.getItem(key))
    return record?.version===journalVersion?record:null
  }catch{return null}
}
export function saveProgress({friends,found,climbs,finished,target,player}){
  try{
    localStorage.setItem(key,JSON.stringify({version:journalVersion,friends,found,climbs,finished,target,player}))
    return true
  }catch{return false}
}
export function resetSave(){try{localStorage.removeItem(key)}catch{}}
