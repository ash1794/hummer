import {CAT_SCALE} from '../src/scale.js'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {createGround,motor} from '../src/physics.js'
import {createCamera} from '../src/camera.js'
import {createCat} from '../src/cat.js'

const {PI,atan2,hypot,sin,cos,abs}=Math
const cat=createCat(),p=cat.root.position
cat.root.scale.setScalar(CAT_SCALE)
const contact=cat.root.children[0].skeleton.bones.filter(b=>['Paw','Ruff','Spine','Head','Ear'].includes(b.name))
const camera=new PerspectiveCamera(54,1,.045,410),v=new Vector3()
let shots=0,frames=0
const bad=new Map()
for(const a of [0,PI*.5,PI,-PI*.5]){
  const terrain=createGround(),seat=terrain.bench(-5,47,a)
  const {nx,nz}=seat
  const m=motor(cat.root,terrain)
  const rig=createCamera({terrain},camera)
  const world=(s,t)=>[s*nz+t*nx,-s*nx+t*nz]
  const heading=(s,t)=>atan2(...world(s,t))
  let id,t=0,dt
  function reset(s,f,yaw=heading(-s,-f)){
    const [x,z]=world(s,f)
    m.reset(x+seat.x,z+seat.z,yaw)
    rig.reset(p,yaw)
    t=0
  }
  function frame(s=0,f=0,sprint=false){
    const [x,z]=world(s,f)
    const state=m.frame(dt,x,z,sprint)
    state.moving=hypot(s,f)>.05
    cat.update(t+=dt,dt,state.speed,state.jumping,'',0,state.turn,{jump:state.jump})
    rig.frame(t,dt,cat,state)
    cat.root.updateMatrixWorld(true)
    frames++
    assert.equal(terrain.sight(v.copy(p).setY(p.y+.97*CAT_SCALE),camera.position,.085,.07),1)
    for(const joint of contact){
      v.setFromMatrixPosition(joint.matrixWorld)
      if(v.y<terrain.floor(v.x,v.z,Infinity,.038)-.018){
        const key=id+' '+joint.name+' '+(state.jump?.phase||'ground')
        if(!bad.has(key))bad.set(key,[...p.toArray(),...v.toArray(),t].map(v=>+v.toFixed(3)))
      }
      v.project(camera)
      assert(abs(v.x)<1&&abs(v.y)<1,'Camera cropped '+id+' '+joint.name+' '+[v.x,v.y].join())
    }
  }
  function advance(seconds,...args){for(let i=0;i<Math.round(seconds/dt);i++)frame(...args)}
  for(const fps of [24,60,144]){
    dt=1/fps
    for(const aspect of [390/844,16/9]){
      camera.aspect=aspect
      for(const [s,f] of [[0,.96],[0,-1],[2.25,0],[-2.25,0],[0,1.33],[0,-1.36],[2.62,0],[-2.62,0],[1.82,1.78],[-1.85,-1.8],[0,2.9]]){
        for(const pounce of [true,false]){
          id=[s,f,pounce?'pounce':'tap'].join('/')
          reset(s,f);advance(.23)
          if(pounce)assert(m.pounce())
          else m.jump()
          advance(1.44)
          assert.equal(p.y,seat.h,id)
          assert.equal(m.state.jumping,false)
          const along=(p.x-seat.x)*nz-(p.z-seat.z)*nx
          const depth=(p.x-seat.x)*nx+(p.z-seat.z)*nz
          assert(abs(along)<.72&&abs(depth)<.12)
          assert(abs(sin(cat.root.rotation.y)*nx+cos(cat.root.rotation.y)*nz)<.001)
          for(const joint of contact)if(joint.name==='Paw'){
            v.setFromMatrixPosition(joint.matrixWorld)
            assert.equal(terrain.floor(v.x,v.z,Infinity,.015),seat.h)
          }
          shots++
        }
      }
      id='scoot'
      reset(0,.061,heading(1,0))
      advance(.5,1,0)
      advance(.32)
      assert.equal(p.y,seat.h)
      advance(.65,-1,0)
      advance(.34)
      assert.equal(p.y,seat.h)
      id='backrest'
      reset(0,.061,heading(1,0))
      advance(.48,0,-1)
      advance(.4)
      assert.equal(p.y,seat.h)
      id='approach'
      reset(0,3.6)
      advance(.87,0,-1,true)
      advance(.24)
      assert.equal(p.y,0)
      assert(hypot(p.x-seat.x,p.z-seat.z)>.94)
      id='clear'
      m.jump(true)
      advance(1.48,0,-1,true)
      assert.equal(p.y,0)
      assert((p.x-seat.x)*nx+(p.z-seat.z)*nz<-2)
      id='away'
      reset(0,1.34,heading(0,1))
      m.pounce()
      advance(1.04)
      assert.equal(p.y,0)
      assert(hypot(p.x-seat.x,p.z-seat.z)>4)
    }
  }
}
if(bad.size)console.log(Object.fromEntries(bad))
assert.equal(bad.size,0)
console.log({shots,frames})
