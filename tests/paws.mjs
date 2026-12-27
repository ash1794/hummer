// Inspect the real skinned sole and procedural pads in each foot's own
// frame. A planted joint alone cannot rule out a floating or split toe.
import assert from 'node:assert/strict'
import {Matrix4,Ray,Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {CAT_SCALE} from '../src/scale.js'
import {motor,createGround} from '../src/physics.js'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {body,root}=cat,detail=body.parent
const {position,normal,_surface}=body.geometry.attributes
const parts=detail.userData.parts.filter(p=>p.name==='pads')
const bones=body.skeleton.bones.filter(b=>b.name==='Paw')
assert.equal(bones.length,4)
assert.equal(parts.length,4)

function section(mesh,belongs){
  const {index,attributes:a}=mesh.geometry
  const points=new Map(),faces=[]
  for(let i=0;i<a.position.count;i++)if(belongs(i))points.set(i,new Vector3())
  for(let i=0;i<index.count;i+=3){
    const p=points.get(index.getX(i)),q=points.get(index.getX(i+1)),r=points.get(index.getX(i+2))
    if(p&&q&&r)faces.push([p,q,r])
  }
  function sample(frame){
    for(const [i,p] of points)mesh.getVertexPosition(i,p).applyMatrix4(frame)
  }
  return {points,faces,sample}
}

// The position morph has one shared set of smoothed normals. Both shapes
// must agree with the winding of each solid triangle, including the webs.
const A=new Vector3(),B=new Vector3(),C=new Vector3()
const cross=(p,q,r)=>A.subVectors(q,p).cross(B.subVectors(r,p))
const feet=bones.map((bone,k)=>{
  const part=parts[k],bind=body.skeleton.boneInverses[bone.index]
  const centre=new Vector3().setFromMatrixPosition(bind.clone().invert())
  const side=Math.sign(centre.x)
  const pads=section(detail,i=>i>=part.vertexStart&&i<part.vertexStart+part.vertexCount)
  const skin=section(body,i=>_surface.getX(i)<.95&&position.getY(i)<.16&&
    position.getX(i)*side>0&&position.getZ(i)*centre.z>0)
  assert(skin.faces.length>6500&&pads.faces.length>300)
  const normals=new Map(),digit=new Set(),contacts=Array.from({length:5},()=>[])
  for(const [i,p] of skin.points){
    normals.set(p,new Vector3().fromBufferAttribute(normal,i))
    const {x,y,z}=p.fromBufferAttribute(position,i).applyMatrix4(bind).multiply(bone.scale)
    if(z>.064&&y<.085||z>-.013&&y<.018)digit.add(p)
    if(y<.016&&z>-.005)contacts[z<.056?0:x<-.035?1:x<0?2:x<.035?3:4].push(p)
  }
  assert(contacts.every(g=>g.length>10))
  for(const wet of [1,.5,0]){
    for(const [i,p] of skin.points)p.fromBufferAttribute(position,i)
      .addScaledVector(A.fromBufferAttribute(body.geometry.morphAttributes.position[0],i),wet)
    for(const [p,q,r] of skin.faces){
      const n=C.copy(normals.get(p)).add(normals.get(q)).add(normals.get(r)).normalize()
      assert(cross(p,q,r).normalize().dot(n)>.25,'Inverted paw face on bone '+bone.index)
    }
  }
  const digits=skin.faces.filter(f=>f.every(p=>digit.has(p)))
    .map(([p,q,r])=>({p,q,r,area:cross(p,q,r).length()}))
  assert(digits.length>2000)
  return {bone,skin,pads,side,digits,contacts}
})

// Pass a ray through a cross section, returning its near and far surface.
// A missing intersection is meaningful when tracing the palm's rear edge.
const ray=new Ray(),hit=new Vector3()
function probe(mesh,x,y,z){
  const axis=[x,y,z].indexOf(null)
  ray.origin.set(x??-1,y??-1,z??-1)
  ray.direction.set(0,0,0).setComponent(axis,1)
  let low=Infinity,high=-Infinity
  for(const [a,b,c] of mesh.faces)if(ray.intersectTriangle(a,b,c,false,hit)){
    const d=hit.getComponent(axis)
    low=Math.min(low,d)
    high=Math.max(high,d)
  }
  return [low,high]
}

const dt=1/60,pose={feet:[0,0,0,0]},frame=new Matrix4()
for(let i=0;i<=108;i++)cat.update(i*dt,dt,0,false,'',0,0,pose)
root.updateMatrixWorld(true)
for(const fur of [1,0]){
  cat.setFur(fur)
  for(const {bone,skin,pads,side} of feet){
    frame.makeRotationFromQuaternion(bone.quaternion).setPosition(bone.position).invert()
    skin.sample(frame)
    pads.sample(frame)
    // Four leading arcs with shallow, distinct valleys between them.
    const outline=Array.from({length:121},(_,i)=>probe(skin,(i-60)*.001*side,.017,null)[1])
    const window=x=>outline.slice(x+50,x+71)
    const toes=[-50,-16,16,50].map(x=>Math.max(...window(x)))
    assert(Math.min(toes[1],toes[2])>Math.max(toes[0],toes[3])+.01,'Lost centre pair')
    for(const [k,x] of [-35,0,35].entries()){
      const depth=Math.min(toes[k],toes[k+1])-Math.min(...window(x))
      assert(depth>.005&&depth<.018,'Missing or overcut toe cleft on '+bone.index)
    }
    // The sole shows four beans and a three-lobed heel from below.
    // In a level profile each pad must stay behind the white outer rim.
    const exposed=(x,z)=>probe(skin,x,null,z)[0]-probe(pads,x,null,z)[0]
    for(const [x,z] of [[-.048,.084],[-.016,.101],[.017,.098],[.049,.079],[0,.033]]){
      const depth=exposed(x*side,z)
      assert(depth>.002&&depth<.008,'Buried or detached paw pad on '+bone.index)
    }
    const rear=[-.026,-.016,0,.016,.026].map(x=>{
      for(let j=0;j<30;j++)if(exposed(x,.001*j)>0)return j
      throw Error('Missing palmar cushion')
    })
    assert(rear[1]>Math.max(rear[0],rear[2])+2&&rear[3]>Math.max(rear[2],rear[4])+2,
      'Keep three distinct heel lobes')
    for(const {x,y,z} of pads.points.values()){
      if(y>.014)continue
      const [lo,hi]=probe(skin,null,y,z)
      assert(x>lo+.001&&x<hi-.001,'Pad visible in profile on '+bone.index)
    }
  }
}

// A stride changes the wrist angle, but the toe surfaces and weight
// bearing rim should hold their shape throughout the arc and landing.
root.scale.setScalar(CAT_SCALE)
const sim=motor(root,createGround(true))
let time=2
for(const fur of [1,0]){
  sim.reset(16,-35,0)
  cat.setFur(fur)
  for(const [name,amount] of [['walk',.5],['trot',1],['gallop',1],['turn',.76]]){
    let lo=Infinity,hi=0,gap=0
    const planted=[0,0,0,0],lift=[0,0,0,0]
    for(let n=0;n<72;n++){
      const yaw=name==='turn'?n*dt*2.66:0
      const s=sim.frame(dt,amount*Math.sin(yaw),amount*Math.cos(yaw),name==='gallop')
      cat.update(time+=dt,dt,s.speed,s.jumping,'',0,s.turn,pose)
      root.updateMatrixWorld(true)
      frame.copy(root.matrixWorld).invert().multiply(body.matrixWorld)
      for(const [k,{bone,skin,digits,contacts}] of feet.entries()){
        skin.sample(frame)
        for(const {p,q,r,area} of digits){
          const ratio=cross(p,q,r).length()/area
          lo=Math.min(lo,ratio)
          hi=Math.max(hi,ratio)
        }
        const down=bone.position.y===0
        if(down)planted[k]++
        else lift[k]=Math.max(lift[k],bone.position.y)
        for(const group of contacts){
          let y=Infinity
          for(const p of group)y=Math.min(y,p.y)
          assert(y>-.001,'Paw below floor during '+name)
          if(down)gap=Math.max(gap,y)
        }
      }
    }
    assert(planted.every(n=>n>=5)&&lift.every(y=>y>.04),'Stride never completed on all four paws')
    assert(gap<.0038,'Floating toe or heel during '+name)
    assert(lo>.95&&hi<1.05,'Stretched or pinched digits during '+name)
    console.log(fur?'dry':'wet',name,'max gap',gap.toFixed(5),'area ratios',lo.toFixed(3),hi.toFixed(3))
  }
}
