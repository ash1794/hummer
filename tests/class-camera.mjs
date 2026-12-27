// node tests/class-camera.mjs
import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Vector3} from 'three'
import {createClassCamera} from '../src/class-camera.js'
import {field,bellStart} from '../src/bell.js'
import {createRules} from '../src/late.js'
import {bellMoves} from '../src/bell-input.js'
import {motor} from '../src/physics.js'
import {CAT_SCALE} from '../src/scale.js'
import {campus} from './swarm/campus.mjs'

const world=campus(),{terrain}=world,dt=1/60
const root=new Group(),p=root.position,cat={root}
root.scale.setScalar(CAT_SCALE)
const move=motor(root,terrain),camera=new PerspectiveCamera(48,1,.026,735)
const rig=createClassCamera(world,camera),v=new Vector3()
function inShot(x,y,z,label){
  v.set(x,y,z).project(camera)
  assert(Math.abs(v.x)<1&&Math.abs(v.y)<1&&v.z<1&&v.z>-1,label+' off camera at '+v.toArray())
}
for(const aspect of [320/740,390/844,1,16/9,844/390]){
  camera.aspect=aspect
  const {step,f}=field(createRules,terrain),detect=bellMoves()
  move.reset(bellStart.x,bellStart.z,0)
  rig.reset(p,0)
  let lock
  for(let i=0;i<=270;i++){
    const t=i*dt,walking=i>=20&&i<83
    if(i===20)move.jump()
    const m=move.frame(dt,0,walking?1:0,false)
    const age=i<114?0:(i-113)*dt
    m.action=i<114?'':'sit'
    m.moving=walking
    m.motion=true
    step(dt,p,detect(dt,m.action,age,m),m.action,age)
    const lens=rig.frame(t,dt,cat,m,-1,f)
    if(i===0)lock={projection:camera.projectionMatrix.clone(),distance:lens.focus,rotation:camera.quaternion.clone()}
    const pass='aspect '+aspect+', frame '+i
    assert(lock.projection.equals(camera.projectionMatrix),'Automatic lens shift '+pass)
    assert.equal(lens.focus,lock.distance,'Automatic zoom '+pass)
    assert(camera.quaternion.angleTo(lock.rotation)<1e-6,'Automatic orbit '+pass)
    assert.equal(rig.steer(0,1,dt),0)
    inShot(p.x,p.y+.52,p.z+.3,'Hummer')
    for(const a of f.actors.slice(0,2)){
      inShot(a.x,2.54,a.z,'Student head')
      inShot(a.x,1.12,a.z,'Student torso')
    }
  }
  assert.equal(f.count,2)
  const before=camera.position.clone()
  rig.zoom(1.24)
  rig.drag(44,17)
  for(let i=0;i<30;i++)rig.frame(i*dt,dt,cat,move.state,-1,f)
  assert(camera.position.distanceTo(before)>.5&&rig.lookCount>=2)
  assert(Math.abs(rig.steer(0,1,dt))>.1&&rig.view===rig.steer(1,0,dt))
  rig.reset(p)
  const state={motion:false,jumping:true,floor:0,speed:1}
  rig.frame(0,dt,cat,state,-1,f)
  const steady=camera.position.clone()
  for(let i=0;i<=60;i++){
    p.y=1.9*Math.sin(i*Math.PI/60)
    rig.frame(i*dt,dt,cat,state,-1,f)
    assert(camera.position.distanceTo(steady)<1e-8,'Automatic lift with reduced motion')
    inShot(p.x,p.y+.53,p.z+.4,'Jump')
  }
}
// Sweep right past the post beside the second pair. Obstruction relief
// may elevate the lens but it must never redirect the held movement.
const lamp=terrain.solids.find(b=>b.h===5&&Math.abs(b.x-bellStart.x+11.16)<.05&&Math.abs(b.z-bellStart.z-16.05)<.05)
assert(lamp,'Missing lane lamp')
rig.reset(p)
for(let i=-90;i<=90;i++){
  p.set(lamp.x+i*.023,0,lamp.z+1.4)
  rig.frame(i*dt,dt,cat,{motion:true,moving:true},-1)
  assert.equal(terrain.sight(v.set(p.x,.67,p.z),camera.position,.11,.08),1)
  assert.equal(rig.steer(0,1,dt),0)
}
console.log('Class camera retained the first pair, held poses and steering at five aspects. Drag, reduced motion and lamp clearance passed.')
