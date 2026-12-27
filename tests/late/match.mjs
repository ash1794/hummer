import {Group} from 'three'
import {actions,interrupted,requestAction} from '../../src/actions.js'
import {bellStart,field,whistle} from '../../src/bell.js'
import {bellMoves} from '../../src/bell-input.js'
import {createRules} from '../../src/late.js'
import {stickPace} from '../../src/controls.js'
import {motor} from '../../src/physics.js'
import {CAT_SCALE,metres} from '../../src/scale.js'
import {simulationClock} from '../../src/simulation.js'
import {controller} from './policies.mjs'

const {hypot,sin,cos,atan2,round,PI}=Math
const precise=n=>round(n*1000)/1000
const keys=new Set(['','jump',...Object.keys(actions)])

// The controller supplies directions and presses. The motor and detector
// decide when an action is visible and whether the paws actually landed.
export function session(terrain){
  const root=new Group(),p=root.position
  root.scale.setScalar(CAT_SCALE)
  const move=motor(root,terrain),detect=bellMoves()
  move.reset(bellStart.x,bellStart.z,bellStart.angle)
  const {f,step}=field(createRules,terrain)
  let action='',age=0
  const cat={...f.cat}
  function press(id){
    if(id==='jump'){action='';age=0;move.jump();return true}
    const m=move.state
    const request=requestAction(action,id,age,{greeting:id==='meow',
      blocked:m.gripping||m.jumping||m.swimPhase})
    if(request==='stop'){action='';age=0}
    if(request!=='start'||id==='pounce'&&!move.pounce())return false
    action=id
    age=0
    return true
  }
  function tick(dt,x=0,z=0,run=false){
    age+=dt
    if(action&&age>actions[action].duration){action='';age=0}
    const m=move.frame(dt,x,z,run)
    if(interrupted(action,hypot(x,z)>.055,m)){action='';age=0}
    const event=detect(dt,action,age,m)
    if((event==='landing'||event==='pounce')&&(!m.events.includes('land')||m.jumping))
      throw Error('Flight credited without touchdown')
    cat.x=p.x;cat.y=p.y;cat.z=p.z;cat.yaw=root.rotation.y;cat.speed=m.speed
    step(dt,cat,event,action,age)
    return event
  }
  return {f,press,tick}
}

export function match(terrain,spec,log){
  const {f,press,tick}=session(terrain)
  const decide=controller(spec)
  const {tactic,hz,width,drag}=spec
  const {stride,run}=width?stickPace(drag,width):{stride:1,run:!!drag}
  const awards=[],moves={},wants=[],expires=[]
  let held=false,next=spec.start,x=0,z=0,time=0,frames=0,slices=0
  let travel=0,look=null,won=0
  Object.assign(log,{awards,moves})

  function sample(){
    const {x:dx=0,z:dz=0,move='',tap=false}=decide(f)
    x=z=0
    if(dx||dz){
      let angle=atan2(dx,dz)+spec.aim
      if(!width)angle=round(angle*4/PI)*PI/4
      x=stride*sin(angle)
      z=stride*cos(angle)
    }
    if(move&&press(move)&&!tap)held=true
    next=f.t+spec.poll
  }
  function slice(dt){
    if(f.done)return
    const {x:ox,z:oz}=f.cat
    const event=tick(Math.min(dt,whistle-f.t),x,z,run)
    slices++
    log.at=precise(f.t)
    if(event){
      moves[event]=(moves[event]||0)+1
      if(held){
        held=false
        next=f.t+spec.delay
        if(tactic==='aimed'&&event==='landing')x=z=0 // release the stick on touchdown
      }
    }
    if(held&&f.t-next>4)throw Error('Move failed to complete')
    travel+=hypot(f.cat.x-ox,f.cat.z-oz)
    if(!Number.isFinite(f.t+travel+f.cat.y+f.cat.yaw+f.cat.speed))throw Error('Invalid cat state')
    if(!f.hint||f.hint.length>35||f.message.length>38||!keys.has(f.key))throw Error('Invalid prompt')
    for(const a of f.actors){
      if(!(a.watch>=0&&a.watch<=1&&Number.isFinite(a.d+a.x+a.z)&&keys.has(a.want)))throw Error('Invalid student '+a.id)
      if(look===null&&(a.watch>=.6||a.won||f.message))look=log.at
      const bit=1<<a.id
      if(a.won&&!(won&bit)){
        awards.push({at:log.at,id:a.id,move:event,d:precise(a.d)})
        const jump=event==='landing'
        if(jump&&awards.length===1)throw Error('Flying shot before first portrait')
        if(jump&&wants[a.id]&&expires[a.id]>f.t)throw Error('Flying shot replaced a request')
        if(!a.clear||a.d>(jump?6.3:6))throw Error('Credit outside shot range or sight')
        if(!jump&&(!event||event!==wants[a.id]))throw Error('Credit without requested pose')
        won|=bit
      }else if(!a.won&&(won&bit))throw Error('Lost student '+a.id)
      wants[a.id]=a.want
      expires[a.id]=a.until
    }
    if(f.count!==awards.length)throw Error('Repeated credit')
  }
  const clock=simulationClock(slice,()=>{},()=>!f.done)
  clock.reset(0)
  while(!f.done){
    if(frames>=15000)throw Error('Round failed to stop')
    if(!held&&f.t+1e-8>=next)sample()
    time+=Array.isArray(hz)?hz[frames%hz.length]:1000/hz
    frames++
    clock.frame(time)
  }
  Object.assign(log,{score:f.count,first:awards[0]?.at??null,look,finish:f.finishAt?precise(f.finishAt):null,
    frames,slices,metres:precise(metres(travel))})
  if(f.finishAt?f.count!==8:Math.abs(f.t-whistle)>1e-6)throw Error('Premature bell')
  if(['idle','stillMeow','stillJump','patrol','oneCall','patrolMeow','seekMeow','oscillate','seekPounce','runJump','seekJump'].includes(tactic)&&f.count)
    throw Error('Scored without a shot')
  if(tactic==='cues'&&(!log.finish||log.first>8))throw Error('Following the prompts failed')
  if(tactic==='aimed'&&(!log.finish||!awards.some(a=>a.move==='landing')))throw Error('No flying finish')
  if(tactic.startsWith('still')&&f.count>2)throw Error('Stationary farming')
}
