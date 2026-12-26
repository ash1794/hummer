import {Vector3} from 'three'

// Locations on the bind-pose sculpt, in the same units as the skeleton.
// Sample both sides of the shoulders, back, hips and hocks. The reference
// pose has staggered feet. Find the nearest *skin* point so a rebuilt coat
// can change its vertex ordering, shape and blend weights.
const landmarks=[
  [.24,.605,.386],[.24,.744,.397],[.23,.81,.406],[.221,.85,.36],
  [.202,.931,.32],[.166,1.012,.28],[.121,1.074,.261],[.061,1.108,.229],[.028,1.12,.237],
  [.021,1.092,-.522],[.066,1.08,-.552],[.112,1.055,-.559],[.163,1.002,-.552],
  [.246,.883,-.547],[.263,.773,-.575],[.265,.61,-.635],[.216,.482,-.352],[.185,.434,-.339],
  [.248,.443,-.739],[.24,.426,-.711],[.249,.582,-.446],[.247,.587,-.501],
  [.257,.547,-.683],[.253,.584,-.609]
].flatMap(([x,y,z])=>[[x,y,z],[-x,y,z]])
for(const [side,z] of [[-1,.484],[1,.561],[-1,-.246],[1,-.699]]){
  for(const x of [.105,.15,.205])landmarks.push([side*x,.003,z])
  landmarks.push([side*.228,.03,z])
}

function bind(coat){
  const {position,skinIndex,skinWeight,_surface}=coat.geometry.attributes
  const {bones,boneInverses}=coat.skeleton
  const nearest=landmarks.map(()=>({index:0,distance:Infinity}))
  for(let i=0;i<position.count;i++){
    if(_surface.getX(i)>.95)continue
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    for(let k=0;k<landmarks.length;k++){
      const ref=landmarks[k],best=nearest[k]
      const dz=z-ref[2]
      if(dz*dz>=best.distance)continue
      const dx=x-ref[0],dy=y-ref[1],d=dx*dx+dy*dy+dz*dz
      if(d<best.distance){best.distance=d;best.index=i}
    }
  }
  // Store each influence in its joint's rest space. These body joints
  // are direct children of the rolling mesh, so no world update is needed.
  return nearest.map(({index})=>{
    const sample=[]
    for(let j=0;j<4;j++){
      const weight=skinWeight.getComponent(index,j)
      if(!weight)continue
      const k=skinIndex.getComponent(index,j)
      const offset=new Vector3().fromBufferAttribute(position,index).applyMatrix4(boneInverses[k])
      sample.push({bone:bones[k],offset,weight})
    }
    return sample
  })
}

export function rollSupport(mesh,ears){
  const p=new Vector3()
  let samples
  return (theta,weight,slope)=>{
    const s=Math.sin(theta),c=Math.cos(theta)
    const dx=slope?.x||0,dz=slope?.z||0
    const nx=s+c*dx,ny=c-s*dx,bias=dx*mesh.position.x
    if(!samples){
      const coat=mesh.children.find(o=>o.isSkinnedMesh&&o.geometry.attributes._surface)
      samples=coat?bind(coat):[]
    }
    let floor=Infinity
    for(const sample of samples){
      let height=0
      for(const {bone,offset,weight:w} of sample){
        p.copy(offset).multiply(bone.scale).applyQuaternion(bone.quaternion).add(bone.position)
        height+=w*(nx*p.x+ny*p.y+dz*p.z+bias)
      }
      floor=Math.min(floor,height)
    }
    // The small campus companions have procedurally lofted bodies.
    const lift=samples.length?(.003-floor)*Math.min(1,weight*6):(Math.hypot(.296*s,.318*c)-.324*c)*weight
    // Fold a pinna only where its outer rim approaches the ground. Following
    // the three local pivots also accounts for the head leading the shoulders.
    for(let i=0;i<ears.length;i++){
      const ear=ears[i],dir=i?1:-1
      p.set(dir*.124,.289,.02)
      for(let b=ear.children[0];b!==mesh;b=b.parent)
        p.multiply(b.scale).applyQuaternion(b.quaternion).add(b.position)
      const pressure=Math.min(1,Math.max(0,(.014-lift-nx*p.x-ny*p.y-dz*p.z-bias)/.116))
      ear.rotation.x-=1.03*pressure
      ear.rotation.y+=dir*.25*pressure
      ear.rotation.z+=dir*.56*pressure
    }
    return lift
  }
}
