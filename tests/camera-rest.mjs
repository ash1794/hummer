import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Vector3} from 'three'
import {createCamera} from '../src/camera.js'
import {createGround,motor} from '../src/physics.js'
import {wrap} from '../src/layout.js'

const {sin,cos,abs,PI,hypot,atan2,max}=Math,rad=PI/180
const profiles=[390/844,16/9]
const summaries=[]
function setup({fps=60,aspect=16/9,configure=()=>{},start=0,front=false,listeners}={}){
  const ground=createGround(true),camera=new PerspectiveCamera(51,aspect,.026,735)
  const root=new Group(),p=root.position,cat={root},point=new Vector3(),prev=new Vector3()
  configure(ground)
  const rig=createCamera({terrain:ground,listeners},camera),motorState=motor(root,ground)
  const previous=camera.quaternion.clone()
  motorState.reset(0,0,start)
  rig.reset(p,start)
  if(front)root.rotation.y+=PI
  const dt=1/fps
  let tick=0
  function step(action='',x=0,z=0,motion=true,greeting=false,ending=-1){
    prev.copy(camera.position)
    previous.copy(camera.quaternion)
    const last=rig.view,heading=rig.steer(x,z,dt)
    const state=motorState.frame(dt,z*sin(heading)-x*cos(heading),z*cos(heading)+x*sin(heading))
    Object.assign(state,{motion,moving:hypot(x,z)>.055,action,greeting})
    rig.frame(++tick*dt,dt,cat,state,ending)
    point.copy(p)
    point.y+=.28
    assert.equal(ground.sight(point,camera.position,.082,.072),1,'camera obstruction at tick '+tick)
    return {heading,arc:abs(wrap(rig.view-last))/rad,speed:prev.distanceTo(camera.position)*fps,
      rotation:previous.angleTo(camera.quaternion)/rad}
  }
  const run=(seconds,...args)=>{for(let i=0;i<Math.round(fps*seconds);i++)step(...args)}
  run(.5)
  return {rig,root,camera,step,run,p}
}

// The camera should leave the group photo without snapping or making
// Hummer sit through an automatic second orbit. Input works immediately.
for(const fps of [24,60,144])for(const aspect of profiles)for(const go of [0,1]){
  const {rig,root,camera,step}=setup({fps,aspect,start:2.274})
  root.scale.setScalar(.37)
  for(let i=0;i<3;i++)step('nap',0,0,true,false,6)
  const start=camera.position.clone(),before=root.position.clone(),view=rig.view
  const info=step(go?'':'nap',0,go)
  assert(info.rotation<.8&&info.speed<2.2,'Group photo exit jumped '+JSON.stringify(info))
  let maxTurn=info.rotation
  for(let i=1;i<fps;i++){
    const result=step(go?'':'nap',0,go)
    maxTurn=max(maxTurn,result.rotation)
    assert(Number.isFinite(result.speed))
  }
  assert(maxTurn*fps<200,'Group exit rotated too fast')
  assert(!rig.resting)
  assert(camera.position.distanceTo(start)>.1,'Failed to resume normal play')
  if(go)assert(root.position.distanceTo(before)>.8,'Ending blocked movement')
  else assert(abs(wrap(view-rig.view))<.01)
}
for(const fps of [24,60,144])for(const aspect of profiles){
  const stats={fps,aspect:+aspect.toFixed(2),trials:0,entry:0,exit:0,total:0,drift:0,speed:0}
  for(const start of [0,2.87,-3.13])for(const x of [-1,0,1])for(const z of [-1,0,1]){
    if(!x&&!z)continue
    const {rig,p,step}=setup({fps,aspect,start})
    for(let i=0;i<3*fps;i++)stats.entry=max(stats.entry,step('sit').arc*fps)
    const expected=start+atan2(-x,z)
    assert(abs(wrap(rig.view-start))<100*rad)
    assert(abs(wrap(rig.view-start))>92*rad)
    const distance=abs(wrap(expected-rig.view))/rad
    let sweep=0
    for(let i=0;i<3*fps;i++){
      const {heading,arc,speed}=step('',x,z)
      assert(abs(wrap(heading-start))<1e-6,'pose changed movement bearing')
      stats.exit=max(stats.exit,arc*fps)
      stats.speed=max(stats.speed,speed)
      sweep+=arc
    }
    assert(abs(wrap(expected-rig.view))<.005,'camera did not recover')
    assert(p.x*sin(expected)+p.z*cos(expected)>8,'missed intended path')
    stats.total=max(stats.total,sweep)
    stats.drift=max(stats.drift,sweep-distance)
    stats.trials++
  }
  summaries.push(stats)
}
console.table(summaries.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,+v.toFixed(2)]))))
for(const stats of summaries){
  assert(stats.entry<59&&stats.exit<137,'sudden change in bearing')
  assert(stats.total<180&&stats.drift<6,'the return took the long route')
}

for(const fps of [24,60,144])for(const aspect of profiles){
  const options={fps,aspect}
  {
    const {rig,run,camera}=setup({...options,front:true})
    const paused=camera.position.clone()
    run(2,'sit')
    assert(rig.resting&&abs(rig.view)<.001,'an existing front view should hold')
    assert(camera.position.y<paused.y*.6)
    assert(camera.position.length()<paused.length()*.73)
    run(2,'groom')
    const washed=camera.position.y
    run(2,'loaf')
    assert(camera.position.y<washed+.12)
    run(2,'nap')
    assert(camera.position.y>washed+.12&&camera.position.y<paused.y*.82,'nap should show the path behind him')
    run(2.5)
    assert(!rig.resting&&camera.position.distanceTo(paused)<.001)
  }
  for(const affect of ['drag','zoom','face','photo','motion','moving']){
    const {rig,camera,run}=setup(options)
    if(affect==='drag')rig.drag(73,42)
    if(affect==='zoom')rig.zoom(1.27)
    if(affect==='face')rig.face(1.2)
    if(affect==='photo')rig.setPhoto(true)
    const motion=affect!=='motion',dz=affect==='moving'?1:0
    run(2,'',0,dz,motion)
    const prior=camera.fov,view=rig.view
    run(3,'sit',0,dz,motion)
    assert(!rig.resting,affect+' was overridden')
    assert(abs(wrap(view-rig.view))<.002&&abs(camera.fov-prior)<.01,affect+' framing drifted')
  }
  for(const trigger of ['zoom','drag','face','photo']){
    const {rig,run,camera}=setup(options)
    run(1.11,'groom')
    const base=rig.view,fov=camera.fov
    if(trigger==='drag')rig.drag(51,0)
    if(trigger==='zoom')rig.zoom(1.2)
    if(trigger==='face')rig.face(-.32)
    if(trigger==='photo')rig.setPhoto(true)
    run(2.6,'groom')
    const last=rig.view
    if(trigger==='drag')assert(abs(wrap(base-last))>.1)
    if(trigger==='zoom')assert(abs(wrap(base-last))<.003&&camera.fov<fov)
    if(trigger==='face')assert(abs(wrap(last+.32))<.003)
    if(trigger==='photo')assert(!rig.resting)
    run(1,'groom')
    assert(abs(wrap(last-rig.view))<.001,trigger+' should hold')
  }
  for(const configure of [
    g=>g.solid(.77,-.54,.4,.3,3.5),
    g=>{for(const s of [-1,1])g.solid(.97*s,0,.71,9,5.81)},
    g=>g.solid(0,-.91,8,.87,5.7),
    g=>g.bench(0,-.89,0)
  ]){
    const {rig,run,camera}=setup({...options,configure})
    run(3.25,'sit')
    const start=camera.position.clone()
    run(.45,'sit')
    assert(rig.resting&&camera.position.distanceTo(start)<.004,'unstable near an obstacle')
    run(2.8)
  }
  const greeting=setup(options)
  greeting.run(.51,'meow',0,0,true,true)
  greeting.run(.67,'meow')
  assert(!greeting.rig.resting&&abs(greeting.rig.view)<.70)
  const other=greeting.rig.view
  greeting.run(.56)
  assert(abs(greeting.rig.view-other)<.01,'lost the companion reply')
  greeting.run(3)
  assert(abs(greeting.rig.view)<.003)
  const purr=setup(options)
  purr.run(.96,'purr',0,0,true,true)
  purr.run(2.42,'purr')
  assert(!purr.rig.resting&&abs(purr.rig.view)>.3)
  for(const side of [-1,1]){
    const walker={x:side*1.2,z:-12}
    const {run,rig}=setup({...options,listeners:[walker]})
    run(3,'sit')
    assert(side*rig.view>1.65)
    const prior=rig.view
    walker.x*=-1
    walker.z=1
    run(2,'groom')
    assert.equal(rig.view,prior,'passing pedestrian changed a settled shot')
  }
}
console.log('Front poses, narrow walls, posts, benches, greeting hold, photo mode, manual views and reduced motion passed')

// Replay the same inputs with and without the pose. Force the least
// forgiving case, a full reversal in a corridor 1.33 game units wide.
for(const [name,configure] of Object.entries({
  open:()=>{},corridor:g=>{for(const s of [-1,1])g.solid(.91*s,0,.49,16,4)},
  wall:g=>g.solid(0,-.91,8,.87,5.7),bench:g=>g.bench(0,-.89)
})){
  for(const pose of ['','sit']){
    let peakAngle=0,peakDistance=0,trials=0
    for(const x of [-1,0,1])for(const z of [-1,0,1]){
      if(!x&&!z)continue
      for(const at of [.07,.34,.6,.85,1.11,1.38,1.77,2.25,2.8]){
        const {step,run}=setup({configure})
        run(at,pose)
        for(let i=0;i<180;i++){
          const {speed,rotation}=step('',x,z)
          peakAngle=max(peakAngle,rotation)
          peakDistance=max(peakDistance,speed/60)
        }
        trials++
      }
    }
    console.log(name,pose||'walking',trials,'cases. Peak degrees and displacement per tick',
      peakAngle.toFixed(3),peakDistance.toFixed(3))
    if(pose)assert(peakAngle<5&&peakDistance<.21,'abrupt pose exit in '+name)
  }
}
