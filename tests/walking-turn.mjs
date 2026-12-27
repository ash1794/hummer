// On the overhead turn the ears rotate ahead of the shoulders. The
// oblique view supports an ordering and a range of apparent angles.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createCat} from '../src/cat.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE,METRES} from '../src/scale.js'

const {sin,cos,abs,atan2,PI}=Math,ground=createGround(true)
const point=new Vector3()
let cases=0
for(const hz of [24,30,60,120])for(const side of [-1,1])for(const duration of [0,.7,1.2]){
  const cat=createCat(),{root}=cat,dt=1/hz
  root.scale.setScalar(CAT_SCALE)
  const sim=motor(root,ground)
  sim.reset(16,-35,0)
  const bones=root.children[0].skeleton.bones
  const [head]=bones.filter(b=>b.name==='Head')
  const shoulders=bones.filter(b=>b.name==='Shoulder')
  const thighs=bones.filter(b=>b.name==='Thigh')
  const axis=new Vector3(),contact=cat.feet.map(()=>null)
  const until=duration||.32
  let face,body,lead=0,frames=0,contacts=0,drift=0
  for(let i=-2*hz;i<=Math.ceil((until+.3)*hz);i++){
    const t=i*dt,amount=t< -1.3?0:.14
    const yaw=t<0?0:side*PI/2*(duration?Math.min(1,t/duration):1)
    const state=sim.frame(dt,amount*sin(yaw),amount*cos(yaw),false)
    cat.update(t+2,dt,state.speed,false,'',0,state.turn,{
      terrain:ground,feet:[0,0,0,0],turnAim:amount?yaw-root.rotation.y:null
    })
    if(i<0||t>until)continue
    root.updateMatrix()
    const a=axis.set(0,0,1).applyQuaternion(head.quaternion)
    const looking=side*(root.rotation.y+atan2(a.x,a.z))
    const b=axis.copy(shoulders[0].position).add(shoulders[1].position)
      .sub(thighs[0].position).sub(thighs[1].position)
    const heading=side*(root.rotation.y+atan2(b.x,b.z))
    if(looking>=PI/4)face??=t
    if(heading>=PI/4)body??=t
    lead=Math.max(lead,looking-heading)
    frames++
    for(const [k,paw] of cat.feet.entries()){
      point.copy(paw).applyMatrix4(root.matrix)
      if(abs(point.y-root.position.y)>1e-6){contact[k]=null;continue}
      contact[k]??=point.clone()
      drift=Math.max(drift,point.distanceTo(contact[k])*METRES)
      contacts++
    }
  }
  const label=hz+' Hz side '+side+' turn time '+duration
  assert(face<body,label+' head must turn before the trunk')
  assert(lead>.12&&lead<.92,label+' unreasonable head angle '+lead)
  assert(contacts/frames>1.4,label+' insufficient turning support')
  assert(drift<.006,label+' planted toe drift '+drift)
  cases++
}
console.log(cases+' walking turns passed')

// At the edge of the dead zone a released stick can briefly leave the
// motor coasting while the last paw is still carrying weight.
for(const hz of [24,30,60,120]){
  const cat=createCat(),{root}=cat,dt=1/hz
  root.scale.setScalar(CAT_SCALE)
  const sim=motor(root,ground),hold=cat.feet.map(()=>null)
  sim.reset(16,-35,0)
  let drift=0
  for(let i=-hz;i<=2*hz;i++){
    const t=i*dt,amount=t>=0&&(t<.71||t>=.97&&t<1.49)?.065:0
    const state=sim.frame(dt,0,amount,false)
    cat.update(t+1,dt,state.speed,false,'',0,state.turn,{
      terrain:ground,feet:[0,0,0,0],turnAim:amount?0:null
    })
    root.updateMatrix()
    for(const [k,paw] of cat.feet.entries()){
      point.copy(paw).applyMatrix4(root.matrix)
      if(abs(point.y-root.position.y)>1e-6){hold[k]=null;continue}
      hold[k]??=point.clone()
      drift=Math.max(drift,point.distanceTo(hold[k])*METRES)
    }
  }
  assert(drift<.006,'Foot slid on a slow stop at '+hz+' Hz by '+drift+' m')
}
console.log('Slow stops passed')

// A pivot can start mid-rise. A 30 Hz frame can straddle touchdown or
// toe-off, so follow the same world-space toe through the last 0.2 mm.
for(const side of [-1,1])for(const [sit,delay,amount,angle] of [
  [.51,2,.58,15],[3,4,.12,60],[1.03,2,.44,15],[.48,0,.35,53],[1.03,2,.12,86]
]){
  const cat=createCat(),{root}=cat,dt=1/30,yaw=side*angle*PI/180
  root.scale.setScalar(CAT_SCALE)
  const sim=motor(root,ground),hold=cat.feet.map(()=>null)
  sim.reset(16,-35,0)
  let drift=0
  for(let i=-Math.round((sit+.9)/dt);i<=delay+12;i++){
    const t=i*dt,age=sit+t,move=i>=delay?amount:0
    const state=sim.frame(dt,move*sin(yaw),move*cos(yaw),false)
    cat.update(t+5.12,dt,state.speed,false,age>=0&&i<0?'sit':'',i<0?Math.max(0,age):0,state.turn,{
      terrain:ground,feet:[0,0,0,0],turnAim:move?yaw-root.rotation.y:null
    })
    if(i<delay-1)continue
    root.updateMatrix()
    for(const [k,paw] of cat.feet.entries()){
      point.copy(paw).applyMatrix4(root.matrix)
      if(abs(point.y-root.position.y)*METRES>.0002){hold[k]=null;continue}
      hold[k]??=point.clone()
      drift=Math.max(drift,point.distanceTo(hold[k])*METRES)
    }
  }
  assert(drift<.006,'Foot slid on a '+side*angle+' degree sit exit by '+drift+' m')
}
console.log('Turning sit exits passed')
