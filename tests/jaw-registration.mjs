// Check the exposed opening as well as the hinge transform. A lining can
// intersect the chin at rest or disappear behind a pad during a call.
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {body,root}=cat,detail=body.parent
const head=body.skeleton.bones.find(b=>b.name==='Head')
const pose={aim:new Vector3(0,1.2,100),feet:[0,0,0,0]}
let time=0
function frame(action='',age=0){cat.update(time+=1/60,1/60,0,false,action,age,0,pose)}
for(let i=0;i<90;i++)frame()
const parts=name=>detail.userData.parts.filter(p=>p.name===name)
const ray=new Ray(new Vector3(),new Vector3(0,0,-1)),hit=new Vector3()
function front(triangles,x,y){
  ray.origin.set(x,y,1)
  let z=-Infinity
  for(const [a,b,c] of triangles){
    if(x<Math.min(a.x,b.x,c.x)||x>Math.max(a.x,b.x,c.x))continue
    if(y<Math.min(a.y,b.y,c.y)||y>Math.max(a.y,b.y,c.y))continue
    if(ray.intersectTriangle(a,b,c,false,hit))z=Math.max(z,hit.z)
  }
  assert(Number.isFinite(z),'No surface at this jaw sample')
  return z
}
function assess(open,lick=false){
  root.updateMatrixWorld(true)
  const inverse=head.matrixWorld.clone().invert()
  const at=(m,i)=>m.getVertexPosition(i,new Vector3()).applyMatrix4(m.matrixWorld).applyMatrix4(inverse)
  const {index,attributes:{skinIndex,_surface}}=body.geometry
  const points=[],skin=[],lining=[]
  for(let i=0;i<_surface.count;i++)if(_surface.getX(i)<.95&&body.skeleton.bones[skinIndex.getX(i)]===head)
    points[i]=at(body,i)
  for(let i=0;i<index.count;i+=3){
    const a=points[index.getX(i)],b=points[index.getX(i+1)],c=points[index.getX(i+2)]
    if(a&&b&&c&&Math.max(a.z,b.z,c.z)>.16&&Math.min(a.y,b.y,c.y)<-.14)skin.push([a,b,c])
  }
  const vertices=part=>Array.from({length:part.vertexCount},(_,i)=>at(detail,i+part.vertexStart))
  if(!open){
    const rest=parts('jaw').flatMap(vertices)
    assert(rest.length)
    return Math.max(...rest.map(p=>p.z-front(skin,p.x,p.y)))
  }
  const faces=detail.geometry.index
  for(const part of parts('jaw'))for(let i=part.start;i<part.start+part.count;i+=3)
    lining.push([0,1,2].map(k=>at(detail,faces.getX(i+k))))
  if(lick){
    // A raised paw can meet the very tip of a detached tongue. Sample
    // the open base ring against the actual moving mouth and muzzle.
    const joint=detail.skeleton.bones.findIndex(b=>b.name==='Tongue 0')
    const {skinIndex:ids,skinWeight:weights}=detail.geometry.attributes
    const mouth=[...lining,...skin],base=[]
    for(const p of parts('tongue'))for(let j=p.vertexStart;j<p.vertexStart+p.vertexCount;j++){
      if(ids.getX(j)!==joint||weights.getX(j)<1)continue
      const v=at(detail,j)
      base.push(front(mouth,v.x,v.y)-v.z)
    }
    assert(base.length>=8,'Incomplete tongue root')
    return Math.min(...base)
  }
  const span=v=>Math.max(...v.map(p=>p.x))-Math.min(...v.map(p=>p.x))
  const width=span(parts('nose').flatMap(vertices))
  // Use the two upper lip curves. Exclude the vertical groove under
  // the septum by its narrow span. Test both sides and the middle.
  const lip=parts('mouth').map(vertices).filter(v=>span(v)>.1*width).flat()
  assert(width>0&&span(lip)>width)
  let clearance=Infinity
  for(let j=-16;j<=16;j++){
    const x=j*.02*width
    const slice=lip.filter(p=>Math.abs(p.x-x)<.027*width)
    assert(slice.length,'Upper lip is incomplete')
    const y=slice.reduce((sum,p)=>sum+p.y,0)/slice.length-.035*width
    clearance=Math.min(clearance,front(lining,x,y)-front(skin,x,y))
  }
  return clearance
}
for(const fur of [1,0]){
  cat.setFur(fur)
  frame()
  const quiet=assess(false)
  cat.react(7)
  frame('meow',.413)
  const call=assess(true)
  frame('meow',1.23)
  cat.react(9)
  for(let i=0;i<17;i++)frame()
  const hiss=assess(true)
  for(let i=0;i<60;i++)frame()
  const release=assess(false)
  console.log('Fur',fur,'upper lining relative to the skin',{quiet,call,hiss,release})
  assert(quiet<0&&release<0,'The mouth lining protrudes while quiet')
  assert(call>0&&hiss>0,'White muzzle separates the lip and open mouth')
  let overlap=Infinity
  for(let k=0;k<=57;k++){
    frame('groom',k/60)
    if(k>=36)overlap=Math.min(overlap,assess(true,true))
  }
  console.log('Tongue root, minimum overlap',overlap)
  assert(overlap>.001,'Tongue detached from the lip during a lick')
  for(let i=0;i<60;i++)frame()
}
