import assert from 'node:assert/strict'
import {ShaderLib,Vector3} from 'three'
import {loadCharacter,sampleIdentity} from '../model/identity.mjs'
import {callReply} from '../src/temperament.js'

// Measure the coat, including the mobile vertex offsets, at five different
// stations. The distal patches are colour changes, never extra geometry.
const cat=await loadCharacter({staged:process.argv.includes('--staged')})
sampleIdentity(cat)
const {body}=cat,mesh=body.parent,v=new Vector3()
const {position,skinIndex,skinWeight,pilo}=mesh.geometry.attributes
const {vertexStart,vertexCount}=mesh.userData.parts.find(p=>p.name==='tailFur')
const links=mesh.skeleton.bones.filter(b=>b.name.startsWith('Tail '))
const q=(a,t)=>a.sort((a,b)=>a-b)[Math.floor(t*a.length)]
const cheek=[]
for(let i=0;i<body.geometry.attributes.position.count;i++){
  body.getVertexPosition(i,v)
  if(v.y>1.09&&v.y<1.29&&v.z>.48)cheek.push(Math.abs(v.x))
}
const width=2*q(cheek,.98)
assert(width>.37&&width<.47)
const stations=[.102,.25,.5,.75,.902]
function widths(amount=0){
  const section=stations.map(()=>[])
  for(let i=vertexStart;i<vertexStart+vertexCount;i++){
    const s=(skinIndex.getX(i)-links[0].index+skinWeight.getY(i))/28
    for(let j=0;j<stations.length;j++)if(Math.abs(s-stations[j])<.025){
      const x=position.getX(i)+(amount?pilo.getX(i)*amount/1024:0)
      const y=position.getY(i)+(amount?pilo.getY(i)*amount/1024:0)
      section[j].push(2*Math.hypot(x,y))
    }
  }
  return section.map(values=>q(values,.97)/width)
}
const relaxed=widths()
console.log('Tail in cheek widths, exit to cap',relaxed.map(x=>+x.toFixed(3)))
assert(relaxed.every(x=>x<.555),'Resting tail fills the rear view')
assert(relaxed.slice(0,3).every(x=>x>.35&&x<.53),'Lost Hummer’s soft half-Persian outline')
assert(relaxed[0]>.85*relaxed[1]&&relaxed[1]>.89*relaxed[2],'Pinch below pelvis')
assert(relaxed[4]>.27&&relaxed[4]<.42&&relaxed[4]<relaxed[3]&&relaxed[3]<relaxed[2],'Dark tip should taper')
const compile=(mat,source)=>{
  const shader={...source,uniforms:{}}
  mat.onBeforeCompile(shader)
  assert.match(shader.vertexShader,/pilo\.xyz/)
  return shader.uniforms.alertCoat
}
const raised=compile(mesh.material,ShaderLib.lambert)
assert.equal(compile(mesh.customDepthMaterial,ShaderLib.depth),raised)
const full=widths(1)
console.log('Raised',full.map(x=>+x.toFixed(3)))
assert(full[2]>.735&&full[2]<1.04&&full[2]>1.57*relaxed[2]&&full[4]<full[2])
for(const hz of [30,60,120]){
  let t=0
  const run=(n,speed=0,action='',jump=null)=>{
    for(let i=0;i<n*hz;i++)cat.update(t+=1/hz,1/hz,speed,!!jump,action,i/hz,0,{jump})
  }
  run(2,1)
  assert(raised.value<.01,'Running alone is not distress')
  cat.react(2)
  run(1,0,'meow')
  run(.4,0,'',{phase:'rise',u:.3,vy:1.1})
  run(.4,0,'',{phase:'land',u:.6,vy:0})
  assert(raised.value<.01,'Friendly meow or ordinary jump fluffed the coat')
  cat.react(callReply.protest)
  run(.1)
  const onset=raised.value
  assert(onset>.005&&onset<.8)
  run(.6)
  assert(raised.value>.87,'A hiss should lift the hairs')
  const high=raised.value
  cat.update(t,0)
  assert.equal(raised.value,high,'Frozen shot advanced the coat')
  cat.setFur(0)
  assert.equal(raised.value,0)
  cat.setFur(1)
  assert.equal(raised.value,high)
  run(1)
  assert(raised.value>.19&&raised.value<high,'Coat dropped or stuck')
  run(6)
  assert(raised.value<.01)
  run(.23,0,'',{phase:'slip',u:.5,vy:-1})
  assert(raised.value>.35)
  run(8)
}
assert.deepEqual(widths(),relaxed)
console.log('Opening, recovery, wet and moving tail passed at 30, 60 and 120 Hz.')
