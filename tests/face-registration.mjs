// Test attachment to the fitted, deformed GLB in head space. A front view
// alone can hide a gap between the animated details and the muzzle.
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {body,root}=cat,detail=body.parent
const head=body.skeleton.bones.find(b=>b.name==='Head')
const parts=name=>detail.userData.parts.filter(p=>p.name===name)
const pose={aim:new Vector3(0,1.2,100),feet:[0,0,0,0]}
for(let i=0;i<90;i++)cat.update(i/60,1/60,0,false,'',0,0,pose)
const span=(points,axis)=>Math.max(...points.map(axis))-Math.min(...points.map(axis))
const x=p=>p.x,y=p=>p.y

// Recover open mesh boundaries from connectivity, independent of the number
// of iris rows, pinched corners or subdivisions around each nostril.
function boundaries(part){
  const edges=new Map(),index=detail.geometry.index
  for(let i=part.start;i<part.start+part.count;i+=3)for(let j=0;j<3;j++){
    const a=index.getX(i+j),b=index.getX(i+(j+1)%3)
    const key=Math.min(a,b)+','+Math.max(a,b)
    if(!edges.delete(key))edges.set(key,[a,b])
  }
  const neighbours=new Map()
  for(const [a,b] of edges.values()){
    if(!neighbours.has(a))neighbours.set(a,[])
    if(!neighbours.has(b))neighbours.set(b,[])
    neighbours.get(a).push(b)
    neighbours.get(b).push(a)
  }
  const loops=[]
  for(const start of neighbours.keys()){
    const loop=[],stack=[start]
    while(stack.length){
      const i=stack.pop()
      if(!neighbours.has(i))continue
      loop.push(i)
      stack.push(...neighbours.get(i))
      neighbours.delete(i)
    }
    loops.push(loop)
  }
  return loops
}

function check(fur){
  cat.setFur(fur)
  root.updateMatrixWorld(true)
  const inverse=head.matrixWorld.clone().invert()
  const at=(mesh,i)=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse)
  const points=p=>Array.from({length:p.vertexCount},(_,i)=>at(detail,p.vertexStart+i))
  const edges=p=>boundaries(p).map(loop=>loop.map(i=>at(detail,i)))
  const eyes=parts('iris').map(points)
  const centres=eyes.map(eye=>eye.reduce((p,v)=>p.add(v),new Vector3()).divideScalar(eye.length))
  const D=span(centres,x)
  assert(D>0,'Missing eye centres')
  const {index,attributes:{skinIndex,_surface}}=body.geometry
  const vertices=[],face=[]
  for(let i=0;i<_surface.count;i++)if(_surface.getX(i)<=.95&&body.skeleton.bones[skinIndex.getX(i)]===head)
    vertices[i]=at(body,i)
  for(let i=0;i<index.count;i+=3){
    const a=vertices[index.getX(i)],b=vertices[index.getX(i+1)],c=vertices[index.getX(i+2)]
    if(a&&b&&c&&Math.max(a.z,b.z,c.z)>0)face.push([a,b,c])
  }
  const ray=new Ray(),hit=new Vector3()
  function skin(p,side=0){
    ray.origin.copy(p)
    if(!side)ray.origin.z+=D
    ray.direction.set(side,0,side?0:-1)
    let gap=Infinity
    for(const [a,b,c] of face){
      if(p.y<Math.min(a.y,b.y,c.y)||p.y>Math.max(a.y,b.y,c.y))continue
      if(!side&&(p.x<Math.min(a.x,b.x,c.x)||p.x>Math.max(a.x,b.x,c.x)))continue
      if(ray.intersectTriangle(a,b,c,false,hit))gap=Math.min(gap,(p.z-hit.z)/D)
    }
    return gap
  }
  const lift=points=>Math.max(...points.map(p=>skin(p)))
  // The back perimeter must turn into the cheek. The inner eyelid
  // deliberately stands forward of the skin to surround the cornea.
  const outer=parts('lid').flatMap(p=>edges(p).sort((a,b)=>span(b,x)-span(a,x))[0])
  const nose=parts('nose')[0],width=span(points(nose),x)
  // Exclude the shared centre ridge and the internal nostril opening.
  const wings=edges(nose).flat().filter(p=>Math.abs(p.x)>.30*width)
  assert(outer.length>0&&span(wings,x)>.9*width,'Missing attachment edges')
  const lid=lift(outer),wing=lift(wings),lip=lift(parts('mouth').flatMap(points))
  console.log('Fur',fur,'maximum exposed offsets in eye spacings',{lid,wing,lip})
  assert(lid<.012,'Eyelid backing stands away from the cheek')
  assert(wing<.012,'Nose wing is detached from the muzzle')
  assert(lip<.025,'Lip or philtrum floats above the muzzle')

  // Check each central iris region against the solid face, straight on
  // and along its own side. Hairs, wet highlights and shadows are separate.
  for(const [i,eye] of eyes.entries()){
    const centre=centres[i]
    const core=eye.filter(p=>p.distanceTo(centre)<.08*D)
    assert(core.length>0,'Missing eye surface')
    const visible=core.filter(p=>skin(p)>0&&skin(p,Math.sign(p.x))===Infinity)
    assert(visible.length>.95*core.length,'Eye centre hidden by the skull')
  }
}
check(1)
check(0)
