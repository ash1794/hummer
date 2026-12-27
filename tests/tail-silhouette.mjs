import assert from 'node:assert/strict'
import {ShaderLib,Vector3} from 'three'
import {loadCharacter,sampleIdentity} from '../model/identity.mjs'
import {callReply} from '../src/temperament.js'
import {supportRadius} from '../src/tail-profile.js'

// Measure the coat, including the mobile vertex offsets, at five different
// stations. The distal patches are colour changes, never extra geometry.
const cat=await loadCharacter({staged:process.argv.includes('--staged')})
sampleIdentity(cat)
const {body}=cat,mesh=body.parent,v=new Vector3()
const {position,skinIndex,skinWeight,pilo,plumeHair}=mesh.geometry.attributes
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
assert(relaxed[0]>.94*relaxed[1]&&relaxed[1]>.97*relaxed[2],'Pinch below pelvis')
assert(relaxed[4]>.29&&relaxed[4]<.38&&relaxed[4]<relaxed[3]&&relaxed[3]<relaxed[2],'Dark tip should taper')
// The end used to flare where the black hairs converged. Check each
// ribbon in its own moving tail frame, including the packed GPU lift.
const radius=i=>Math.hypot(position.getX(i),position.getY(i))
// Keep the calm taper in the walking footage, with a rounded brush at
// the end. Look beyond the final joint, where the black fan closes.
const cap=[]
for(let i=vertexStart;i<vertexStart+vertexCount;i++){
  const reach=position.getZ(i)
  if(reach>.008&&reach<.022)cap.push(radius(i))
}
const closure=2*q(cap,.94)/width/relaxed.at(-1)
assert(closure>.66&&closure<.86,'Black tip became pointed or flared')
for(let i=vertexStart;i<vertexStart+vertexCount;i++){
  if(plumeHair.getX(i)<=0)continue
  const root=i-2,run=plumeHair.getW(i)/512
  const rise=radius(i)-radius(root)
  assert(Math.abs(rise)<1.1*run,'A resting guard hair spikes across the shaft')
  assert(run+(pilo.getZ(i)-pilo.getZ(root))/1024>.005,'An alerted hair folds back')
}
const compile=(mat,source)=>{
  const shader={...source,uniforms:{}}
  mat.onBeforeCompile(shader)
  assert.match(shader.vertexShader,/pilo\.xyz/)
  return shader.uniforms
}
const {alertCoat:raised,plumeFlow}=compile(mesh.material,ShaderLib.lambert)
assert.equal(compile(mesh.customDepthMaterial,ShaderLib.depth).alertCoat,raised)
const full=widths(1)
console.log('Raised',full.map(x=>+x.toFixed(3)))
assert(full[2]>.735&&full[2]<1.04&&full[2]>1.57*relaxed[2]&&full[4]<full[2])
for(const hz of [24,30,60,120]){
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

  // Stress a seated wash before the startled fur has settled. A static
  // envelope let the swinging tips reach through the floor at this turn.
  run(1.72,0,'sit')
  cat.react(callReply.protest)
  let close=0
  for(let i=0;i<2*hz;i++){
    cat.update(t+=1/hz,1/hz,0,false,'groom',i/hz)
    cat.root.updateMatrixWorld(true)
    for(let j=1;j<links.length;j++){
      if(v.fromArray(plumeFlow.value,9*(j-1)).length()<.25)continue
      const s=(j-.5)/(links.length-1)
      const gap=v.setFromMatrixPosition(links[j].matrixWorld).y-supportRadius(s,1,raised.value)
      assert(gap>.015,'No clearance for a moving guard hair')
      if(gap<.09)close++
    }
  }
  assert(close>0,'The wash never swept the loose coat near the floor')
  run(8)
}
assert.deepEqual(widths(),relaxed)
console.log('Opening, recovery, wet and moving tail passed at 24, 30, 60 and 120 Hz.')
