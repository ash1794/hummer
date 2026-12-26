import {cats,centre,flutterSpots,limit,spawn} from './layout.js'
import {destinations} from './doors.js'
import {wallet} from './combos.js'
import {PLAN} from './scale.js'
const key='hummer.campus.v1'
const journalVersion=1
const finite=Number.isFinite
const indexes=(arr,max)=>Array.isArray(arr)?[...new Set(arr.filter(i=>Number.isInteger(i)&&i>=0&&i<max))]:[]
const ends={cat:'friends',butterfly:'found',perch:'climbs'}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const butterflies=flutterSpots.map(([x,z],i)=>({x,z,name:'Butterfly '+(i+1)}))
const reader=cats.findIndex(cat=>cat.ledge)
const bookworm=cats[reader]
export function atReadingLedge(p,margin=0){
  const {x,z,w,d}=bookworm.ledge
  return Math.abs(p.x-x)<w/2+margin&&Math.abs(p.z-z)<d/2+margin
}
export function objective(state){
  const i=cats.findIndex((_,i)=>!state.friends.includes(i))
  if(i>=0)return {type:'cat',index:i}
  if(!state.finished)return {type:'stage',index:0}
  return null
}
export function validTarget(state,mark){
  if(!mark||!Number.isInteger(mark.index))return false
  if(mark.type==='room')return Boolean(destinations[mark.index])
  if(mark.type==='stage')return mark.index===0
  if(!Object.hasOwn(ends,mark.type))return false
  const list=mark.type==='perch'?state.perches:mark.type==='cat'?cats:butterflies
  return Boolean(list[mark.index])&&!state[ends[mark.type]].includes(mark.index)
}
export function resolve(state,mark=state.target){
  if(!mark)return null
  if(mark.type==='room')return destinations[mark.index]
  if(mark.type==='stage')return centre
  return (mark.type==='cat'?cats:mark.type==='butterfly'?butterflies:state.perches)[mark.index]
}
export function advance(state){
  if(!validTarget(state,state.target))state.target=objective(state)
  if(state.finished&&state.target?.type==='stage')state.target=null
}
export function restore(perches,data=null){
  const source=data?.version===journalVersion?data:{}
  const state={purse:wallet(source.purse),friends:indexes(source.friends,cats.length),found:indexes(source.found,butterflies.length),
    climbs:indexes(source.climbs,perches.length),visits:indexes(source.visits,destinations.length),perches,finished:false,player:{...spawn},target:null}
  state.finished=state.friends.length===cats.length&&source.finished===true
  if(validTarget(state,source.target))state.target={type:source.target.type,index:source.target.index}
  else state.target=objective(state)
  const p=source.player
  if(p&&finite(p.x)&&finite(p.z)&&finite(p.angle)&&Math.abs(p.angle)<500&&
      p.x>=limit.west+.25&&p.z>=limit.north+.25&&p.x<=limit.east-.25&&p.z<=limit.south-.25){
    state.player={x:p.x,z:p.z,angle:p.angle}
    // The ledge used to be a lawn. Resume a pre-ledge save on the
    // launch path, and honour a saved landing only at that exact shelf.
    if(!state.friends.includes(reader)&&atReadingLedge(p,.16)&&p.onReadingLedge!==true){
      state.player={x:bookworm.x,z:bookworm.z,angle:Math.PI}
    }
  }
  return state
}
export function readProgress(){
  try{
    const record=JSON.parse(localStorage.getItem(key))
    if(record?.version!==journalVersion)return null
    if(!record.physical&&record.player){
      record.player.x*=PLAN
      record.player.z*=PLAN
      record.physical=true
    }
    return record
  }catch{return null}
}
export function saveProgress({purse,friends,found,climbs,visits,finished,target,player}){
  try{
    localStorage.setItem(key,JSON.stringify({version:journalVersion,physical:true,purse,friends,found,climbs,visits,finished,target,player}))
    return true
  }catch{return false}
}
export function resetSave(){try{localStorage.removeItem(key)}catch{}}
