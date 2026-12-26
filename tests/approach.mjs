// Compare complete forepaw cycles during a slow approach, a walk and a
// brisk walk. The reference timings are intervals between visible contacts
// in short, oblique views. No metric body or bone lengths are assumed.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createCat} from '../src/cat.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE,METRES} from '../src/scale.js'

const ground=createGround(true),point=new Vector3()
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length
for(const hz of [24,30,60,120])for(const amount of [.10,.14,.20,.28]){
  const cat=createCat(),{root}=cat,dt=1/hz
  root.scale.setScalar(CAT_SCALE)
  const move=motor(root,ground)
  move.reset(16,-35,0)
  const paws=root.children[0].skeleton.bones.filter(b=>b.name==='Paw').reverse()
  const plants=paws.map(()=>({point:new Vector3(),down:false,land:null,lift:null}))
  const cycles=[],swings=[],support=[]
  let drift=0,separation=Infinity
  for(let i=-2*hz;i<5*hz;i++){
    const t=i*dt,forward=t>=-1&&t<4?amount:0
    const state=move.frame(dt,0,forward,false)
    cat.update(t,dt,state.speed,false,'',0,state.turn,{
      terrain:ground,feet:[0,0,0,0],turnAim:forward?0:null
    })
    root.updateMatrix()
    let count=0
    for(const [k,paw] of paws.entries()){
      const plant=plants[k]
      point.copy(cat.feet[k]).applyMatrix4(root.matrix)
      const down=Math.abs(paw.position.y)<1e-7
      if(down)count++
      if(t>=0&&t<4){
        if(k<2)separation=Math.min(separation,paw.position.distanceTo(paws[k+2].position))
        if(down&&plant.down)drift=Math.max(drift,plant.point.distanceTo(point)*METRES)
        if(k<2&&down&&!plant.down){
          if(plant.land!==null){
            cycles.push(t-plant.land)
            swings.push(t-plant.lift)
          }
          plant.land=t
        }
        if(k<2&&!down&&plant.down)plant.lift=t
      }
      if(!plant.down||t<0)plant.point.copy(point)
      plant.down=down
    }
    if(t>=0&&t<4)support.push(count)
    if(t>4.7)assert.equal(count,4,'Released input must settle all four paws')
  }
  const cycle=mean(cycles),swing=mean(swings),label=amount+' at '+hz+' Hz'
  assert(cycles.length>=4,label+' too few complete cycles')
  assert(cycle>.55&&cycle<1.18,label+' stride period '+cycle)
  assert(swing>.19&&swing<.32,label+' time off the ground '+swing)
  assert(mean(support)>(amount<=.14?2.8:2.2),label+' insufficient weight-bearing time')
  assert(drift<.006,label+' planted toe moved '+drift+' m')
  assert(separation>.13,label+' same-side paw overlap')
  console.log(label,'stride and swing in seconds',cycle.toFixed(3),swing.toFixed(3))
}
