// node tests/bell-cast.mjs
import assert from 'node:assert/strict'
import {Scene,Vector3,Quaternion} from 'three'
import {createBellCast} from '../src/bell-cast.js'
import {studentFigure} from '../src/students.js'
import {CAT_SCALE} from '../src/scale.js'

const {sin,cos,min,max,abs}=Math
const position=(m,key)=>m.getObjectByName(key).getWorldPosition(new Vector3())
const forward=(m,key,z=1)=>new Vector3(0,0,z).transformDirection(m.getObjectByName(key).matrixWorld)
const close=(a,b)=>assert.ok(abs(a-b)<1e-5)
const original=studentFigure(3)
assert.ok(original.part.frame&&!studentFigure(3,'pedestrian').part.frame)
assert.equal(original.near,studentFigure(3).near)

for(const hz of [24,60,120]){
  const scene=new Scene(),cast=createBellCast(scene),root=scene.children[0]
  const people=root.children.filter(m=>m.isSkinnedMesh)
  const shadows=root.children.find(m=>m.isInstancedMesh)
  assert.equal(people.length,8)
  assert.ok(people.every(m=>!m.getObjectByName('frame')))
  const triangles=()=>people.reduce((n,m)=>n+m.geometry.index.count/3,0)
  const cat=new Vector3(1.5,0,3.1),target=cat.clone().add(new Vector3(0,CAT_SCALE*1.07,0))
  const prior=people.map(()=>({})),dt=1/hz
  let actors,contacts=0
  for(let frame=0;frame<=hz*5;frame++){
    const t=frame*dt,gait=min(t,2.2)*1.74,yaw=-.91
    const x=sin(yaw)*(gait-2.2*1.74),z=cos(yaw)*(gait-2.2*1.74)
    actors=people.map((_,id)=>Object.freeze({id,x,z,yaw,gait,speed:t<2.2?1:0,watch:t>=2?1:0,
      won:t>=3,since:max(0,t-3)}))
    cast.update(t,dt,cat,frame%2?actors:[...actors].reverse())
    scene.updateMatrixWorld()
    assert.ok(shadows.count>=8&&shadows.count<=24)
    for(const [id,m] of people.entries()){
      close(m.position.x,x)
      close(m.position.z,z)
      m.skeleton.update()
      assert.ok(m.skeleton.boneMatrices.every(Number.isFinite))
      for(const s of [-1,1]){
        const shoe=position(m,'shoe'+s),knee=position(m,'calf'+s)
        close(position(m,'thigh'+s).distanceTo(knee),m.scale.x*.664)
        close(shoe.distanceTo(knee),m.scale.x*.664)
        const flat=t<2&&abs(m.getObjectByName('shoe'+s).rotation.x)<1e-7
        if(flat&&prior[id][s]){
          close(shoe.distanceTo(prior[id][s]),0)
          contacts++
        }
        prior[id][s]=flat?shoe:null
      }
      const head=position(m,'head')
      const gaze=forward(m,'head').dot(target.clone().sub(head).normalize())
      if(frame===Math.round(hz*2.26))assert.ok(gaze>.9,'glance should lead the feet')
      if(id===1)close(forward(m,'hand1').y,1)
      if(frame===Math.round(hz*3.72)){
        assert.ok(gaze>.95)
        if(id===0)assert.ok(head.y<1.6&&position(m,'hand1').y<.7)
        if(id===5)assert.ok(position(m,'hand-1').y>2.53&&position(m,'hand1').y>2.53)
        if(id===4){
          const phone=new Vector3(-.09,-.17,-.026).applyMatrix4(m.getObjectByName('hand1').matrixWorld)
          assert.ok(forward(m,'hand1',-1).dot(target.clone().sub(phone).normalize())>.97)
        }
      }
    }
  }
  const near=triangles()
  assert.ok(contacts>80&&near<68000)
  // End a brief meow halfway through the gesture. Cross directly behind
  // the walkers in a second take to exercise the wrapped yaw angle.
  let handSpeed=0,headSpeed=0
  for(const rear of [false,true]){
    for(let frame=0;frame<=hz*3;frame++){
      const t=frame*dt,yaw=rear?0:-.91,gait=t*1.74
      if(rear)cat.set((t-2)*3,0,-1.65+(t-1.23)*1.74)
      actors=people.map((_,id)=>({id,x:sin(yaw)*(gait-1.23*1.74),z:cos(yaw)*(gait-1.23*1.74),
        yaw,gait,speed:1,watch:t>=1&&(rear||t<1.47)?1:0,won:false,since:0}))
      cast.update(t,dt,cat,actors)
      scene.updateMatrixWorld()
      for(const [id,m] of people.entries()){
        const q=m.getObjectByName('head').getWorldQuaternion(new Quaternion())
        if(frame)headSpeed=max(headSpeed,q.angleTo(prior[id].q)/dt)
        prior[id].q=q
        for(const side of [-1,1]){
          const hand=position(m,'hand'+side)
          if(frame)handSpeed=max(handSpeed,hand.distanceTo(prior[id][side])/dt)
          prior[id][side]=hand
        }
      }
    }
  }
  assert.ok(handSpeed<13&&headSpeed<21,'gesture or gaze snapped')
  cat.set(0,0,20)
  cast.update(6,dt,cat,actors)
  const far=triangles()
  assert.ok(far<19000)
  cat.set(0,0,120)
  cast.update(7,dt,cat,actors)
  assert.ok(people.every(m=>!m.visible)&&shadows.count===0)
  let freed=0,shared=0
  for(const r of [shadows,shadows.material,shadows.geometry])r.addEventListener('dispose',()=>freed++)
  people[0].geometry.addEventListener('dispose',()=>shared++)
  people[0].material.addEventListener('dispose',()=>shared++)
  cast.dispose()
  cast.dispose()
  assert.equal(freed,3)
  assert.equal(shared,0)
  assert.equal(scene.children.length,0)
  console.log({hz,contacts,near,far,handSpeed,headSpeed})
}
