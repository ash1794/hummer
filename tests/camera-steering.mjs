import assert from 'node:assert/strict'
import {Group,PerspectiveCamera} from 'three'
import {createGround,motor,TROT,SPRINT} from '../src/physics.js'
import {createCamera} from '../src/camera.js'
import {simulationClock} from '../src/simulation.js'
import {CAT_SCALE} from '../src/scale.js'
import {wrap} from '../src/layout.js'

const {abs,sin,cos,max,PI,hypot}=Math,rad=PI/180
const round=n=>+n.toFixed(3)
const terrain=createGround(true)
const root=new Group()
root.scale.setScalar(CAT_SCALE)
const move=motor(root,terrain)
const rows=[]
function trial(fps,amount,degrees,running,start){
  const dt=1/fps
  const a=start+degrees*rad
  move.reset(0,0,start)
  function push(angle){
    return move.frame(dt,amount*sin(angle),amount*cos(angle),running)
  }
  for(let i=0;i<fps;i++)push(start)
  const expected=amount*(running?SPRINT:TROT)
  assert(abs(move.state.speed*SPRINT-expected)<.001)
  const initial=root.position.clone(),prior=initial.clone(),delta=initial.clone()
  let peak=0,settled=0,near=0,forward=0,drift=0,first=0,last=0
  for(let i=1;i<=fps;i++){
    const old=root.rotation.y
    push(a)
    const error=abs(wrap(a-root.rotation.y))/rad
    const rate=abs(wrap(root.rotation.y-old))/dt/rad
    if(i===1)first=rate
    if(rate>.01)last=rate
    if(error<2&&!near)near=i*dt
    if(error<.00001&&!settled)settled=i*dt
    peak=max(peak,rate)
    delta.subVectors(root.position,initial)
    forward=max(forward,delta.x*sin(start)+delta.z*cos(start))
    if(settled&&i*dt>settled+.1){
      delta.subVectors(root.position,prior)
      drift=max(drift,abs(cos(a)*delta.x-sin(a)*delta.z))
    }
    assert(Number.isFinite(hypot(root.position.x,root.position.z)))
    prior.copy(root.position)
  }
  assert(drift<.00001)
  assert(settled&&abs(move.state.speed*SPRINT-expected)<.003)
  if(!running){
    const target={45:.199,90:.321,180:.539}[abs(degrees)]
    assert(near>target-.022&&near<target+dt+.014,'turn timing')
    assert(first<peak*.32&&last<peak*.33,'uneven weight transfer')
    if(abs(degrees)===90)assert(forward<.322)
    if(abs(degrees)===180)assert(forward<.118)
  }
  rows.push({fps,amount,degrees,running,start,near:round(near),settled:round(settled),forward:round(forward),
    peak:round(peak),first:round(first),last:round(last)})
}
for(const fps of [24,30,60,90,120,144]){
  for(const start of [0,3.1,-2.93]){
    for(const degrees of [-180,-90,-45,45,90,180]){
      for(const amount of [.19,.5,1])trial(fps,amount,degrees,false,start)
      trial(fps,1,degrees,true,start)
    }
  }
  // A constant arc from the thumbstick must not alternate between
  // accelerating and planting as the angle crosses a simulation step.
  for(const rate of [.25,.75,1.4,2.7,4.3]){
    move.reset(0,0,0)
    for(let i=0;i<fps*3;i++){
      const a=rate*i/fps,old=root.rotation.y
      move.frame(1/fps,sin(a),cos(a))
      if(i>=fps)assert(abs((root.rotation.y-old)*fps-rate)<.01,'unsteady arc')
    }
  }
}
// Real RAF timestamps straddle a 1/120 s motor step even at a steady
// refresh rate. A constant turn should stay smooth through that rounding.
for(const intervals of [[1000/120],[8.3,8.4,8.3],[16.6,16.7,16.7]]){
  move.reset(0,0,0)
  const rate=1.4
  let time=0,now=5000
  const clock=simulationClock(dt=>{
    const a=rate*time
    move.frame(dt,sin(a),cos(a))
    time+=dt
  },()=>{},()=>true)
  clock.reset(now)
  for(let i=0;i<360;i++){
    const ms=intervals[i%intervals.length],old=root.rotation.y
    clock.frame(now+=ms)
    if(time>1)assert(abs((root.rotation.y-old)*1000/ms-rate)<.01,'RAF rounding changed the turn rate')
  }
}

console.table(rows.filter(r=>r.fps===60&&r.start===0&&r.degrees>0))
console.log(rows.length,'turns')

// A nearby back wall may require a three-quarter view, but it must not
// turn an intended walk into a sideways run along the wall.
for(const fps of [24,60,144])for(const aspect of [390/844,16/9]){
  const courtyard=createGround(true)
  courtyard.solid(0,-1.15,12,1,6.7)
  const m=motor(root,courtyard),camera=new PerspectiveCamera(51,aspect,.026,735)
  const rig=createCamera({terrain:courtyard},camera),dt=1/fps
  function start(){
    m.reset(0,0,0)
    rig.reset(root.position)
    for(let i=0;i<fps/2;i++)rig.frame(i*dt,dt,{root},m.state)
    assert(abs(rig.view)>.8,'missing shoulder view')
  }
  start()
  for(let i=0;i<fps*1.5;i++){
    const bearing=rig.steer(0,1,dt)
    const state=m.frame(dt,sin(bearing),cos(bearing))
    rig.frame(i*dt,dt,{root},state)
  }
  assert(abs(root.position.x)<.001&&root.position.z>4.8,'shoulder steered the cat')
  start()
  const before=rig.view
  rig.drag(14,0)
  assert(abs(wrap(rig.steer(0,1,dt)-before))<.001,'drag did not use the visible heading')
}
console.log('Camera shoulder, manual drag and sustained heading verified')
