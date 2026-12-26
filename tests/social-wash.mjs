// node tests/social-wash.mjs
// Measure in the rigs, including the loaded coat and Chai's moving ear.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Box3,Matrix4,Scene,Texture,TextureLoader,Triangle,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {makeHummer} from '../src/hummer.js'
import {createFriends} from '../src/friends.js'
import {createGround} from '../src/physics.js'
import {centre} from '../src/layout.js'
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
const cat=await player(),{body,root,head,feet}=cat
const tongue=body.skeleton.getBoneByName('Tongue 3')
const scene=new Scene(),terrain=createGround()
const friends=createFriends({terrain,scene},{effect(){}})
const chai=scene.getObjectByName('Chai'),mate=chai.children[0]
const forehead=mate.skeleton.getBoneByName('Head')
const face=mate.userData.parts.find(p=>p.name==='head')
const ear=mate.userData.parts.filter(p=>p.name==='ear')[1]
const skin=[],triangles=[]
const {_surface}=body.geometry.attributes
for(let i=0;i<_surface.count;i++)if(_surface.getX(i)<.95)skin.push(i)
// Chai's facial vertices are rigid in skull space. Move the tip into
// that space so the check measures the drawn forehead between the ears.
const vertex=i=>new Vector3().fromBufferAttribute(mate.geometry.attributes.position,
  mate.geometry.index.getX(face.start+i))
for(let i=0;i<face.count;i+=3)triangles.push(new Triangle(vertex(i),vertex(i+1),vertex(i+2)))
const p=new Vector3(),q=new Vector3(),map=new Matrix4()
const points=Array.from({length:ear.vertexCount},()=>new Vector3()),bounds=new Box3()
let clearance=Infinity
function earGap(){
  map.copy(root.matrixWorld).invert().multiply(mate.matrixWorld)
  bounds.makeEmpty()
  points.forEach((v,i)=>{
    mate.getVertexPosition(ear.vertexStart+i,v).applyMatrix4(map)
    bounds.expandByPoint(v)
  })
  bounds.expandByScalar(.09)
  for(const k of skin){
    body.getVertexPosition(k,p)
    if(bounds.containsPoint(p))for(const v of points)clearance=Math.min(clearance,p.distanceTo(v))
  }
}
function tongueGap(){
  forehead.worldToLocal(tongue.getWorldPosition(p))
  let gap=Infinity
  for(const tri of triangles)gap=Math.min(gap,tri.closestPointToPoint(p,q).distanceTo(p))
  return gap
}
root.scale.setScalar(CAT_SCALE)
root.position.set(centre.x,terrain.floor(centre.x,centre.z),centre.z)
root.rotation.y=2.274
scene.add(root)
cat.scarf(true)
const spot=root.position.clone()
function run(hz,phase,stop=Infinity,scale){
  clearance=Infinity
  const dt=1/hz
  friends.reset({friends:[0,1,2,3,4]})
  const prior=new Vector3(),contacts=[]
  let active=false,planted,largest=0
  for(let i=-hz;i<=6*hz;i++){
    const t=i/hz,time=phase+t,action=t<0?'':'nap'
    if(!i)friends.gather()
    friends.update(time,dt,spot,action,t,t)
    // Midway through a bow, turn reduced motion on and back off.
    const pose=friends.wash(t,root,t<stop||t>stop+.25)
    // Apply the candidate size after the rig has set its resting scale,
    // before the wash places the tongue against the moving forehead.
    const socialWash=scale&&pose?{...pose,face(h,nap,care){
      h.scale.set(...scale)
      pose.face(h,nap,care)
    }}:pose
    cat.update(time,dt,0,false,action,Math.max(t,0),0,{socialWash})
    if(scale&&!pose)head.scale.set(...scale)
    if(t<0)continue
    scene.updateMatrixWorld(true)
    assert(root.position.equals(spot)&&root.rotation.y===2.274)
    assert.equal(cat.steps.length,0)
    if(i===2*hz)planted=feet.map(f=>f.clone())
    if(planted)feet.forEach((v,k)=>assert(v.distanceTo(planted[k])<.001,'pad slipped '+t))
    if(t>.45)largest=Math.max(largest,prior.distanceTo(head.position)/dt)
    prior.copy(head.position)
    if(t>=5.65||stop===0||t>=stop+.35){
      assert.equal(pose,null)
      assert((t<1||head.position.y<.39)&&tongue.scale.x<.01,'wake-up after settling '+t)
    }
    if(t>1.8&&t<5&&i%Math.max(1,Math.floor(hz/24))===0)earGap()
    const touch=tongue.scale.x>.9&&tongueGap()<.006
    if(touch&&!active)contacts.push(t)
    active=touch
  }
  assert(largest<(stop===Infinity?1.6:4.5),'sudden head movement '+largest)
  if(stop>0)assert(clearance>.025&&clearance<.09,'ear clearance '+clearance)
  if(stop===Infinity){
    assert.equal(contacts.length,3)
    contacts.forEach((v,i)=>assert(Math.abs(v-[2.78,3.445,4.079][i])<.055,'contact at '+v))
  }else if(stop===0)assert.deepEqual(contacts,[])
  console.log(hz+' Hz, reduced at '+stop+', contacts',contacts.map(t=>+t.toFixed(3)),
    'ear clearance',stop?+clearance.toFixed(4):'skipped',scale||'current')
}
for(const [hz,phase] of [[24,1.8],[30,8.4],[60,4],[120,37]])run(hz,phase)
run(60,10,0)
run(60,27,2.84)
run(60,54,3.48)
for(const scale of [[.712,.691,.75],[.69,.69,.70],[.735,.735,.76]])run(60,4,Infinity,scale)
