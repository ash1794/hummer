import {Group} from 'three'
import {createGround,motor} from '../src/physics.js'
import assert from 'node:assert/strict'
function route(height,{from=-1.95,step=1/60,release=false,x=0,dir=1}={}){
 const terrain=createGround()
 terrain.solid(16,1,2,2,height)
 const root=new Group()
 root.scale.setScalar(.71)
 const m=motor(root,terrain)
 m.reset(16+x,from,0)
 m.jump()
 const events=[],phases=new Set()
 let high=0,phase
 for(let t=0;t<2;t+=step){
   const s=m.frame(step,0,phase==='hang'&&release?-1:t<.76?dir:0)
   high=Math.max(high,root.position.y)
   events.push(...s.events)
   phase=s.jump?.phase
   if(phase)phases.add(phase)
   assert(Number.isFinite(root.position.y))
 }
 return {x:root.position.x,y:root.position.y,z:root.position.z,events,high,phases:[...phases]}
}
for (const step of [1/24,1/30,1/60,1/120,1/144]){
 const success=route(2.92,{step}),fail=route(3.62,{step}),release=route(2.92,{step,release:true})
 console.log(Math.round(1/step),[success,fail,release].map(x=>x.events+' at '+x.y))
 assert.equal(success.y,2.92)
 assert.equal(fail.y,0)
 assert.equal(release.y,0)
 assert.ok(success.phases.includes('hang')&&success.phases.includes('pull'))
 assert.ok(fail.phases.includes('slip')&&fail.phases.includes('fall'))
 assert.ok(release.phases.includes('slip'))
 assert.equal(success.events.filter(k=>k==='land').length,1)
}
const glancing=route(2.9,{x:.976})
assert.ok(glancing.phases.includes('slip'))
assert.equal(glancing.y,0)
const short=route(2.92,{from:-4.72})
assert.ok(!short.phases.includes('hang'))
assert.equal(short.y,0)
console.log('Jump, catch, glancing miss, short jump, slip and release verified')
