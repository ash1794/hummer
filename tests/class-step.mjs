// node tests/class-step.mjs
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {createBellCast} from '../src/bell-cast.js'

const {abs,hypot,max,min,PI}=Math
for(const hz of [24,60,120]){
  const scene=new Scene(),cast=createBellCast(scene)
  const students=scene.children[0].children.filter(m=>m.isSkinnedMesh)
  const dt=1/hz,sole=new Vector3()
  // Replay a walk through the crouching photographer, a walker crossing
  // a stationary Hummer, and a jump over the same spot. Freeze both inputs.
  function pass(side,mode){
    const walking=mode==='walker',id=walking?2:4,mesh=students[id]
    let prior=0,speed=0,clear=99,shoe=99,furthest=0,lifted=false
    for(let i=0;i<=3*hz;i++){
      const t=i*dt,z=(t-1)*(walking?1.65:3.4)
      const y=mode==='jump'?max(0,1.9*(1-((t-1)/.48)**2)):0
      const cat=Object.freeze({x:side,y,z:walking?0:z})
      const actor=Object.freeze({id,x:0,z:walking?-z:0,yaw:PI,gait:t*1.65,speed:+walking,
        watch:+!walking,won:!walking,since:walking?0:t+2})
      cast.update(t,dt,cat,[actor])
      scene.updateMatrixWorld()
      const shift=mesh.position.x,dist=hypot(cat.x-shift,cat.z-mesh.position.z)
      clear=min(clear,dist)
      speed=max(speed,abs(shift-prior)/dt)
      furthest=max(furthest,abs(shift))
      prior=shift
      assert.ok(abs(mesh.position.z-actor.z)<1e-6)
      assert.ok(side*shift<=0,'changed sides during a crossing')
      const heights=[]
      for(const s of [-1,1]){
        mesh.getObjectByName('shoe'+s).getWorldPosition(sole)
        shoe=min(shoe,hypot(sole.x-cat.x,sole.z-cat.z))
        heights.push(sole.y)
      }
      if(abs(shift)>.08&&abs(heights[0]-heights[1])>.04)lifted=true
    }
    assert.equal(prior,0,'student did not return to the path')
    if(mode==='jump'||abs(side)>.8)assert.equal(furthest,0,'unneeded movement')
    else{
      assert.ok(clear>.69&&shoe>.41,'Hummer crossed a student or planted shoe')
      assert.ok(furthest<.76&&speed<3.8&&lifted,'step should be short, smooth and articulated')
    }
  }
  for(const mode of ['ground','walker','jump'])for(const side of [-.13,.13])pass(side,mode)
  pass(.89,'ground')
  // Freeze mid-crossing, then stage the final class photo. A paused clock
  // must hold the step, and rewinding for the portrait must discard it.
  const actor=Object.freeze({id:4,x:0,z:0,yaw:PI,gait:0,speed:0,watch:1,won:true,since:2})
  const cat=new Vector3()
  for(let i=0;i<=hz;i++)cast.update(i*dt,dt,cat.set(.13,0,(i*dt-1)*3.4),[actor])
  const x=students[4].position.x
  assert.ok(x<-.55)
  cast.update(1,0,cat,[actor])
  assert.equal(students[4].position.x,x)
  cast.update(-1,0,cat,[actor])
  assert.equal(students[4].position.x,0)
  cast.dispose()
  console.log('Ground crossings, jump and portrait reset at',hz,'Hz')
}
