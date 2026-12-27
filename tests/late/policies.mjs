import {randomSeed} from '../../src/layout.js'
import {bellStart} from '../../src/bell.js'

// Run all tactics before changing device. The first 200 matches form a
// fixed matrix. Later rounds vary reaction, travel, aim and press timing.
export const tactics=[
  'idle','stillMeow','stillJump','stillCues','stillCycle','oscillate','between',
  'patrol','oneCall','patrolMeow','seekMeow','seekJump','seekPounce','runJump',
  'random','twoButtons','cues','slowRead','group','specialist'
]
// Display intervals, stick width, drag distance and reaction time.
// A zero width means keyboard. Its last movement value is Shift.
const devices=[
  ['keys60',60,0,0,.15],['phone30',30,115,43,.30],['phone60',60,96,30,.26],
  ['compact24',24,92,29,.30],['slow15',15,96,28,.44],['soft90',90,115,29,.27],
  ['sprint120',120,115,64,.17],['shift144',144,0,1,.18],
  ['jitter',[50,24,11,34,16,19,8],92,43,.36],
  ['stalls',[16.7,16.6,65,20,90,8,16,30,12,22],115,55,.46]
]

export function plan(index,seed){
  const tactic=tactics[index%tactics.length]
  const device=Math.floor(index/tactics.length)
  const [name,hz,width,drag,delay]=devices[device%devices.length]
  const spec={index,seed,tactic,name,hz,width,drag,delay,start:.05,aim:0,poll:.1,pulse:1.21}
  if(device>=devices.length){
    const rng=randomSeed(seed)
    spec.start=.05+rng()*.48
    spec.poll=.08+.08*rng()
    spec.pulse=.85+.95*rng()
    spec.delay+=rng()*.32
    if(width){
      spec.drag+=4*rng()-2
      spec.aim=.18*rng()-.09
    }
  }
  if(tactic==='slowRead')spec.delay+=1.85
  return spec
}

// Only the suggested button, icons and rough positions in sight. Do not
// expose route, actor identity, exact deadlines or internal shot state.
function view(f){
  const students=[]
  for(const a of f.actors)if(a.clear&&!a.won){
    const x=Math.round((a.x-f.cat.x)*4)/4,z=Math.round((a.z-f.cat.z)*4)/4
    students.push({x,z,d:Math.hypot(x,z),icon:a.want})
  }
  return students.sort((a,b)=>a.d-b.d)
}

const cycle=['meow','jump','purr','sit','roll','pounce','nap','groom','loaf','stretch']
const stationary=cycle.filter(id=>id!=='pounce')
export function controller({tactic,seed,pulse}){
  const rng=randomSeed(seed)
  let direction=1,calls=0,last=-100,turn=0
  function repeat(t,period,move){
    if(t-last<period)return ''
    last=t
    return move
  }
  return f=>{
    switch(tactic){
      case 'idle':return {}
      case 'stillMeow':return calls++&&f.t<8?{}:{move:'meow',tap:true}
      case 'stillJump':return {move:'jump'}
      case 'stillCues':return {move:f.key}
      case 'stillCycle':return {move:stationary[turn++%stationary.length]}
    }
    const x=f.cat.x-bellStart.x,z=f.cat.z-bellStart.z
    if(tactic==='oscillate'){
      if(direction*x>=1.2)direction*=-1
      return {x:direction,move:repeat(f.t,.63,'meow'),tap:true}
    }
    if(tactic==='between')return z<7.6?{z:1}:{move:f.key}
    if(direction===1&&z>=32||direction===-1&&z<.4)direction*=-1
    switch(tactic){
      case 'patrol':return {z:direction}
      case 'oneCall':return {z:direction,move:calls++?'':'meow',tap:true}
      case 'patrolMeow':return {z:direction,move:repeat(f.t,.66,'meow'),tap:true}
      case 'runJump':return {z:direction,move:repeat(f.t,pulse,'jump'),tap:true}
    }

    const crowd=view(f),a=crowd[0]
    if(!a)return {z:direction}
    const approach=(target,r,move)=>target.d>r?{x:target.x,z:target.z}:{move}
    if(tactic==='cues'||tactic==='slowRead'||tactic==='specialist'){
      const target=crowd.find(p=>p.icon)||a
      if(tactic==='specialist')return approach(target,target.icon?5.25:3.1,target.icon||'jump')
      return approach(target,2,target.icon||f.key)
    }
    if(tactic==='group'||tactic==='aimed'){
      const target=crowd.find(p=>p.icon)
      if(tactic==='aimed'&&target)return approach(target,5.7,target.icon)
      const b=crowd.find(b=>b!==a&&Math.hypot(b.x-a.x,b.z-a.z)<=3.5)
      const x=b?(a.x+b.x)/2:a.x,z=b?(a.z+b.z)/2:a.z
      if(tactic==='aimed')return {x,z,move:Math.hypot(x,z)<=4.65?'jump':''}
      return Math.hypot(x,z)>1.26?{x,z}:{move:a.icon||f.key}
    }
    if(a.d>2.65)return {x:a.x,z:a.z}
    switch(tactic){
      case 'seekMeow':return {move:'meow',tap:true}
      case 'seekJump':return {move:'jump'}
      case 'seekPounce':return {move:'pounce'}
      case 'random':return {move:cycle[Math.floor(rng()*cycle.length)]}
      case 'twoButtons':return {move:turn++%2?'jump':'meow'}
    }
    throw Error('Unknown tactic '+tactic)
  }
}
