// Detect a pinched armpit or a stretched elbow on the exported skin.
// Bone positions alone cannot detect either defect.
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {CAT_SCALE} from '../src/scale.js'
import {createGround,motor} from '../src/physics.js'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {index,attributes:{position:p,_surface}}=cat.body.geometry
const points=new Map(),faces=[],A=new Vector3(),B=new Vector3()
const area=(a,b,c)=>A.subVectors(b,a).cross(B.subVectors(c,a)).length()
for(let i=0;i<index.count;i+=3){
  const ids=[0,1,2].map(k=>index.getX(i+k))
  if(ids.some(j=>_surface.getX(j)>.95||p.getY(j)<.265||p.getY(j)>.905||p.getZ(j)<.105||p.getZ(j)>.69))continue
  for(const j of ids)if(!points.has(j))points.set(j,new Vector3().fromBufferAttribute(p,j))
  const [a,b,c]=ids.map(j=>points.get(j))
  const rest=area(a,b,c)
  assert(rest>0)
  faces.push({a,b,c,rest})
}
assert(faces.length>1000)
cat.root.scale.setScalar(CAT_SCALE)
const sim=motor(cat.root,createGround(true)),dt=1/60
sim.reset(16,-35,0)
let time=0
for(const [name,amount,seconds] of [
  ['stand',0,1],['walk',.5,1.5],['gallop',1,1.5],['stop',0,1],['groom',0,29]
]){
  const wash=name==='groom'
  if(wash)cat.washSide(1,0)
  let peak=0,compressed=0,samples=0
  for(let i=0;i<seconds*60;i++){
    const s=sim.frame(dt,0,amount,name==='gallop')
    cat.update(time+=dt,dt,s.speed,s.jumping,wash?'groom':'',i*dt,s.turn,{feet:[0,0,0,0],fullWash:wash})
    if(i%(wash?5:2))continue
    cat.root.updateMatrixWorld(true)
    for(const [j,v] of points)cat.body.getVertexPosition(j,v)
    for(const {a,b,c,rest} of faces){
      const ratio=area(a,b,c)/rest
      peak=Math.max(peak,ratio)
      if(ratio<.25)compressed++
      samples++
    }
  }
  const pinched=compressed/samples
  console.log(name,'max shoulder area ratio',peak,'fraction below quarter area',pinched)
  assert(peak<5.2&&pinched<.022,name+' shoulder compression or stretch')
}
