// The sequence is a fit to one projected observation. Test timing and
// plant order on the actual rig, without treating depth as measured data.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createCat} from '../src/cat.js'
import {CAT_SCALE,METRES} from '../src/scale.js'
import {createGround} from '../src/physics.js'
import {sitMotion} from '../src/sit.js'

const ground=createGround(true),v=new Vector3()
assert.deepEqual(sitMotion(-1),sitMotion(0))
assert.deepEqual(sitMotion(83),sitMotion(63))
const near=(a,b,t)=>assert(Math.abs(a-b)<=t,`${a} outside ${b} ± ${t}`)
const observed={peak:35/15,drop:41/15,sweep:52/15}

for(const rate of [30,60,120]){
  const cat=createCat(),{root}=cat
  root.scale.setScalar(CAT_SCALE)
  root.position.set(0,0,50)
  const skeleton=root.children[0].skeleton
  const hip=skeleton.getBoneByName('Thigh'),tip=skeleton.getBoneByName('Tail 28')
  const paws=skeleton.bones.filter(b=>b.name==='Paw')
  assert.equal(paws.length,4)
  let t=0
  const dt=1/rate,pose={terrain:ground,relaxedSit:true}
  function step(action,age,speed=0){
    cat.update(t+=dt,dt,speed,false,action,age,0,pose)
    root.updateMatrixWorld(true)
    for(const bone of [hip,tip,...paws])
      assert(bone.matrixWorld.elements.every(Number.isFinite))
  }
  function measure(relaxed){
    pose.relaxedSit=relaxed
    const delay=relaxed?0:26/15
    const rows=[],lifts=new Map()
    for(let i=-2*rate;i<=4.33*rate-delay*rate;i++){
      const age=i*dt
      step(i<0?'':'sit',Math.max(0,age))
      if(i<0)continue
      const at=age+delay
      const {x,y}=v.setFromMatrixPosition(tip.matrixWorld)
      rows.push({at,x,y,hip:v.setFromMatrixPosition(hip.matrixWorld).y})
      let off=0
      for(const paw of paws){
        const rise=v.setFromMatrixPosition(paw.matrixWorld).y*METRES
        if(rise>.004){
          if(!lifts.has(paw))lifts.set(paw,at)
          off++
        }
      }
      assert(off<=2,'Must remain supported by at least two paws')
    }
    const half=(rows[0].hip+rows.at(-1).hip)*.5
    const peak=rows.reduce((a,b)=>a.y>b.y?a:b).at
    const drop=rows.find(r=>r.hip<half).at
    const sweep=rows.find(r=>r.at>46/15&&r.x>0).at
    near(peak,observed.peak,1/15)
    near(drop,observed.drop,1/15)
    near(sweep,observed.sweep,1/15)
    assert(lifts.size>=3)
    assert(lifts.get(paws[0])<lifts.get(paws[2]),'Hind step precedes first front step')
    const lower=rows.at(-1).hip
    assert((rows[0].hip-lower)*METRES>.074)
    step('',0,.3)
    for(let i=1;i<rate;i++)step('',i*dt,.3)
    assert(v.setFromMatrixPosition(hip.matrixWorld).y>lower+.087)
    console.log({rate,relaxed,peak,drop,sweep})
  }
  measure(true)
  measure(false)
  for(const stop of [1.81,2.18,2.6,2.764,3.37,3.64]){
    pose.relaxedSit=true
    for(let i=0;i<rate;i++)step('',i*dt)
    for(let i=0;i<rate*stop;i++)step('sit',i*dt)
    for(let i=0;i<rate*.8;i++)step('',i*dt,.483)
    assert(v.setFromMatrixPosition(hip.matrixWorld).y>.207,'Clear the pose while leaving')
  }
}
