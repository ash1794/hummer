// Head-space registration at the exposed face. A buried whisker can
// emerge halfway along a shaft. A nostril can show white through its base
// even when its outside edge follows the muzzle in a side view.
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {body,root}=cat,detail=body.parent
const head=body.skeleton.bones.find(b=>b.name==='Head')
const parts=name=>detail.userData.parts.filter(p=>p.name===name)
const pose={aim:new Vector3(0,1.2,100),feet:[0,0,0,0]}
for(let i=0;i<90;i++)cat.update(i/60,1/60,0,false,'',0,0,pose)
const filaments=[]
function check(fur){
  cat.setFur(fur)
  root.updateMatrixWorld(true)
  const inv=head.matrixWorld.clone().invert()
  const at=(m,i)=>m.getVertexPosition(i,new Vector3()).applyMatrix4(m.matrixWorld).applyMatrix4(inv)
  const {index,attributes:{skinIndex,_surface}}=body.geometry
  const points=[],skin=[],mouth=[]
  for(let i=0;i<_surface.count;i++)if(_surface.getX(i)<.95&&body.skeleton.bones[skinIndex.getX(i)]===head)
    points[i]=at(body,i)
  for(let i=0;i<index.count;i+=3){
    const a=points[index.getX(i)],b=points[index.getX(i+1)],c=points[index.getX(i+2)]
    if(a&&b&&c&&Math.max(a.z,b.z,c.z)>.06)skin.push([a,b,c])
  }
  const {index:faces,attributes:{color}}=detail.geometry
  const vertices=p=>Array.from({length:p.vertexCount},(_,j)=>j+p.vertexStart)
  for(const p of parts('mouth'))for(let i=p.start;i<p.start+p.count;i+=3)
    mouth.push([0,1,2].map(k=>at(detail,faces.getX(i+k))))
  const ray=new Ray(new Vector3(),new Vector3(0,0,-1)),hit=new Vector3()
  function front(triangles,x,y){
    ray.origin.set(x,y,1)
    let z=-Infinity
    for(const [a,b,c] of triangles){
      if(x<Math.min(a.x,b.x,c.x)||x>Math.max(a.x,b.x,c.x))continue
      if(y<Math.min(a.y,b.y,c.y)||y>Math.max(a.y,b.y,c.y))continue
      if(ray.intersectTriangle(a,b,c,false,hit))z=Math.max(z,hit.z)
    }
    return z
  }
  const gap=p=>p.z-front(skin,p.x,p.y)
  // The eyelid rolls into the brow. A cliff here is easy to miss
  // from straight on but leaves a flat strip visible in profile.
  const {surface,skinWeight}=detail.geometry.attributes
  const lidRim=parts('lid').flatMap(vertices)
    .filter(i=>Math.abs(surface.getX(i)-.033)<.001&&skinWeight.getY(i)===0)
    .map(i=>gap(at(detail,i)))
  assert(lidRim.length>0&&Math.max(...lidRim)<.008,'Raised step between the upper lid and brow')
  const vestibule=parts('nose').flatMap(vertices).filter(i=>color.getX(i)<.08).map(i=>at(detail,i))
  assert(vestibule.some(p=>p.x<0)&&vestibule.some(p=>p.x>0),'Missing left or right nostril')
  const nostril=Math.min(...vestibule.map(gap))
  const philtrum=Math.min(...Array.from({length:43},(_,j)=>{
    const y=-.153-.0005*j
    return front(mouth,0,y)-front(skin,0,y)
  }))
  // Select the long vibrissae by span. This excludes their follicles
  // and the short strands above the brow regardless of vertex ordering.
  const roots=[],shafts=[]
  for(const part of parts('whiskers')){
    const groups=new Map()
    for(let i=part.start;i<part.start+part.count;i+=3){
      const ids=[0,1,2].map(k=>faces.getX(i+k))
      const union=new Set(ids.flatMap(i=>[...(groups.get(i)??[i])]))
      for(const v of union)groups.set(v,union)
    }
    for(const group of new Set(groups.values())){
      const v=Array.from(group,i=>at(detail,i)).sort((a,b)=>Math.abs(a.x)-Math.abs(b.x))
      if(Math.abs(v.at(-1).x-v[0].x)<.17)continue
      if(fur===1){
        // One rail of the curved four-sided tube, in arc order.
        const ids=Array.from(group).sort((a,b)=>a-b)
        filaments.push(ids.filter((_,i)=>i%4===0))
      }
      // Four vertices around each circular cross section.
      const centre=i=>v.slice(i,i+4).reduce((p,q)=>p.add(q),new Vector3()).multiplyScalar(.25)
      roots.push(gap(centre(0)))
      shafts.push(gap(centre(4)))
    }
  }
  const buried=Math.min(...roots),lift=Math.max(...roots),exit=Math.min(...shafts)
  console.log('Fur',fur,'head-space offsets',{nostril,philtrum,roots:roots.length,buried,lift,exit})
  assert(nostril>0,'White muzzle visible inside a dark nostril')
  assert(philtrum>0,'Gap between the septum and upper lip')
  assert(roots.length===24&&buried>-.002&&lift<.0003&&exit>0,'Whiskers missing, detached or buried')
}
check(1)
check(0)

// Follow the actual whisker geometry through a nearby sighting, a
// warning, a paw wipe and a nap. Express the offsets in head space so
// head turns and crouching cannot masquerade as whisker motion.
const inv=head.matrixWorld.clone().invert()
const sample=i=>detail.getVertexPosition(i,new Vector3()).applyMatrix4(detail.matrixWorld).applyMatrix4(inv)
const origin=filaments.map(ids=>ids.map(sample))
let previous=origin,clock=1.5,slip=0,step=0,strain=0
const length=ps=>ps.slice(1).reduce((s,p,i)=>s+p.distanceTo(ps[i]),0)
const lengths=origin.map(length)
function advance(action,seconds){
  const steps=Math.round(seconds*60)
  for(let k=0;k<steps;k++){
    cat.update(clock+=1/60,1/60,0,false,action,k/60,0,pose)
    root.updateMatrixWorld(true)
    inv.copy(head.matrixWorld).invert()
    previous=filaments.map((ids,row)=>{
      const ps=ids.map(sample)
      slip=Math.max(slip,ps[0].distanceTo(origin[row][0]),ps[1].distanceTo(origin[row][1]))
      step=Math.max(step,ps.at(-1).distanceTo(previous[row].at(-1)))
      strain=Math.max(strain,Math.abs(length(ps)/lengths[row]-1))
      return ps
    })
  }
  return previous.map((ps,i)=>ps.at(-1).clone().sub(origin[i].at(-1)))
}
pose.aim.z=1.5
const near=advance('',.53)
pose.aim.z=100
advance('',.78)
cat.react(9)
const hiss=advance('',.33)
advance('',1.1)
const wipe=advance('groom',2.17)
advance('',1.32)
const nap=advance('nap',2.3)
const range=(points,key='z')=>[Math.min(...points.map(p=>p[key])),Math.max(...points.map(p=>p[key]))]
console.log({slip,step,strain,near:range(near),hiss:range(hiss),wipe:range(wipe),nap:range(nap,'y')})

const retreat=sign=>wipe.reduce((sum,p,i)=>sum+(Math.sign(origin[i][0].x)===sign?p.z:0),0)/12
assert(slip<1e-6,'Whisker roots dragged off the pad')
assert(near.every(p=>p.z>.023),'Whiskers failed to reach towards a nearby point')
assert(hiss.every(p=>p.z<-.02),'Whiskers failed to draw back on warning')
assert(nap.every(p=>p.y<-.01),'Whiskers held high during sleep')
assert(Math.abs(retreat(-1)-retreat(1))>.015,'Washing the face should fold one cheek first')
assert(step<.025&&strain<.022,'Whiskers snapped or stretched')
