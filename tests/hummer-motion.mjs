// node tests/hummer-motion.mjs
// Motion regression on a flat floor, with the same scale and motor as play.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Matrix4,Texture,TextureLoader,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createCat} from '../src/cat.js'
import {makeHummer} from '../src/hummer.js'
import {actions} from '../src/layout.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE} from '../src/scale.js'

const ground=createGround(true),pose={feet:[0,0,0,0]}
const {abs,max,min,sin,cos,PI}=Math
const p95=values=>values.sort((a,b)=>a-b)[Math.ceil(.95*values.length)-1]
const fixed=n=>Number(n.toFixed(5))

// Follow each toe from contact to toe-off, including the root's changing
// translation and yaw. The motor uses world units. The rig uses cat units.
function gait(name,hz) {
  const cat=createCat(),{root}=cat,dt=1/hz
  root.scale.setScalar(CAT_SCALE)
  const sim=motor(root,ground)
  sim.reset(16,-35,0)
  const stable=['walk','trot','gallop'].includes(name)
  const braking=name.startsWith('brake')
  const plants=[null,null,null,null],slips=[],contacts=[0,0,0,0]
  const paws=root.children[0].skeleton.bones.filter(b=>b.name==='Paw').reverse()
  const previous=paws.map(b=>b.position.clone()),point=new Vector3()
  const events=[]
  // At 30 Hz a galloping paw travels .83 cat units between samples.
  // Only two samples fit the stance. Require three at the higher rates.
  const samples=hz===30?2:3
  for(let i=0;i<(stable?8:4)*hz;i++){
    const t=i*dt
    const yaw=name==='curve'?max(0,t-1.5)*1.4:
      t<2?0:name==='corner'?PI/2:name==='reverse'?PI:0
    const amount=braking&&t>=2?0:name==='walk'||name==='brakeWalk'?.5:1
    const sprint=name==='gallop'||name==='brakeRun'||name==='change'&&t>=1.6&&t<2.6
    const state=sim.frame(dt,amount*sin(yaw),amount*cos(yaw),sprint)
    cat.update(t,dt,state.speed,state.jumping,'',0,state.turn,pose)
    root.updateMatrix()
    const landed=[]
    for(let k=0;k<4;k++){
      const paw=paws[k].position
      if(paw.y===0&&previous[k].y>0)landed.push(k%2?-1:1)
      if(i>0&&hz===120)assert(paw.distanceTo(previous[k])<.32,name+' paw jump at '+t)
      previous[k].copy(paw)
      if(t<1)continue
      point.copy(cat.feet[k]).applyMatrix4(root.matrix)
      assert(Number.isFinite(point.lengthSq()))
      if(abs(point.y)<1e-6){
        const plant=plants[k]??={start:point.clone(),frames:0,drift:0}
        plant.frames++
        plant.drift=max(plant.drift,point.distanceTo(plant.start))
      }else if(plants[k]){
        const plant=plants[k]
        if(plant.frames>=samples){slips.push(plant.drift);contacts[k]++}
        plants[k]=null
      }
    }
    if(t<1)continue
    for(const side of cat.steps){
      assert(side===-1||side===1)
      if(stable){
        const k=landed.indexOf(side)
        assert(k>=0,name+' sound without a landing at '+t)
        landed.splice(k,1)
      }
      events.push(side)
    }
    if(stable)assert.equal(landed.length,0,name+' missed footfall at '+t)
  }
  const label=name+' '+hz+' Hz'
  // The last footfalls never lift again. Keep tracking all four planted
  // paws through the transition to the resting pose.
  if(braking)for(const plant of plants){
    assert(plant?.frames>=hz/2,label+' did not settle on all four feet')
    assert(plant.drift<.012,label+' final planted foot slid '+plant.drift)
    slips.push(plant.drift)
  }
  assert(slips.length>=4,label+' too few measured contacts')
  const drift=p95(slips)
  assert(drift<.03,label+' 95th percentile toe drift '+drift)
  if(stable){
    assert(contacts.every(n=>n>0),label+' foot never plants')
    assert(abs(events.reduce((total,x)=>total+x,0))<=3,label+' unbalanced steps')
    const cycles=events.length/(7*4)
    assert(cycles>1.6&&cycles<4.65,label+' implausible cadence '+cycles)
  }
  return {name,hz,plants:slips.length,steps:events.length,p95World:fixed(drift)}
}

// Replace only browser file loading and image decoding. The sculpt, weights,
// bind matrices and actual Three.js skin deformation all come from the game.
async function player(){
  const glb=GLTFLoader.prototype.loadAsync,texture=TextureLoader.prototype.loadAsync
  try{
    GLTFLoader.prototype.loadAsync=function(url){
      return this.parseAsync(new Uint8Array(readFileSync(new URL(url))).buffer,'')
    }
    TextureLoader.prototype.loadAsync=async()=>new Texture()
    return await makeHummer()
  }finally{
    GLTFLoader.prototype.loadAsync=glb
    TextureLoader.prototype.loadAsync=texture
  }
}

const cat=await player(),{root,body}=cat,detail=root.children[0],bones=body.skeleton.bones
assert.equal(bones.length,116)
assert.deepEqual(bones.slice(-6).map(b=>b.name),['Whiskers R 0','Whiskers R 1','Whiskers R 2','Whiskers L 0','Whiskers L 1','Whiskers L 2'])
assert(bones.slice(-6).every(b=>b.parent.name==='Head'))
root.scale.setScalar(CAT_SCALE)
const sim=motor(root,ground),dt=1/120,point=new Vector3()
const skin=[],extras=[]
const surface=body.geometry.attributes._surface
for(let i=0;i<surface.count;i++)if(surface.getX(i)<=.95)skin.push(i)
assert(skin.length>10000,'Expected the sculpted body')
for(const part of detail.userData.parts)if(['pads','ear','nose','tail'].includes(part.name))
  for(let k=part.vertexStart;k<part.vertexStart+part.vertexCount;k++)extras.push(k)

// Inspect every bare skin vertex, independently of the support landmarks.
// Remove the root transform so the measurements are in local cat units.
const inverse=new Matrix4(),toRoot=new Matrix4()
function minimum(mesh,vertices){
  toRoot.multiplyMatrices(inverse,mesh.matrixWorld)
  let low=Infinity
  for(const i of vertices)low=min(low,mesh.getVertexPosition(i,point).applyMatrix4(toRoot).y)
  return low
}
function frame(time,act,age,forward=0,elapsed=dt){
  const state=sim.frame(elapsed,0,forward)
  cat.update(time,elapsed,state.speed,state.jumping,act,age,state.turn,{...pose,jump:state.jump})
  root.updateMatrixWorld(true)
  inverse.copy(root.matrixWorld).invert()
  if(act||state.jumping||state.jump)assert.equal(cat.steps.length,0,'Unwanted step while rolling or airborne')
  return state
}
function rest(){
  sim.reset(16,-35,0)
  for(let i=-120;i<0;i++)frame(i*dt,'',0)
}
// The pads can be correctly planted while the forearm goes through
// the floor as the chest settles. Sample the entire descent and hold.
rest()
for(let i=1;i<=Math.round(3/dt);i++){
  const t=i*dt
  frame(t,'loaf',t)
  if(i%4===0){
    const contact=minimum(body,skin)
    assert(contact>-.005&&contact<.01,'Sphinx floor contact at '+t+' s was '+contact)
  }
}
rest()
let floor=Infinity,gap=-Infinity,lowestDetail=Infinity,angle=0,bend=0
const turns=bones.flatMap((b,i)=>['Elbow','Wrist','Stifle','Hock'].includes(b.name)?[i]:[])
assert.equal(turns.length,8)
for(let i=1;i<=Math.round(actions.roll.duration/dt);i++){
  const t=i*dt
  frame(t,'roll',t)
  const height=minimum(body,skin)
  floor=min(floor,height)
  gap=max(gap,height)
  lowestDetail=min(lowestDetail,minimum(detail,extras))
  angle=max(angle,detail.rotation.z)
  for(const k of turns)for(let j=k-2;j<=k+1;j++)
    bend=max(bend,bones[j].quaternion.angleTo(bones[j+1].quaternion))
}
assert(angle>PI*1.2&&abs(detail.rotation.z)<.001,'Incomplete roll')
assert(floor>-.012&&gap<.012,'Body contact ranges from '+floor+' to '+gap)
assert(lowestDetail>-.012,'Ear, nose, tail or pad through floor '+lowestDetail)
assert(bend<145*PI/180,'Reversed limb section '+bend*180/PI+' degrees')
console.log('Roll in cat units',{skinVertices:skin.length,floor:fixed(floor),gap:fixed(gap),
  lowestDetail:fixed(lowestDetail),peakDegrees:fixed(angle*180/PI),limbDegrees:fixed(bend*180/PI)})

// Start moving and jumping on each side and while inverted. Check the first
// pose and the entire recovery, so deferring a discontinuity cannot hide it.
const watched=bones.filter(b=>['Head','Spine','Paw'].includes(b.name))
const prior=watched.map(()=>new Vector3())
for(const cut of [.72,1.84,1.92,2.48,3.11,4.49])for(const jumping of [false,true]){
  rest()
  for(let i=1;i<=Math.round(cut/dt);i++)frame(i*dt,'roll',i*dt)
  if(jumping)sim.jump()
  for(let i=0;i<=66;i++){
    if(i){
      const state=frame(cut+i*dt,'',0,jumping?0:1)
      if(!state.jumping&&i<24&&i%4===0)assert(minimum(body,skin)>-.02,'Floor clip on release')
    }
    for(let k=0;k<watched.length;k++){
      point.setFromMatrixPosition(watched[k].matrixWorld).applyMatrix4(inverse)
      if(i)assert(point.distanceTo(prior[k])<(i===1?.04:.26),'Pose jump after '+cut+'s at frame '+i)
      prior[k].copy(point)
    }
  }
  assert(abs(detail.rotation.z)<.001&&abs(detail.position.x)<.001,'Recovery stalled')
}
console.log('Roll interruptions passed')
// Landing is signalled by the motor. Rendering can still leave the body
// hanging for a frame if the leg animation is late.
for(const hz of [30,60,120]){
  rest()
  assert(sim.pounce())
  let landed=false,clearance=0
  for(let i=1;i<=hz;i++){
    const t=i/hz
    const state=frame(t,t<=actions.pounce.duration?'pounce':'',t,0,1/hz)
    if(state.jumping)continue
    if(!landed)assert(t>.42&&t<.55,'Pounce has no normal flight phase')
    landed=true
    clearance=max(clearance,abs(minimum(body,skin)))
  }
  assert(landed&&clearance<.015,'Pounce at '+hz+' Hz ended with gap '+clearance)
}
console.log('Pounce contacts passed')

// A root yaw alone turns the camera correctly but leaves the cat rigid.
// Measure how far the head and ribs lead the pelvis on each side, and
// check that the front foot clears the hind foot as it leaves the ground.
const named=name=>bones.filter(b=>b.name===name).reverse()
const paws=named('Paw'),arms=named('Shoulder'),elbows=named('Elbow'),wrists=named('Wrist')
const [head]=named('Head'),[chest]=named('Ribcage'),[hips]=named('Spine')
const forearm=new Vector3()
function heading(bone){
  point.set(0,0,1).applyQuaternion(bone.quaternion)
  return Math.atan2(point.x,point.z)
}
const scenarios=[
  ['diagonal',0,.5,PI/4],['slow',.3,.3,PI/2],['corner',1,1,PI/2],
  ['reverse',1,1,PI-.016],['curve',1,1,0,5.36]
]
let turnsTested=0
for(const [name,from,to,angle,rate=0] of scenarios)for(const side of [-1,1])for(const hz of [30,60,120]){
  const label=name+' '+side+' at '+hz+' Hz',start=-Math.round(.55*hz)
  sim.reset(16,-35,0)
  let lead=0,twist=0,reach=0,clearance=Infinity,flex=Infinity,steps=0
  for(let i=-2*hz;i<=hz;i++){
    const t=i/hz,amount=i<start?0:t<0?from:to
    const yaw=t<0?0:side*(angle+t*rate)
    const state=sim.frame(1/hz,amount*sin(yaw),amount*cos(yaw),rate>0)
    cat.update(t,1/hz,state.speed,false,'',0,state.turn,{...pose,turnAim:amount?yaw-root.rotation.y:null})
    if(i<0)continue
    lead=max(lead,side*heading(head))
    twist=max(twist,side*(heading(chest)-heading(hips)))
    steps+=cat.steps.length
    for(let k=0;k<2;k++){
      const paw=paws[k].position,shoulder=arms[k].position,elbow=elbows[k].position
      reach=max(reach,paw.z-shoulder.z)
      clearance=min(clearance,paw.distanceTo(paws[k+2].position))
      flex=min(flex,point.subVectors(elbow,shoulder).angleTo(forearm.subVectors(wrists[k].position,elbow)))
    }
  }
  assert(steps>=4,label+' spun without stepping')
  assert(lead>.16&&twist>.19&&twist<.8,label+' missing or excessive body turn')
  if(!rate)assert(abs(heading(chest)-heading(hips))<.05,label+' still twisted after the turn')
  assert(reach<.45&&flex>.065,label+' overextended or locked a foreleg')
  assert(clearance>.13,label+' front and hind paws overlapped')
  turnsTested++
}
console.log(turnsTested+' mirrored turns passed')

const results=[]
for(const name of ['walk','trot','gallop','curve','corner','reverse','brakeWalk','brakeTrot','brakeRun','change'])
  for(const hz of [30,60,120])results.push(gait(name,hz))
console.table(results)
