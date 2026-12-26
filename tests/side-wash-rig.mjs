// node tests/side-wash-rig.mjs
// Sample Hummer's actual skinned player, including the optional bandana.
// Substitute only the browser image decoder and filesystem transport.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Vector3,Texture,TextureLoader} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {makeHummer} from '../src/hummer.js'
import {washDuration} from '../src/articulation.js'
import {sideWashDuration} from '../src/side-wash.js'
import {actions} from '../src/layout.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE} from '../src/scale.js'

const glb=GLTFLoader.prototype.loadAsync,texture=TextureLoader.prototype.loadAsync
async function player(){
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

assert.equal(actions.groom.duration,washDuration)
const cat=await player(),{body,root,feet}=cat,detail=root.children[0]
cat.scarf(true)
const {bones}=body.skeleton,bone=name=>body.skeleton.getBoneByName(name)
const head=bone('Head'),jaw=bone('Jaw'),tongue=bone('Tongue 3')
const chain=bones.filter(b=>['Stifle','Hock','Leg','Wrist','Elbow','Paw'].includes(b.name))
const angles=chain.map(b=>b.quaternion.clone()),paw=feet.map(f=>f.clone())
const joints=bones.flatMap((b,i)=>['Elbow','Wrist','Stifle','Hock'].includes(b.name)?[i-2,i-1,i,i+1]:[])
const { _surface }=body.geometry.attributes,skin=[],scarf=[]
for(let i=0;i<_surface.count;i++)if(_surface.getX(i)<.95)skin.push(i)
for(const part of detail.userData.parts)if(part.name==='scarf'){
  for(let i=0;i<part.vertexCount;i++)scarf.push(part.vertexStart+i)
}
assert(skin.length&&scarf.length)
const pt=new Vector3(),tip=new Vector3(),nose=new Vector3()
const stats={floor:1,gap:-1,turn:0,bend:0,slip:0,noseToCloth:1,tipToCloth:1}
function sampleMesh(t){
  let low=1
  for(const i of skin)low=Math.min(low,body.getVertexPosition(i,pt).y)
  assert(low>-.005&&low<.011,'lost floor contact at '+t)
  stats.floor=Math.min(stats.floor,low)
  stats.gap=Math.max(stats.gap,low)
  nose.set(0,-.1,.365).applyMatrix4(head.matrixWorld)
  tongue.getWorldPosition(tip)
  for(const i of scarf){
    detail.getVertexPosition(i,pt)
    assert(pt.y>-.005,'cloth below floor at '+t)
    stats.noseToCloth=Math.min(stats.noseToCloth,nose.distanceTo(pt))
    if(tongue.scale.x>.1)stats.tipToCloth=Math.min(stats.tipToCloth,tip.distanceTo(pt))
  }
}

const hz=120,dt=1/hz,last=4*washDuration
function run(sign,fullWash,ground=[0,0,0,0],measure=false){
  const pose={fullWash,feet:ground},stripe=fullWash||sign===1?0:1
  const planted=feet.map(f=>f.clone()),prev=head.position.clone()
  cat.washSide(sign,fullWash?0:4)
  for(let i=-hz;i<=sideWashDuration*hz+12;i++){
    const t=i*dt,after=t>sideWashDuration
    pose.fullWash=fullWash&&!after
    const action=after?(fullWash?'loaf':''):t<0&&!fullWash?'sit':'groom'
    cat.update(last+t,dt,0,false,action,after?t-sideWashDuration:t+(fullWash?last:0),0,pose)
    root.updateMatrixWorld(true)
    if(i>=0){
      assert.equal(cat.steps.length,0)
      assert(head.position.distanceTo(prev)<.022,'head jump at '+t)
      for(let j=0;j<4;j++)assert(feet[j].distanceTo(paw[j])<.07,'paw jump at '+t)
      for(let j=0;j<chain.length;j++)stats.turn=Math.max(stats.turn,angles[j].angleTo(chain[j].quaternion))
      for(const j of joints)stats.bend=Math.max(stats.bend,bones[j].quaternion.angleTo(bones[j+1].quaternion))
      if(i===164){
        assert(feet[stripe].y-ground[stripe]>.10)
        assert(head.rotation.y*(stripe?-1:1)>1.8)
        assert(tongue.scale.x>.91)
      }
      if(i===300)planted.forEach((p,k)=>p.copy(feet[k]))
      if(i>=300&&i<=846)feet.forEach((p,k)=>{
        stats.slip=Math.max(stats.slip,p.distanceTo(planted[k]))
        assert(Math.abs(p.y-ground[k])<.001,'floating pad '+k+' at '+t)
      })
      if(i===436)assert(head.position.y<.5)
      if(i===540)assert(head.position.y>.54&&tongue.scale.x<.01)
      if(i===740)assert(tongue.scale.x>.88)
      // Tongue has withdrawn, while the jaw remains open. The former
      // scale threshold (.20) was .015 + .469 times the wash aperture.
      if(i===816)assert(tongue.scale.x<.01&&jaw.rotation.x>.128*(.20-.015)/.469)
      if(measure&&i%4===0)sampleMesh(t)
    }
    angles.forEach((q,k)=>q.copy(chain[k].quaternion))
    paw.forEach((p,k)=>p.copy(feet[k]))
    prev.copy(head.position)
  }
}
// The alternating first wash leaves the same marked paw free for the
// catch. Variant 4 is also available directly for mirrored previews.
run(-1,true,undefined,true)
run(1,true,[.015,-.012,.007,-.006])
run(1,false)
run(-1,false)

assert(stats.slip<.001,'a resting paw slipped')
assert(stats.turn<.29,'a leg snapped between frames')
assert(stats.bend<2.15,'a cross-section folded back on the adjacent ring')
assert(stats.noseToCloth>.068&&stats.tipToCloth>.012,'bandana covered the muzzle')
console.log('Side wash rig, cat units and radians at 120 Hz',
  Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,+v.toFixed(5)])))

// Cancel the roll onto the hip, first catch, deep bows and return to
// rest. Track the whole recovery through the normal movement solver.
root.scale.setScalar(CAT_SCALE)
const sim=motor(root,createGround(true)),grounded={feet:[0,0,0,0],fullWash:true}
const watched=bones.filter(b=>['Head','Spine','Paw'].includes(b.name))
const prior=watched.map(b=>b.position.clone())
let worst=0
for(const age of [.49,.62,1.37,2.36,3.63,6.17,7.55])for(const mode of ['walk','turn','jump','pounce']){
  sim.reset(16,-35,0)
  cat.washSide(1,0)
  for(let i=-hz;i<=Math.round(age*hz);i++){
    cat.update(last+i*dt,dt,0,false,'groom',last+i*dt,0,grounded)
  }
  if(mode==='jump')sim.jump()
  if(mode==='pounce')assert(sim.pounce())
  prior.forEach((p,i)=>p.copy(watched[i].position))
  for(let i=1;i<=54;i++){
    const m=sim.frame(dt,mode==='turn'?1:0,mode==='walk'?1:0,false)
    cat.update(last+age+i*dt,dt,m.speed,m.jumping,mode==='pounce'?mode:'',i*dt,m.turn,{jump:m.jump})
    prior.forEach((p,j)=>{
      const b=watched[j]
      assert(p.distanceTo(b.position)<(i===1?.105:.24),mode+' '+b.name+' jumped at '+age)
      p.copy(b.position)
    })
    for(const j of joints)worst=Math.max(worst,bones[j].quaternion.angleTo(bones[j+1].quaternion))
  }
}
assert(worst<145*Math.PI/180,'joint inversion during a wash interruption')
console.log('28 interruptions passed, largest bend in degrees',+(worst*180/Math.PI).toFixed(2))
