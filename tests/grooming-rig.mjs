// node tests/grooming-rig.mjs [--staged]
// The four seated passes. The reclining fifth pose has its own rig test.
import assert from 'node:assert/strict'
import {Matrix4,Triangle,Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {groomingAt,washDuration} from '../src/grooming.js'
import {washPasses} from '../src/actions.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE} from '../src/scale.js'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {body,head,root,feet}=cat,detail=body.parent
cat.scarf(true)
const {bones}=body.skeleton
const tongue=body.skeleton.getBoneByName('Tongue 3')
const wrists=bones.flatMap((b,i)=>b.name==='Wrist'?[i]:[])
assert.equal(wrists.length,2)
const p=new Vector3(),tip=new Vector3(),nose=new Vector3(),inv=new Matrix4()

// Skin the actual triangles. Keep the base surface, omitting guard hair
// ribbons. A convex core inside the skull catches deep penetrations even
// when two points on the outside happen to be close to one another.
function surface(mesh,belongs){
  const {index,attributes:{skinIndex,_surface}}=mesh.geometry
  const vertices=new Map(),faces=[]
  function vertex(i){
    if(!vertices.has(i))vertices.set(i,new Vector3())
    return vertices.get(i)
  }
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=skinIndex.getX(a)
    if(mesh===body&&_surface.getX(a)>.95||!belongs(bones[b].name,b,a))continue
    faces.push(new Triangle(vertex(a),vertex(index.getX(i+1)),vertex(index.getX(i+2))))
  }
  assert(faces.length>0)
  function sample(){
    let least=Infinity,closest
    for(const [i,v] of vertices){
      mesh.getVertexPosition(i,v)
      p.copy(v).applyMatrix4(inv)
      const ellipsoid=(p.x/.27)**2+((p.y-.02)/.247)**2+((p.z+.02)/.25)**2
      if(ellipsoid<least){least=ellipsoid;closest=v}
    }
    return {gap:(Math.sqrt(least)-1)*.19,closest}
  }
  function distance(v){
    let d=Infinity
    for(const face of faces)d=Math.min(d,face.closestPointToPoint(v,p).distanceToSquared(v))
    return Math.sqrt(d)
  }
  return {sample,distance}
}
const trunk=surface(body,name=>/^(Spine|Ribcage|Lumbar|Scapula [LR])$/.test(name))
const throat=surface(body,name=>name==='Lower neck'||name==='Ruff')
const skull=surface(body,name=>name==='Head')
const paws=wrists.map(start=>surface(body,(_,i)=>i>=start&&i<=start+5))
const scarf=surface(detail,name=>name==='Bandana'||name==='Ribbon')
const hz=120,dt=1/hz,fullWash={fullWash:true},pose={}
const stats={skull:1,neck:1,cloth:1,nose:1,tongue:1,lick:0,wipe:0,headStep:0,pawStep:0}
// Measure the skinned surface. A correctly placed end bone alone missed
// both the hinge in the middle and the direction of the stroke.
const {vertexStart,vertexCount}=detail.userData.parts.find(p=>p.name==='tongue')
const columns=24,rows=vertexCount/columns,section=new Vector3()
assert(Number.isInteger(rows)&&rows>=12,'Insufficient tongue sections')
const line=Array.from({length:rows},()=>new Vector3())
const tangent=new Vector3(),previous=new Vector3()
function contactCurve(){
  let peak=0
  for(let r=0;r<rows;r++){
    const center=line[r].set(0,0,0)
    for(let k=0;k<columns;k+=columns/4){
      detail.getVertexPosition(vertexStart+r*columns+k,section)
      center.add(section)
    }
    center.multiplyScalar(.25)
    if(r===0)continue
    tangent.subVectors(center,line[r-1])
    if(r>1)peak=Math.max(peak,tangent.angleTo(previous))
    previous.copy(tangent)
  }
  return peak*180/Math.PI
}
const offset=new Vector3()
let start,last,minDraw=Infinity,maxDraw=0,maxBend=0
const prior=[head.position,...feet].map(v=>v.clone())
function track(t){
  ;[head.position,...feet].forEach((v,i)=>{
    const name=i?'pawStep':'headStep'
    stats[name]=Math.max(stats[name],prior[i].distanceTo(v))
    assert(prior[i].distanceTo(v)<(i?.06:.027),'pose discontinuity at '+t)
    prior[i].copy(v)
  })
}
for(const sign of [1,-1]){
  cat.washSide(sign,0)
  const licks=[0,0,0,0],wipes=[0,0]
  let wet=false,brush=false
  for(let i=-hz;i<washPasses*washDuration*hz;i++){
    const t=i*dt
    cat.update(t,dt,0,false,t<0?'sit':'groom',t<0?4:t,0,fullWash)
    if(i<0)continue
    if(i===0)prior.forEach((v,j)=>v.copy(j?feet[j-1]:head.position))
    track(t)
    if(i%4)continue
    root.updateMatrixWorld(true)
    inv.copy(head.matrixWorld).invert()
    groomingAt(t,1,pose,sign)
    const phase=Math.floor(t/washDuration),paw=paws[Number(pose.side>0)]
    nose.set(0,-.121,.366).applyMatrix4(head.matrixWorld)
    tongue.getWorldPosition(tip)
    stats.skull=Math.min(stats.skull,trunk.sample().gap)
    stats.neck=Math.min(stats.neck,throat.sample().gap)
    stats.cloth=Math.min(stats.cloth,scarf.sample().gap)
    stats.nose=Math.min(stats.nose,scarf.distance(nose))
    if(tongue.scale.x>.1)stats.tongue=Math.min(stats.tongue,scarf.distance(tip))
    assert(stats.skull>.021&&stats.neck>-.006&&stats.cloth>.012,'buried skull at '+t)
    assert(stats.nose>.047&&stats.tongue>.01,'bandana covered the muzzle at '+t)
    const pad=pose.hold?paw.sample():null
    if(pad)assert(pad.gap>-.012,'wrist crossed through the cheek at '+t)
    if(pose.tongue>.96){
      if(phase<2){
        maxBend=Math.max(maxBend,contactCurve())
        const wrist=bones[wrists[Number(pose.side>0)]]
        last=wrist.worldToLocal(offset.copy(line.at(-1)).applyMatrix4(detail.matrixWorld)).y
        if(!wet)start=last
      }
      if(!wet)licks[phase]++
      assert(tongue.scale.x>.9,'tongue missing at '+t)
      const gap=(phase<2?paw:trunk).distance(tip)
      stats.lick=Math.max(stats.lick,gap)
      assert(gap<.025,'missed lick at '+t+' by '+gap)
    }
    if(wet&&pose.tongue<=.96&&phase<2){
      minDraw=Math.min(minDraw,last-start)
      maxDraw=Math.max(maxDraw,last-start)
    }
    if(pose.wipe>.97){
      if(!brush)wipes[phase]++
      skull.sample()
      const gap=skull.distance(pad.closest)
      stats.wipe=Math.max(stats.wipe,gap)
      assert(gap<.027,'missed cheek at '+t+' by '+gap)
    }
    wet=pose.tongue>.96
    brush=pose.wipe>.97
  }
  assert.deepEqual(licks,[9,9,10,10])
  assert.deepEqual(wipes,[3,3])
}

// At a 30 Hz sampling interval every loaded pass must draw back across
// the paw, without spanning its entire length or developing a kink.
console.log('Paw draw in wrist space and largest angle between rings',{minDraw,maxDraw,maxBend})
assert(minDraw>.03&&maxDraw<.088,'Tongue slid forward or missed the paw')
assert(maxBend<12,'Tongue kinked across a joint')

// Cancel mid-lick, with either paw up, and on the two deep turns. The
// live movement solver starts immediately while the joints unwind.
root.scale.setScalar(CAT_SCALE)
const sim=motor(root,createGround(true))
const watch=bones.filter(b=>['Head','Paw','Wrist','Elbow','Bandana'].includes(b.name))
const before=watch.map(b=>b.position.clone()),angles=watch.map(b=>b.quaternion.clone())
for(const age of [.75,2.05,9.31,15.47,22.72,27.03])for(const mode of ['walk','jump','groom','stretch','loaf']){
  sim.reset(16,-35,0)
  cat.washSide(1,0)
  for(let i=-hz;i<=0;i++)cat.update(age+i*dt,dt,0,false,'groom',age+i*dt,0,fullWash)
  if(mode==='jump')sim.jump()
  if(mode==='groom')cat.washSide(1,(1+Math.floor(age/washDuration))%washPasses)
  for(let i=0;i<hz*.45;i++){
    if(i){
      const state=sim.frame(dt,0,mode==='walk'?1:0,false)
      const action=mode==='walk'||mode==='jump'?'':mode
      cat.update(age+i*dt,dt,state.speed,state.jumping,action,i*dt,state.turn,{jump:state.jump})
    }
    watch.forEach((b,j)=>{
      if(i){
        assert(before[j].distanceTo(b.position)<(i===1?.045:.17),mode+' snapped '+b.name+' at '+age)
        assert(angles[j].angleTo(b.quaternion)<.49,mode+' twisted '+b.name+' at '+age)
      }
      before[j].copy(b.position)
      angles[j].copy(b.quaternion)
    })
  }
}
console.log('76 licks, 12 wipes and 30 interrupted washes in cat units at 120 Hz',
  Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,+v.toFixed(5)])))
