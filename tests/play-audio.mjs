// node --test tests/play-audio.mjs
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Group,PerspectiveCamera,Scene,Vector3} from 'three'
import {createAdventure} from '../src/adventure.js'
import {panInView} from '../src/audio.js'
import {movementSounds,pawSurface} from '../src/game.js'
import {cats,spawn,surfaces} from '../src/layout.js'
import {createGround,motor,navigatorFor} from '../src/physics.js'
import {CAT_SCALE,mapPoint} from '../src/scale.js'

test('Chai and the heart follow the camera, independently of Hummer’s heading',t=>{
  // Use a real adventure in a private in-memory slot. Practice is silent
  // around friends and must not trigger an invitation or the heart cue.
  const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  t.after(()=>{
    if(prior)Object.defineProperty(globalThis,'localStorage',prior)
    else delete globalThis.localStorage
  })
  let disk=null
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>disk,setItem:(_,value)=>{disk=value}
  }})
  const camera=new PerspectiveCamera(48,1.5,.01,500)
  const terrain=createGround(),world={scene:new Scene(),terrain,route:navigatorFor(terrain),perches:[],low:true}
  const heard=[],audio={effect:(...args)=>heard.push(args)}
  const quest=createAdventure(world,audio,()=>{},()=>{},camera)
  const chai=cats[0],source=new Vector3(chai.x,0,chai.z)
  for(const axis of ['x','z'])for(const sign of [-1,1]){
    const p=source.clone()
    p[axis]-=1.5
    camera.position.copy(p)
    camera.position[axis==='x'?'z':'x']+=6*sign
    camera.position.y+=1
    camera.lookAt(p)
    camera.updateMatrixWorld()
    const side=Math.sign(source.clone().project(camera).x-p.clone().project(camera).x)
    assert.ok(side)
    quest.reset(true)
    for(let k=0;k<135;k++)quest.update(k/60,1/60,p,'meow',k/60,false,false,0)
    assert.deepEqual(heard.splice(0),[
      ['heart',side*.625,1],['meow',side*.5,.78*(1-1.5/14)]
    ])
    assert.equal(panInView(camera,p,source,.5,.8),side*.8)
    assert.ok(Math.abs(panInView(camera,p,p,3,.78))<1e-9)
  }
})

test('only one centred impact plays on the receiving surface at 30, 60 and 120 Hz',()=>{
  const terrain=createGround(),root=new Group(),p=root.position
  root.scale.setScalar(CAT_SCALE)
  const sim=motor(root,terrain)
  const pool=surfaces.pool
  const cases=[
    [spawn,0,'path','path'],
    [mapPoint(-13,56),0,'grass','grass'],
    [{x:spawn.x-5.5,z:spawn.z},1,'grass','path'],
    [{x:spawn.x-2,z:spawn.z},-1,'path','grass'],
    [{x:pool.x-pool.waterW/2-.88,z:pool.z},1,'terrace','splash']
  ]
  for(const hz of [30,60,120])for(const [{x,z},direction,launch,landing] of cases){
    const heard=[],audio={effect:(...args)=>heard.push(args)}
    sim.reset(x,z,direction*Math.PI/2)
    assert.equal(pawSurface(p,terrain),launch)
    sim.jump(true) // The two cross-surface shots need a long jump.
    for(let i=0;i<1.5*hz;i++)movementSounds(audio,sim.frame(1/hz,direction,0,false),p,terrain)
    assert.deepEqual(heard,[['takeoff'],landing==='splash'?['splash']:['land',0,1,null,landing]])
  }
})

test('dry surfaces, raised supports, pool and indoor floors use existing materials',()=>{
  const terrain=createGround()
  for(const court of [surfaces.basketball,surfaces.volleyball,surfaces.food]){
    assert.equal(pawSurface(court,terrain),'path')
    assert.equal(pawSurface({...court,y:1.2},terrain),'terrace')
  }
  assert.equal(pawSurface(surfaces.pool,terrain),'pool')
  assert.equal(pawSurface(spawn,createGround(true)),'terrace')
  const heard=[]
  movementSounds({effect:e=>heard.push(e)},{events:['catch','miss','climb']},spawn,terrain)
  assert.deepEqual(heard,['catch','miss','climb'])
})
