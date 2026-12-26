import {createGround,motor} from '../src/physics.js'
import {createCat} from '../src/cat.js'
import {CAT_SCALE,METRES} from '../src/scale.js'
import {Vector3} from 'three'
import assert from 'node:assert/strict'

const cat=createCat(),root=cat.root,p=root.position
root.scale.setScalar(CAT_SCALE)
const tail=root.children[0].skeleton.bones.filter(b=>b.name.startsWith('Tail '))
assert.equal(tail.length,29)
// Use the visible dry hair at each link. Assuming a fixed puffed cylinder
// masks a narrow gap at a root and invents contact at the tapered tip.
const {geometry:{attributes:g},userData:{parts}}=root.children[0]
const {vertexStart,vertexCount}=parts.find(p=>p.name==='tailFur')
const cross=tail.map(()=>[])
for(let i=vertexStart;i<vertexStart+vertexCount;i++){
  const link=Math.round(g.skinIndex.getX(i)-tail[0].index+g.skinWeight.getY(i))
  cross[link].push(Math.hypot(g.position.getX(i),g.position.getY(i)))
}
const contour=cross.map(v=>v.sort((a,b)=>a-b)[Math.floor(v.length*.97)])
assert(contour.every(r=>r>.048&&r<.128),'Recheck the measured resting silhouette')
const {max,hypot,PI}=Math
const last=new Vector3(),point=new Vector3()
const terrain=createGround(true)
const bench=terrain.bench(-5,47,0)
terrain.solid(2,47,1,12,4)
terrain.solid(6,47,2.4,2.1,.89)
const move=motor(root,terrain)
let t=0,reads=0,maxStretch=0,penetration=0,deepest=-Infinity,freeDrop=0
const fail={}
let id,dt
function sample(seconds,x=0,z=0,gesture='',drop=false){
  for(let i=0;i<Math.round(seconds/dt);i++){
    const frame=move.frame(dt,x,z)
    cat.update(t+=dt,dt,frame.speed,frame.jumping,gesture,i*dt,frame.turn,{terrain,jump:frame.jump})
    root.updateMatrixWorld(true)
    for(let j=0;j<tail.length;j++){
      point.setFromMatrixPosition(tail[j].matrixWorld)
      if(j)maxStretch=max(maxStretch,Math.abs(last.distanceTo(point)-1.495*CAT_SCALE/28))
      if(drop)freeDrop=max(freeDrop,p.y-point.y)
      last.copy(point)
      const radius=CAT_SCALE*contour[j]
      let depth=radius-point.y,label='floor'
      for(const b of terrain.near(point.x,point.z)){
        const d=radius-max(b.left-point.x,point.x-b.right,b.front-point.z,point.z-b.back,point.y-b.h)
        if(d>depth){label=b.part||'solid';depth=d}
      }
      reads++
      if(depth>.005){
        const group=id+' '+label
        if(!fail[group]||fail[group][0]<depth)fail[group]=[depth,j,frame.jump?.phase,i,...p,...point]
        penetration++
      }
      deepest=max(deepest,depth)
    }
  }
}
for(const fps of [30,60,120]){
  dt=1/fps
  for(const [x,z] of [[0,1.18],[0,-1.15],[2.18,.06],[-2.45,.02],[1.96,-1.8]]){
    id='jump '+x+'/'+z
    move.reset(bench.x+x,bench.z+z,Math.atan2(-x,-z))
    sample(.6)
    assert(move.pounce())
    sample(1.6)
    assert.equal(p.y,bench.h)
  }
  for(const yaw of [PI/2,-PI/2]){
    move.reset(bench.x,bench.z+.06,yaw)
    for(const k of ['sit','groom','purr','nap','stretch','roll']){
      id='seat '+k
      sample(k==='roll'?3.7:1.4,0,0,k)
    }
  }
  for(const yaw of [-PI/2,-PI*.37,-PI*.63]){
    id='wall'
    move.reset(1.15,47,yaw)
    sample(1.4)
    sample(1.6,0,0,'nap')
    sample(1.25,0,0,'stretch')
  }
  id='edge'
  move.reset(6,46.19,0)
  sample(.4)
  sample(2.2,0,0,'sit',true)
}
console.log({reads,maxStretch,penetration,deepest:deepest*METRES,freeDrop})
if(penetration)console.log(Object.entries(fail).map(([k,v])=>[k,v.map(n=>Number.isFinite(n)?Number(n.toFixed(4)):n).join(' ')]))
assert(freeDrop*METRES>.17,'The plume stayed rigid beyond an open edge')
assert(maxStretch<1e-6)
assert.equal(penetration,0)
