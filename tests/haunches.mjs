// Track the actual skinned triangles through long strides at game scale.
// Bone and paw tests alone cannot detect a collapsing thigh between them.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {CAT_SCALE} from '../src/scale.js'
import {createGround,motor} from '../src/physics.js'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {geometry:g}=cat.body,{position:p,_surface}=g.attributes
const tris=[],points=new Map(),A=new Vector3(),B=new Vector3()
function area(a,b,c){
  return A.subVectors(b,a).cross(B.subVectors(c,a)).length()
}
for(let i=0;i<g.index.count;i+=3){
  const ids=[0,1,2].map(k=>g.index.getX(i+k))
  if(ids.some(j=>_surface.getX(j)>.95||p.getY(j)<.29||p.getZ(j)>-.22))continue
  for(const j of ids)if(!points.has(j))points.set(j,new Vector3().fromBufferAttribute(p,j))
  const [a,b,c]=ids.map(j=>points.get(j))
  tris.push({a,b,c,rest:area(a,b,c)})
}
assert(tris.length>1000)
cat.root.scale.setScalar(CAT_SCALE)
const sim=motor(cat.root,createGround(true)),dt=1/60
sim.reset(16,-35,0)
let t=0
for(const [name,amount,frames] of [['stand',0,60],['walk',.5,90],['trot',1,90],['gallop',1,90],['turn',.76,90]]){
  const ratios=[]
  for(let n=0;n<frames;n++){
    const yaw=name==='turn'?n*dt*2.66:0
    const s=sim.frame(dt,amount*Math.sin(yaw),amount*Math.cos(yaw),name==='gallop')
    cat.update(t+=dt,dt,s.speed,s.jumping,'',0,s.turn,{feet:[0,0,0,0]})
    if(n%2)continue
    cat.root.updateMatrixWorld(true)
    for(const [i,v] of points)cat.body.getVertexPosition(i,v)
    for(const {a,b,c,rest} of tris)ratios.push(area(a,b,c)/rest)
  }
  ratios.sort((a,b)=>a-b)
  const q=x=>ratios[Math.round(x*(ratios.length-1))]
  console.log(name,'area ratios',q(.01),q(.99),q(1))
  assert(q(.01)>.25&&q(.99)<2.45&&q(1)<5.2,name+' thigh compression or stretch')
}
