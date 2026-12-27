// Ground contact belongs to the body, paws and loose coat independently.
// Run with node tests/resting-contact.mjs or pass --staged after a bake.
import assert from 'node:assert/strict'
import {Matrix4,Raycaster,Vector3,ShaderLib} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {CAT_SCALE,METRES} from '../src/scale.js'
import {createGround,motor} from '../src/physics.js'
import {callReply} from '../src/temperament.js'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {root,body}=cat,mesh=body.parent,bones=mesh.skeleton.bones
const ground=createGround(true),walk=motor(root,ground),unit=CAT_SCALE*METRES*1000
root.scale.setScalar(CAT_SCALE)
const dt=1/60,pose={terrain:ground,feet:[0,0,0,0]}
const v=new Vector3(),local=new Matrix4()
const a=body.geometry.attributes, skin=[],areas={Spine:[],Ribcage:[],Lumbar:[]}
for(let i=0;i<a.position.count;i++){
  if(a._surface.getX(i)>.95)continue
  skin.push(i)
  areas[bones[a.skinIndex.getX(i)].name]?.push(i)
}
const tail=bones.filter(b=>b.name.startsWith('Tail '))
function tick(t,action){
  const s=walk.frame(dt,0,0)
  cat.update(t,dt,s.speed,s.jumping,action,Math.max(0,t),s.turn,pose)
  root.updateMatrixWorld(true)
  local.copy(root.matrixWorld).invert().multiply(body.matrixWorld)
}
function low(points){
  let y=Infinity
  for(const i of points)y=Math.min(y,body.getVertexPosition(i,v).applyMatrix4(local).y)
  return y*unit
}
// In profile the thigh should fill the space above the rear pad, even
// with the coat pressed. Sample the skin from the hip down to the hock.
const thighs=bones.filter(b=>b.name==='Thigh').map(b=>({
  hip:b,
  skin:skin.filter(i=>a.skinIndex.getX(i)>=b.index&&a.skinIndex.getX(i)<b.index+8),
  hock:skin.filter(i=>a.skinIndex.getX(i)===b.index+8)
}))
assert.equal(thighs.length,2)
function assertThigh(id){
  for(const leg of thighs){
    const pad=cat.feet[leg.hip.position.x>0?2:3]
    let bottom=Infinity,top=-Infinity
    for(const i of leg.skin){
      body.getVertexPosition(i,v)
      if(v.z<pad.z||v.y<.24)continue
      bottom=Math.min(bottom,v.y)
      top=Math.max(top,v.y)
    }
    assert((top-bottom)*unit>18,id+' missing fold above the hind pad')
    assert(low(leg.hock)<11,id+' raised hock')
  }
}
function assertSeat(){
  for(const depth of [1,.5,0]){
    cat.setFur(depth)
    for(const action of ['sit','groom','loaf','nap']){
      walk.reset(16,-35,0)
      const flick=[]
      for(let n=-90;n<=234;n++){
        tick(n*dt,n>0?action:'')
        if(n<1||n%6)continue
        const id=action+' with coat '+depth+' at frame '+n
        const min=low(skin)
        assert(min>=-1.15&&min<2.2,id+' ground contact '+min+' mm')
        if(n<150)continue
        const seat=low(areas.Spine)
        assert(seat<17,id+' rump floating '+seat+' mm')
        if(action==='sit'||action==='groom')assertThigh(id)
        // The base can touch while the tapered end hangs above the floor.
        // Let the seated sweep finish, then sample the moving black hairs.
        if(n>=180&&action!=='groom'){
          let gap=Infinity,lowest=Infinity
          for(const i of tips){
            const height=tipHeight(i)
            lowest=Math.min(lowest,height)
            if(skinIndex.getX(i)-start>=25)gap=Math.min(gap,height)
          }
          assert(lowest>=0,id+' tail through the floor '+lowest+' mm')
          assert(gap<6,id+' tail tip clearance '+gap+' mm')
          flick.push(v.setFromMatrixPosition(tail.at(-1).matrixWorld).x)
        }
        if(action==='loaf'||action==='nap'){
          const chest=low(areas.Ribcage),waist=low(areas.Lumbar)
          assert(chest<9&&waist<13,id+' ribs and belly floating '+chest+' / '+waist+' mm')
          const mid=v.setFromMatrixPosition(tail[18].matrixWorld).applyMatrix4(local).y*unit
          assert(mid<15+22*depth,id+' middle of tail suspended '+mid+' mm')
        }
      }
      if(action!=='groom')assert((Math.max(...flick)-Math.min(...flick))*METRES>.006,action+' pinned the tail')
    }
  }
  console.log('Skin, chest, hips, resting tail and tip flick checked at three coat lengths')
}
const shader={...ShaderLib.lambert,uniforms:{}}
mesh.material.onBeforeCompile(shader)
const {plumeFlow,plumeLift,alertCoat}=shader.uniforms
const {normal,position,pilo,plumeHair,skinIndex}=mesh.geometry.attributes
const band=mesh.userData.parts.find(p=>p.name==='tailFur')
const tips=[],start=bones.indexOf(tail[0])
for(let i=band.vertexStart;i<band.vertexStart+band.vertexCount;i++){
  if(plumeHair.getX(i)>0)tips.push(i)
}
assert(tips.length>200)
const offset=new Vector3(),N=new Vector3(),g=new Vector3(),d=new Vector3(),wind=new Vector3(),swing=new Vector3()
// Mirror the vertex path in the coat shader. The undeformed bones clear the
// floor, but raised hair can sweep past the next joint at the first bend.
function tipHeight(i){
  v.fromBufferAttribute(position,i).addScaledVector(offset.fromBufferAttribute(pilo,i),alertCoat.value/1024)
  N.fromBufferAttribute(normal,i)
  g.set(plumeHair.getY(i),plumeHair.getZ(i),plumeHair.getW(i)).multiplyScalar(1/512)
  const span=Math.max(.001,g.length()),id=plumeHair.getX(i)-1
  d.copy(g).multiplyScalar(1/span)
  wind.fromArray(plumeFlow.value,3*id).multiplyScalar(Math.min(1.18,Math.max(.43,9.6*span)))
  const k=Math.min(1,Math.max(0,(N.z-.25)/.52)),tip=k*k*(3-2*k)
  wind.x*=1+.5*tip
  wind.y*=1+.5*tip
  swing.copy(wind).addScaledVector(d,-d.dot(wind))
  offset.copy(g).addScaledVector(swing,span).multiplyScalar(1/Math.sqrt(1+swing.lengthSq())).sub(g)
  offset.addScaledVector(N,-.97*Math.min(0,offset.dot(N)))
  v.addScaledVector(offset,plumeLift.value/Math.sqrt(1+(470-206*tip)*offset.lengthSq()))
  return mesh.applyBoneTransform(i,v).applyMatrix4(mesh.matrixWorld).y*METRES*1000
}
assertSeat()
cat.setFur(1)
let clearance=Infinity
for(const phase of [0,1.5,3.7]){
  walk.reset(-11,47,0)
  for(let i=-240;i<0;i++)tick(i*dt,'')
  for(const act of ['sit','groom']){
    cat.react(callReply.protest)
    for(let i=0;i<104;i++){
      const s=walk.frame(dt,0,0)
      cat.update(phase+(act==='groom'?104*dt:0)+i*dt,dt,s.speed,s.jumping,act,i*dt,s.turn,pose)
      root.updateMatrixWorld(true)
      if(i%2)continue
      for(const j of tips)clearance=Math.min(clearance,tipHeight(j))
    }
  }
}
assert(clearance>=0&&clearance<6,'Raised plume, minimum clearance '+clearance+' mm')
console.log(tips.length+' mobile tips, closest '+clearance.toFixed(3)+' mm')

// At the inward peak of each swat, cast from the curled end towards
// the open side. Skin in the way means the tip passed into his flank.
const side=new Raycaster(new Vector3(),new Vector3(1,0,0)),crossings=[]
for(const action of ['sit','loaf','nap']){
  walk.reset(16,-35,0)
  for(let i=-90;i*dt<5.5;i++)tick(i*dt,i<0?'':action)
  const hiss=action==='sit'
  cat.react(hiss?callReply.protest:callReply.ignored)
  for(let i=0;i*dt<=(hiss?.15:.65);i++)tick(5.5+i*dt,action)
  for(const link of tail.slice(-4)){
    side.ray.origin.setFromMatrixPosition(link.matrixWorld)
    if(side.intersectObject(body,false).some(hit=>a._surface.getX(hit.face.a)<.95))
      crossings.push(action+' '+link.name)
  }
}
assert.deepEqual(crossings,[],'Curled tail crossed the body during a hiss or refusal')
console.log('Curled tip cleared his flank during the seated hiss and two refusals')

// The profile starts low. As the haunches descend, a single joint used
// to take a 43 degree turn where the tail met the floor. Measure the
// centreline itself because each skin frame averages two neighbours.
for(const hz of [24,30,60,120]){
  walk.reset(16,-35,0)
  const profile={profileTail:1,feet:[0,0,0,0]},link=new Vector3(),last=new Vector3()
  let peak=0,turn=0,gap=Infinity
  for(let i=-2*hz;i<1.7*hz;i++){
    const age=i/hz
    cat.update(4.1+age,1/hz,0,false,i<0?'':'sit',Math.max(0,age),0,profile)
    if(age<.75)continue
    root.updateMatrixWorld(true)
    for(let j=1;j<tail.length;j++){
      link.subVectors(tail[j].position,tail[j-1].position)
      assert(Math.abs(link.length()-1.495/28)<1e-6,'Profile stretched the tail')
      if(j>1){
        const bend=link.angleTo(last)*180/Math.PI
        peak=Math.max(peak,bend)
        if(age<1.14)turn=Math.max(turn,bend)
      }
      last.copy(link)
    }
    for(const k of tips)gap=Math.min(gap,tipHeight(k))
  }
  console.log(hz+' Hz profile, first contact '+turn.toFixed(2)+'°, peak '+peak.toFixed(2)+'°, clearance '+gap.toFixed(3)+' mm')
  assert(turn<20&&peak<33,'Profile tail kink at '+hz+' Hz')
  assert(gap>=0&&gap<3,'Profile tail lost floor contact at '+hz+' Hz')
}

// The marked shoulder and the black tip carry different amounts of fur.
// Measure the pressed shape and the loose ends during the same transfer.
for(const depth of [1,.5,0]){
  cat.setFur(depth)
  walk.reset(16,-35,0)
  for(let n=-90;n<=324;n++){
    const t=n*dt
    tick(t,n<=0?'':'roll')
    if(n<1||n%6)continue
    const ground=low(skin)
    assert(ground>=0&&ground<1,'Side rest skin at '+depth+' and '+t+'s, '+ground+' mm')
    let gap=Infinity
    for(const i of tips){
      const height=tipHeight(i)
      assert(height>=0,'Tail through the floor at '+depth+' and '+t+'s')
      if(skinIndex.getX(i)-start>=25)gap=Math.min(gap,height)
    }
    if(t>2.2&&t<3.5)assert(gap<3,'Resting tail tip suspended '+gap+' mm')
  }
}
console.log('Side rest and taper checked at three coat lengths')
