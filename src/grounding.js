import {Vector3,Quaternion,Matrix3} from 'three'

// Locations on the bind-pose sculpt, in the same units as the skeleton.
// Sample both sides of the shoulders, back, hips and hocks. The reference
// pose has staggered feet. Find the nearest *skin* point so a rebuilt coat
// can change its vertex ordering, shape and blend weights.
const landmarks=[
  [.223,.504,.341],[.241,.633,.388],[.237,.574,.384],[.179,.982,.314],[.219,.872,.288],
  // The extended marked forearm rests on its outside edge midway down.
  [.234,.653,.447],[.24,.662,.42],[.237,.78,.404],[.243,.847,-.555],
  [.24,.605,.386],[.24,.744,.397],[.23,.81,.406],[.221,.85,.36],
  [.1465,1.032,.281],[.22,.92,-.525],
  [.202,.931,.32],[.166,1.012,.28],[.121,1.074,.261],[.061,1.108,.229],[.028,1.12,.237],
  [.021,1.092,-.522],[.066,1.08,-.552],[.112,1.055,-.559],[.163,1.002,-.552],
  [.246,.883,-.547],[.263,.773,-.575],[.265,.61,-.635],[.216,.482,-.352],[.185,.434,-.339],
  [.248,.443,-.739],[.24,.426,-.711],[.249,.582,-.446],[.247,.587,-.501],
  [.257,.547,-.683],[.253,.584,-.609]
].flatMap(([x,y,z])=>[[x,y,z],[-x,y,z]])
for(const [side,z] of [[-1,.484],[1,.561],[-1,-.246],[1,-.699]]){
  for(const x of [.105,.15,.205])landmarks.push([side*x,.003,z])
  landmarks.push([side*.227,.019,z-.024],[side*.224,.008,z-.006])
  // The centre toes reach past the bounding pads as the paw rolls over.
  landmarks.push([side*.228,.03,z],[side*.217,.003,z+.007],[side*.132,.004,z+.031],[side*.168,.004,z+.028])
}

function bind(coat){
  const {position,skinIndex,skinWeight,_surface}=coat.geometry.attributes
  const {bones,boneInverses}=coat.skeleton
  // The wet coat stores a relative shape key. Transform its displacement
  // with the linear part of the inverse bind, without translating twice.
  const pressed=coat.geometry.morphAttributes.position[0],linear=new Matrix3()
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
      const delta=new Vector3().fromBufferAttribute(pressed,index).applyMatrix3(linear.setFromMatrix4(boneInverses[k]))
      sample.push({bone:bones[k],offset,delta,weight})
    }
    return sample
  })
}

// The neck yields a little when the outer cheek touches first. Measure
// the dry tips once in skull space so both detail levels share the pose.
function cheekContact(coat,head){
  const a=coat.geometry.attributes,sk=coat.skeleton,id=sk.bones.indexOf(head)
  const tips=[],p=new Vector3(),axis=new Vector3(),inv=new Quaternion()
  for(let i=0;i<a.position.count;i++){
    if(a._surface.getX(i)<1.28||a.skinIndex.getX(i)!==id||a.skinWeight.getX(i)!==1)continue
    p.fromBufferAttribute(a.position,i).applyMatrix4(sk.boneInverses[id])
    if((p.y>-.081||p.z>-.065)&&Math.abs(p.x)>.145)tips.push(p.clone())
  }
  return (nx,ny,dz,lift)=>{
    axis.set(nx,ny,dz)
    const height=lift+axis.dot(head.position)
    if(height>.36*axis.length())return
    p.copy(axis).applyQuaternion(inv.copy(head.quaternion).invert()).multiply(head.scale)
    // Leave space for the fine awns beyond the base strands. Smooth the
    // first millimetre of contact without displacing the supporting shoulder.
    let clearance=Infinity
    for(const q of tips)clearance=Math.min(clearance,p.dot(q))
    const contact=.0192-height-clearance
    if(contact>-.004){
      const rise=contact>=.004?contact:(contact+.004)**2/.016
      head.position.addScaledVector(axis,rise/axis.lengthSq())
    }
  }
}

// Both sides of the folded ear can touch the ground. Project the support
// plane into the actual cup, including its articulated upper rim. Work
// relative to Head so this also works on a bank and during a head turn.
function cupContact(mesh){
  const cups=mesh.userData.parts.filter(part=>part.name==='ear')
  const fringe=mesh.userData.parts.filter(part=>part.name==='faceFur')
  const {position,skinWeight}=mesh.geometry.attributes
  const inverse=new Quaternion(),turn=new Quaternion(),axis=new Vector3()
  const plane=new Vector3(),n=new Vector3(),bent=new Vector3(),normal=new Vector3()
  const lowest=new Vector3()
  return function settle(ear,i,nx,ny,dz,lift){
    const head=ear.parent,tip=ear.children[0],cup=cups[i]
    plane.set(nx,ny,dz)
    const height=lift+plane.dot(head.position)
    plane.applyQuaternion(inverse.copy(head.quaternion).invert()).multiply(head.scale)
    const pivot=height+plane.dot(ear.position)
    if(pivot>.39*plane.length())return
    const end=cup.vertexStart+cup.vertexCount,tuft=fringe[i]
    for(let pass=0;pass<3;pass++){
      n.copy(plane).applyQuaternion(inverse.copy(ear.quaternion).invert()).multiply(ear.scale)
      bent.copy(n).applyQuaternion(inverse.copy(tip.quaternion).invert()).multiply(tip.scale)
      const offset=n.dot(tip.position)
      let min=Infinity,index=0
      for(let j=cup.vertexStart;j<end;j++){
        const x=position.getX(j),y=position.getY(j),z=position.getZ(j)
        const root=x*n.x+y*n.y+z*n.z
        const rim=x*bent.x+y*bent.y+z*bent.z+offset
        const h=root+(rim-root)*skinWeight.getY(j)
        if(h<min){min=h;index=j}
      }
      // Only at contact, measure the actual combed fringe as well.
      // A curved lock can be supported halfway along its length and
      // changes reach when the player presses the coat down.
      if(min+pivot<.022&&tuft){
        const last=tuft.vertexStart+tuft.vertexCount
        for(let j=tuft.vertexStart;j<last;j++){
          const x=position.getX(j),y=position.getY(j),z=position.getZ(j)
          const root=x*n.x+y*n.y+z*n.z
          const rim=x*bent.x+y*bent.y+z*bent.z+offset
          // Allow the ends to come .0028 closer than the cartilage.
          const h=root+(rim-root)*skinWeight.getY(j)+.0028
          if(h<min){min=h;index=j}
        }
      }
      if(min+pivot>=.0035)return
      lowest.fromBufferAttribute(position,index)
      normal.copy(lowest).multiply(tip.scale).applyQuaternion(tip.quaternion).add(tip.position)
      lowest.lerp(normal,skinWeight.getY(index)).multiply(ear.scale).applyQuaternion(ear.quaternion)
      axis.crossVectors(lowest,plane)
      const sinScale=axis.length()
      if(sinScale<.0001)return
      // Rotate the contacting edge about its cartilage hinge, never
      // lifting the entire head or the shoulder supporting its weight.
      const angle=Math.min(.175,(.004-min-pivot)/sinScale)
      ear.quaternion.premultiply(turn.setFromAxisAngle(axis.divideScalar(sinScale),angle))
    }
  }
}

export function rollSupport(mesh,ears){
  const p=new Vector3()
  let samples,settle,cheeks
  return (theta,weight,slope,wet=0)=>{
    const s=Math.sin(theta),c=Math.cos(theta)
    const dx=slope?.x||0,dz=slope?.z||0
    const nx=s+c*dx,ny=c-s*dx,bias=dx*mesh.position.x
    if(!samples){
      const coat=mesh.children.find(o=>o.isSkinnedMesh&&o.geometry.attributes._surface)
      samples=coat?bind(coat):[]
      if(coat)cheeks=cheekContact(coat,ears[0].parent)
    }
    let floor=Infinity
    for(const sample of samples){
      let height=0
      for(const {bone,offset,delta,weight:w} of sample){
        p.copy(offset).addScaledVector(delta,wet).multiply(bone.scale).applyQuaternion(bone.quaternion).add(bone.position)
        height+=w*(nx*p.x+ny*p.y+dz*p.z+bias)
      }
      floor=Math.min(floor,height)
    }
    // The small campus companions have procedurally lofted bodies.
    const lift=samples.length?(.003-floor)*Math.min(1,weight*6):(Math.hypot(.296*s,.318*c)-.324*c)*weight
    cheeks?.(nx,ny,dz,lift+bias)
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
    if(samples.length){
      settle??=cupContact(mesh)
      for(let i=0;i<ears.length;i++)settle(ears[i],i,nx,ny,dz,lift+bias)
    }
    return lift
  }
}
