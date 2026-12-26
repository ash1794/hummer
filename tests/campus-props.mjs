// node tests/campus-props.mjs
import assert from 'node:assert/strict'
import {Group,Raycaster,Scene,Vector3} from 'three'
import {fromSite,onSite,placement,readingSite,siteBox} from '../src/campus-props.js'
import {cats,readingLedge} from '../src/layout.js'
import {createPerches} from '../src/perches.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE,mapPoint,PLAN} from '../src/scale.js'

const close=(a,b)=>assert(Math.abs(a-b)<.0001,a+' should be near '+b)
const friend=cats.find(cat=>cat.ledge)
const original=mapPoint(-6,-37.78)
close(friend.x,original.x)
close(friend.z,original.z)
assert.equal(friend.ledge,readingLedge)
assert.throws(()=>placement(5,7,Math.PI/4),RangeError)
assert.throws(()=>readingSite(placement(5,7),1),RangeError)
assert.throws(()=>readingSite(placement(5,7),4),RangeError)

for(const turn of [-1,0,1,2]){
  const yaw=turn*Math.PI/2,site=placement(24+turn*3.1,29-turn*7.13,yaw)
  const benchGround=createGround(true),seat=benchGround.bench(site.x,site.z,yaw)
  const visitor=new Group(),start=onSite(site,.25,2.2)
  visitor.scale.setScalar(CAT_SCALE)
  const pounce=motor(visitor,benchGround)
  for(const blocked of [false,true]){
    if(blocked)siteBox(benchGround.solid,site,0,1.29,4,.18,3)
    pounce.reset(start.x,start.z,yaw+Math.PI)
    assert(pounce.pounce())
    for(let i=0;i<90;i++)pounce.frame(1/60,0,0)
    const end=fromSite(site,visitor.position.x,visitor.position.z)
    assert.equal(visitor.position.y,blocked?0:seat.h)
    if(blocked)assert(end.t>1.38)
    else assert(end.t>0&&end.t<.25&&Math.abs(end.s-.25)<.01)
  }
  const shelf=readingSite(site,1.09*PLAN),{x,z,h,approach}=shelf
  const scene=new Scene(),terrain=createGround()
  const {perches}=createPerches(scene,terrain,true,shelf)
  assert.equal(perches.length,6)
  const stone=scene.getObjectByName('Library · red brick and sandstone')
  scene.updateMatrixWorld(true)
  const top=new Raycaster(new Vector3(),new Vector3(0,-1,0))
  // Check both long edges and both short edges independently of the
  // placement transform used by the renderer. Allow small mortar joints.
  for(const side of [-1,1])for(const [s,t] of [[2.52*side,.29],[.31,1.61*side]]){
    const u=x+s*Math.cos(yaw)+t*Math.sin(yaw),v=z-s*Math.sin(yaw)+t*Math.cos(yaw)
    close(onSite(site,s,t).x,u)
    close(onSite(site,s,t).z,v)
    close(fromSite(site,u,v).s,s)
    close(fromSite(site,u,v).t,t)
    top.ray.origin.set(u,h+1,v)
    const hit=top.intersectObject(stone)[0]
    assert(hit&&Math.abs(hit.point.y-h)<.04)
    assert.equal(terrain.floor(u,v,Infinity,0),h)
    const outside=onSite(site,s*1.26,t*1.26)
    assert.equal(terrain.floor(outside.x,outside.z),0)
    top.ray.origin.set(outside.x,h+1,outside.z)
    assert.equal(top.intersectObject(stone).length,0)
  }
  const root=new Group()
  root.scale.setScalar(CAT_SCALE)
  const move=motor(root,terrain)
  move.reset(approach.x,approach.z,yaw+Math.PI)
  assert.equal(root.position.y,0)
  move.jump()
  const events=[]
  for(let i=0;i<116;i++)events.push(...move.frame(1/60,0,0).events)
  assert.deepEqual(events,['takeoff','catch','climb','land'])
  assert.equal(root.position.y,h)
  assert.equal(move.state.reading,shelf)
  const end=fromSite(site,root.position.x,root.position.z)
  assert(end.t>0&&end.t<shelf.depth/2&&Math.abs(end.s)<.01)
}
console.log('Four orientations passed for moved benches, blocked approaches, library stone, grips and landings.')
