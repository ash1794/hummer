// An ear-tip proxy misses the outer helix in a roll. Check both *skinned*
// pinnae, including the fine filaments that can stick through the ground.
import assert from 'node:assert/strict'
import {Matrix4,Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {actions} from '../src/layout.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE} from '../src/scale.js'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {root}=cat,mesh=cat.body.parent,point=new Vector3(),space=new Matrix4()
root.scale.setScalar(CAT_SCALE)
const cups=mesh.userData.parts.filter(p=>p.name==='ear')
const hairs=mesh.userData.parts.filter(p=>p.name==='faceFur')
assert.equal(cups.length,2)
// Ears have a separate directional lay. A face that crosses the body's
// mip lookup branch gave different pixels on successive stationary paints.
// Reproduce on a real renderer with tests/replay.mjs --reference.
const surface=mesh.geometry.getAttribute('surface')
for(const part of cups){
  let outer=0,inner=0
  for(let i=part.vertexStart;i<part.vertexStart+part.vertexCount;i++){
    const material=surface.getX(i)
    assert(material<.55,'Ear surface entered the body grain sampler')
    if(material>=.528)outer++
    if(material<.485)inner++
  }
  assert(outer>0&&inner>0,'The outer grain needs to fade over the ear rim')
}
assert.equal(hairs.length,2)
// A wider pinna can lift off first and leave the high cheek strands
// supporting the head. Project the dry tips in both levels of detail.
cat.detail(true)
const {body,head}=cat,frame=new Matrix4()
const guard=body.children.find(o=>o.name==='Guard hairs')
const cheeks=[body,guard].map(({geometry:g,skeleton:sk})=>{
  const joint=sk.bones.indexOf(head),a=g.attributes,pts=[]
  for(let i=0;i<a.position.count;i++){
    if(a._surface.getX(i)<1.28||a.skinIndex.getX(i)!==joint||a.skinWeight.getX(i)!==1)continue
    const p=new Vector3().fromBufferAttribute(a.position,i).applyMatrix4(sk.boneInverses[joint])
    if(p.y>-.081||p.z>-.065)pts.push(p)
  }
  assert(pts.length>0)
  return pts
})
function height(part){
  let min=Infinity
  for(let i=part.vertexStart;i<part.vertexStart+part.vertexCount;i++){
    mesh.getVertexPosition(i,point).applyMatrix4(space)
    min=Math.min(min,point.y)
  }
  return min
}
// The breathing phase at 24 Hz used to drive the left cheek through the floor.
for(const [hz,offset] of [[24,15.5859],[30,0],[60,0],[60,62.2404],[120,0]]){
  const dt=1/hz,sim=motor(root,createGround(true))
  sim.reset(16,-35,0)
  const rim=[Infinity,Infinity],hair=[Infinity,Infinity],face=[Infinity,Infinity]
  for(let i=-hz;i<=Math.round(actions.roll.duration*hz);i++){
    if(i===0)continue
    const t=i*dt,state=sim.frame(dt,0,0)
    cat.update(t+offset,dt,state.speed,state.jumping,i<0?'':'roll',Math.max(0,t),state.turn,
      {feet:[0,0,0,0],jump:state.jump})
    if(i<0)continue
    root.updateMatrixWorld(true)
    space.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld)
    const m=frame.copy(root.matrixWorld).invert().multiply(head.matrixWorld).elements
    for(let k=0;k<cheeks.length;k++){
      for(const p of cheeks[k])face[k]=Math.min(face[k],m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13])
    }
    for(let side=0;side<2;side++){
      rim[side]=Math.min(rim[side],height(cups[side]))
      hair[side]=Math.min(hair[side],height(hairs[side]))
    }
  }
  const report=[...rim,...hair,...face].map(x=>x.toFixed(5)).join(' ')
  console.log(hz+' Hz, lowest helix L/R, hairs L/R, cheeks base/detail',report)
  assert(Math.min(...face)>-.00001,'A dry cheek tuft went through the floor at '+hz+' Hz, '+report)
  assert(Math.min(...rim)<.030,'Roll never brought the ears near the floor')
  assert(Math.min(...rim,...hair)>-.00001,'Ear penetrated support at '+hz+' Hz, '+report)
}
