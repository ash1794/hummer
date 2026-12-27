import {CAT_SCALE,metres} from '../src/scale.js'
import {Group} from 'three'
import {createGround,motor} from '../src/physics.js'
import assert from 'node:assert/strict'
function route(height,{from=-1.95,step=1/60,release=false,x=0,dir=1}={}){
 const terrain=createGround()
 terrain.solid(16,1,2,2,height)
 const root=new Group()
 root.scale.setScalar(CAT_SCALE)
 const m=motor(root,terrain)
 m.reset(16+x,from,0)
 m.jump(true)
 const events=[],phases=new Set()
 let high=0,phase
 for(let t=0;t<2;t+=step){
   const s=m.frame(step,0,phase==='hang'&&release?-1:t<1.01?dir:0)
   if(s.holding&&!release)m.releaseJump()
   high=Math.max(high,root.position.y)
   events.push(...s.events)
   phase=s.jump?.phase
   if(phase)phases.add(phase)
   assert(Number.isFinite(root.position.y))
 }
 return {x:root.position.x,y:root.position.y,z:root.position.z,events,high,phases:[...phases]}
}
for (const step of [1/24,1/30,1/60,1/120,1/144]){
 const success=route(2.24,{step}),fail=route(2.55,{step}),release=route(2.24,{step,release:true})
 console.log(Math.round(1/step),[success,fail,release].map(x=>x.events+' at '+x.y))
 assert.equal(success.y,2.24)
 assert.equal(fail.y,0)
 assert.equal(release.y,0)
 assert.ok(success.phases.includes('hang')&&success.phases.includes('pull'))
 assert.ok(fail.phases.includes('slip')&&fail.phases.includes('fall'))
 assert.ok(release.phases.includes('slip'))
 assert.equal(success.events.filter(k=>k==='land').length,1)
}
const glancing=route(2.24,{x:.976})
assert.ok(glancing.phases.includes('slip'))
assert.equal(glancing.y,0)
const short=route(2.24,{from:-4.72})
assert.ok(!short.phases.includes('hang'))
assert.equal(short.y,0)
console.log('Jump, catch, glancing miss, short jump, slip and release verified')
for(const step of [1/24,1/60,1/144])for(const drop of [false,true]){
 const root=new Group(),terrain=createGround()
 root.scale.setScalar(CAT_SCALE)
 terrain.solid(16,1,2,2,2.24)
 const m=motor(root,terrain)
 m.reset(16,-1.95,0)
 m.jump(true)
 for(let t=0;t<2.4;t+=step)m.frame(step,0,t<.84?1:0)
 assert.equal(m.state.jump.phase,'hang')
 assert.equal(m.state.holding,true)
 const y=root.position.y
 for(let t=0;t<2;t+=step)m.frame(step,0,0)
 assert.ok(Math.abs(root.position.y-y)<1e-5)
 if(!drop)m.releaseJump()
 for(let t=0;t<1.6;t+=step)m.frame(step,0,drop?-1:0)
 assert.equal(m.state.jumping,false)
 assert.equal(m.state.holding,false)
 assert.equal(root.position.y,drop?0:2.24)
}
console.log('Sustained hang, release to climb, pull away to drop verified')

// The player can prepare a longer jump while the paws stay planted.
// Exercise real key-up timing, including a held key through landing.
for(const hz of [24,30,60,120,144]){
 const root=new Group()
 root.scale.setScalar(CAT_SCALE)
 const m=motor(root,createGround())
 function leap(release,forward=0,sprint=false){
   m.reset(16,-35,0)
   m.jump(release>0)
   let peak=0,lift,land,distance
   const events=[],phases=new Map()
   for(let i=0;i<hz*2;i++){
     if(i===Math.ceil(release*hz))m.releaseJump()
     const s=m.frame(1/hz,0,forward,sprint)
     const {phase,u}=s.jump??{}
     if(phase){
       assert(u>=(phases.get(phase)??0)&&u<=1,'Phase reversed at '+hz)
       phases.set(phase,u)
     }
     if(phase==='gather')assert(!s.jumping&&root.position.y===0)
     if(s.events.includes('takeoff'))lift=(i+1)/hz
     if(s.events.includes('land')){land=(i+1)/hz;distance=metres(root.position.z+35)}
     events.push(...s.events)
     peak=Math.max(peak,metres(root.position.y))
   }
   assert.deepEqual(events,['takeoff','land'])
   assert.deepEqual([...phases.keys()],['gather','rise','fall','land'])
   assert(phases.get('rise')>.8&&phases.get('fall')>.8&&phases.get('land')>.8)
   return {peak,lift,land,distance,crouch:phases.get('gather')}
 }
 const tap=leap(0),half=leap(.2),held=leap(Infinity)
 assert.deepEqual(leap(.04),tap)
 assert(tap.lift>=.083&&tap.lift<=.093+1/hz&&tap.land<.62)
 assert(held.lift>=.333&&held.lift<=.343+1/hz&&held.land<1.35)
 assert(tap.crouch<half.crouch&&half.crouch<held.crouch&&held.crouch>.98)
 assert(Math.abs(tap.peak-.30)<.003&&half.peak>.66&&half.peak<.73&&Math.abs(held.peak-1.14)<.003)
 assert.equal(held.distance,0)
 assert(Math.abs(leap(0,1).peak-.361)<.003)
 const fast=leap(0,1,true),charged=leap(Infinity,1,true)
 assert(Math.abs(fast.peak-.53)<.003&&fast.distance>3.4&&charged.distance>fast.distance+1.6)
}
console.log('Tap, partial release, charged height, sprint distance and one takeoff per press verified')
