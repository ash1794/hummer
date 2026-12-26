// node tests/perch-rest.mjs
// Load the same skinned player as the browser. Only replace transport
// and image decoding, which need a document in Three's default loader.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Texture,TextureLoader,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {makeHummer} from '../src/hummer.js'
import {createGround,motor} from '../src/physics.js'
import {CAT_SCALE} from '../src/scale.js'
import {perchAt,perchDuration,perchSite} from '../src/perch-rest.js'

const glb=GLTFLoader.prototype.loadAsync,texture=TextureLoader.prototype.loadAsync
let cat
try{
  GLTFLoader.prototype.loadAsync=function(url){
    return this.parseAsync(new Uint8Array(readFileSync(new URL(url))).buffer,'')
  }
  TextureLoader.prototype.loadAsync=async()=>new Texture()
  cat=await makeHummer()
}finally{
  GLTFLoader.prototype.loadAsync=glb
  TextureLoader.prototype.loadAsync=texture
}
const {body,root,feet}=cat,mesh=root.children[0],{bones}=body.skeleton
const {abs,PI,max,min}=Math,scale=CAT_SCALE,lead=perchDuration-12.87
root.scale.setScalar(scale)
const ground=createGround(true),sim=motor(root,ground),bench=ground.bench(0,0,PI/2)
const joints=bones.flatMap((b,i)=>['Elbow','Wrist','Stifle','Hock'].includes(b.name)?[i-2,i-1,i,i+1]:[])
const angles=joints.map(i=>bones[i].quaternion.clone()),point=new Vector3(),tail=body.skeleton.getBoneByName('Tail 28')
const surface=body.geometry.attributes._surface,skin=[]
for(let i=0;i<surface.count;i++)if(surface.getX(i)<.95)skin.push(i)
assert.ok(skin.length)
function setup(side,depth=.061,angle=0){
  sim.reset(depth,0,(side<0?PI:0)+angle)
  const perch=perchSite(root,ground)
  assert.equal(perch?.side,side)
  for(let i=0;i<51;i++)cat.update(i/60,1/60,0,false,'',0,0,{terrain:ground})
  return {perch,terrain:ground}
}

for(const [x,z,a] of [[.26,0,0],[.061,1,0],[.061,0,PI/2],[.061,0,.36],[1,0,0]]){
  root.position.set(x,bench.h,z)
  root.rotation.y=a
  assert.equal(perchSite(root,ground),null)
}
assert.ok(perchAt(.6).drape>.98&&perchAt(3.1).drape===0)
assert.ok(perchAt(4.36).bow>.97&&perchAt(6).look>.95&&perchAt(8.52).look<-.9)
assert.ok(perchAt(8.25).chest>.99&&perchAt(10.44).hip>.38&&perchAt(11.55).hip<.02)

let drift=0,turn=0,bend=0,low=1,high=-1
for(const side of [-1,1])for(const [hz,depth,angle] of [[30,.028,.17],[60,.142,-.17],[120,.061,0]]){
  const pose=setup(side,depth,angle),where=root.position.clone(),yaw=root.rotation.y
  const near=side===1?0:1,other=1-near
  const marks=feet.map(()=>new Vector3()),steps=[0,0,0,0]
  let airborne=0
  for(let i=0;i<=(perchDuration+.19)*hz;i++){
    const age=i/hz,t=age-lead
    cat.update(age,1/hz,0,false,'loaf',age,0,pose)
    root.updateMatrixWorld(true)
    assert.equal(root.rotation.y,yaw)
    assert.ok(root.position.equals(where))
    assert.equal(cat.steps.length,0)
    if(t>.12&&t<1.8){
      point.copy(feet[near]).applyMatrix4(mesh.matrixWorld)
      assert.ok(point.x>.491&&point.y<bench.h-.125,'foreleg did not hang clear of lip')
      assert.ok(abs(feet[other].y)<.001)
      assert.ok(tail.getWorldPosition(point).x>.491,'tail did not reach lip')
    }
    if(t>2.02&&t<2.09)assert.ok(feet[other].y>.079&&feet[near].y<-.32)
    if(t>3.2&&t<7.2)assert.ok(feet[near].y>-.08&&feet[near].y<-.019)
    for(let k=0;k<4;k++){
      const p=point.copy(feet[k]).applyMatrix4(mesh.matrixWorld)
      if(t>7.2&&t<11.1){
        const raised=p.y>bench.h+.005
        if(raised&&!(airborne&(1<<k)))steps[k]++
        if(raised)airborne|=1<<k
        else airborne&=~(1<<k)
      }
      if(t>-.1&&t<11.75&&abs(p.y-bench.h)<1e-6&&abs(marks[k].y-bench.h)<1e-6)
        drift=max(drift,p.distanceTo(marks[k]))
      marks[k].copy(p)
    }
    if(hz===120){
      joints.forEach((j,k)=>{
        if(i)turn=max(turn,angles[k].angleTo(bones[j].quaternion))
        bend=max(bend,bones[j].quaternion.angleTo(bones[j+1].quaternion))
        angles[k].copy(bones[j].quaternion)
      })
      if(i%5===0){
        let floor=Infinity
        for(const j of skin){
          body.getVertexPosition(j,point).applyMatrix4(body.matrixWorld)
          if(point.x<.491)floor=min(floor,(point.y-bench.h)/scale)
        }
        low=min(low,floor)
        high=max(high,floor)
      }
    }
  }
  assert.ok(steps.every(n=>n>=2),'not enough separate steps '+steps)
  assert.ok(mesh.position.length()<.001&&abs(mesh.rotation.y)<.001)
}
assert.ok(drift<.001,'planted pad slipped '+drift)
assert.ok(turn<.29&&bend<2.14,'joint snap or inversion '+[turn,bend])
assert.ok(low>-.005&&high<.01,'lost contact or sank through board '+[low,high])
console.log('Rest on both sides at 30, 60 and 120 Hz',{drift,turn,bend,low,high})

// Interrupt at the lip, during the shoulder transfer and on the way down.
// The motor must respond on the first input, even while the rig unwinds.
const wrist=skin.filter(j=>bones[body.geometry.attributes.skinIndex.getX(j)].name==='Paw')
let cancellations=0
for(const mode of ['walk','turn','jump','pounce','toggle'])for(const t of [-.24,.74,2.11,2.44,2.62,5,7.87,8.3,10.45]){
  cancellations++
  const pose=setup(-1)
  for(let i=-72;i<=0;i++)cat.update(lead+t+i/120,1/120,0,false,'loaf',lead+t+i/120,0,pose)
  root.updateMatrixWorld(true)
  const start=root.position.clone()
  if(mode==='jump')sim.jump()
  if(mode==='pounce')assert.ok(sim.pounce())
  for(let i=1;i<=42;i++){
    const m=sim.frame(1/120,mode==='turn'?1:0,mode==='walk'?-1:0)
    // The previous pad may be over open air as it starts coming back.
    root.updateMatrix()
    const contact=feet.map(f=>{
      point.copy(f).applyMatrix4(mesh.matrix).applyMatrix4(root.matrix)
      const h=ground.floor(point.x,point.z,root.position.y+.166,.014)
      return m.jumping?0:max(-.258,min(.26,(h-root.position.y)/scale))
    })
    cat.update(lead+t+i/120,1/120,m.speed,m.jumping,mode==='pounce'?'pounce':'',i/120,m.turn,
      {terrain:ground,jump:m.jump,feet:contact})
    root.updateMatrixWorld(true)
    if(i<=26)for(const j of wrist){
      body.getVertexPosition(j,point).applyMatrix4(body.matrixWorld)
      if(point.x<.491)assert.ok(point.y>bench.h-.002,mode+' toe caught the bench at '+[t,i,point.y])
    }
    if(i===1){
      if(mode==='walk')assert.ok(root.position.z<start.z)
      if(mode==='jump')assert.equal(m.jump.phase,'gather')
      if(mode==='pounce')assert.ok(m.jumping)
    }
    for(const j of joints)assert.ok(bones[j].quaternion.angleTo(bones[j+1].quaternion)<2.48)
  }
  if(mode==='toggle')assert.ok(root.position.equals(start))
  assert.ok(abs(mesh.rotation.y)<.001&&abs(mesh.position.x)<.001)
}
console.log(cancellations,'interruptions passed')
