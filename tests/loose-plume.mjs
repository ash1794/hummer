// Run with node tests/loose-plume.mjs. Sample the displacement field the
// GPU sees, keeping the underlying pose fixed to isolate inertial motion.
import assert from 'node:assert/strict'
import {ShaderLib,Vector3} from 'three'
import {createCat} from '../src/cat.js'
import {CAT_SCALE} from '../src/scale.js'
import {TROT,SPRINT} from '../src/physics.js'

const cat=createCat(),root=cat.root,mesh=root.children[0]
root.scale.setScalar(CAT_SCALE)
const tail=mesh.skeleton.bones.filter(b=>b.name.startsWith('Tail '))
const {index,attributes:{plumeHair:tag,color,position}}=mesh.geometry
const {start,count,vertexStart,vertexCount}=mesh.userData.parts.find(p=>p.name==='tailFur')
const dye=color.array.slice(),dry=position.array.slice()
const compile=(material,lib)=>{
  const shader={...lib,uniforms:{}}
  material.onBeforeCompile(shader)
  assert.match(shader.vertexShader,/transformed\s*\+=\s*plumeLift/)
  return shader.uniforms
}
const {plumeFlow,plumeLift}=compile(mesh.material,ShaderLib.lambert)
const shadow=compile(mesh.customDepthMaterial,ShaderLib.depth)
assert.equal(shadow.plumeFlow,plumeFlow)
assert.equal(shadow.plumeLift,plumeLift)
const flow=plumeFlow.value
assert.equal(flow.length,tail.length*9)
assert.equal(createCat(1).root.children[0].geometry.attributes.plumeHair,undefined)

// Check the geometry rather than trusting the count of generated tags.
// The first two vertices of every ribbon must stay on their attachments.
let tips=0,mids=0
for(let i=0;i<tag.count;i++){
  const field=tag.getX(i)
  if(i<vertexStart||i>=vertexStart+vertexCount)assert.equal(field,0)
  assert(Math.abs(field)*3<=flow.length)
  if(field>0)tips++
  if(field<0)mids++
}
for(let i=start;i<start+count;){
  const j=index.getX(i)
  assert.equal(tag.getX(j),0)
  assert.equal(tag.getX(j+1),0)
  assert(tag.getX(j+2)>0&&tag.getW(j+2)>0)
  if(index.getX(i+2)===j+2)i+=3
  else{
    assert.equal(tag.getX(j+3),-tag.getX(j+2))
    assert.equal(tag.getX(j+4),-tag.getX(j+2))
    i+=9
  }
}
assert.equal(tips,15900)
assert.equal(mids,19600)

const sample=new Vector3(),joint=18
const response=k=>sample.fromArray(flow,(joint*3+k)*3).applyQuaternion(tail[joint].quaternion).x
let lastPeak=0
for(const speed of [1.25,TROT,SPRINT]){
  let reference,worst=0,peak=0
  for(const hz of [120,90,60,30,24]){
    const dt=1/hz
    root.position.x+=8
    cat.update(0,dt)
    assert(flow.every(x=>x===0),'teleport impulse')
    for(let i=0;i<2*hz;i++)cat.update(0,dt)
    const trace=[],outer=[],middle=[],inner=[]
    for(let i=0;i<2*hz;i++){
      // A half second out, reversal, then a full second at rest.
      root.position.x+=(i<hz/2?1:i<hz?-1:0)*speed*dt
      cat.update(0,dt)
      outer.push(response(0));middle.push(response(1));inner.push(response(2))
      if((i+1)%(hz/6)===0)trace.push(response(0),response(1),response(2))
    }
    assert(trace[0]<-.3&&trace[9]>.5&&trace[18]<-.25,'missing follow-through')
    assert(Math.max(...outer)>Math.max(...middle)*1.25&&Math.max(...middle)>Math.max(...inner)*1.7)
    assert(Math.max(...outer.slice(Math.ceil(1.25*hz)))>.015,'no rebound')
    assert(Math.max(...outer.slice(Math.ceil(1.6*hz)).map(Math.abs))<.022,'persistent oscillation')
    assert(flow.every(v=>Math.abs(v)<.002),'did not settle')
    reference??=trace
    worst=Math.max(worst,...trace.map((v,i)=>Math.abs(v-reference[i])))
    peak=Math.max(peak,...outer)
  }
  assert(worst<.035,'frame-rate-dependent displacement')
  assert(peak>lastPeak+.1)
  lastPeak=peak
  console.log({speed,peak:+peak.toFixed(4),maxDeviation:+worst.toFixed(4)})
}
// Tail motion alone can move the hairs. A frozen shot and the coat slider
// must leave the stored momentum untouched.
for(let i=0;i<36;i++)cat.update(i/60,1/60,0,false,'sit',i/60)
const paused=flow.slice()
assert(paused.some(x=>Math.abs(x)>.03))
cat.update(35/60,0,0,false,'sit',35/60)
cat.setFur(0)
assert.equal(plumeLift.value,0)
cat.setFur(.5)
assert.equal(plumeLift.value,.25)
cat.setFur(1)
assert.equal(plumeLift.value,1)
assert.deepEqual(flow,paused)
assert.deepEqual(color.array,dye)
assert(position.array.every((n,i)=>Math.abs(n-dry[i])<1e-8))
