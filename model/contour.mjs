// Final corrective sculpt in the bind pose. Perform once at asset build,
// after emitting both the undercoat and guard fibres. Keep the brows, lip
// seam and ear roots registered when the rig moves or the coat is pressed.
import {Matrix3,Matrix4,Vector3} from 'three'
import {haunches} from './haunches.mjs'
import {openCoat,smooth,bell} from './coat-file.mjs'
import assert from 'node:assert/strict'

function sculpt(p){
  const {x,y,z}=p,u=Math.abs(x)
  // Add forehead in front of the inner corners. Keep the nose leather
  // and the outside edges of the eyelids fixed. An almost planar stop
  // made the eyes the first point of contact in a true side view.
  const nasal=bell(u,.055)*bell(y-.038,.088)*smooth(-.094,-.014,y)*smooth(.120,.199,z)
  p.z+=.064*nasal
  // Fill the nose bed behind the leather. Leave both nostril
  // openings clear while supporting the bridge and the outer wings.
  const ridge=bell(y+.087,.025)*bell(u,.029)
  const wing=bell(y+.115,.015)*bell(u-.034,.018)
  p.z+=(.007*ridge+.0084*wing)*smooth(.25,.31,z)
  // Shallow diagonal hollow below each eye. Restore the break between
  // canine pads and chin, and a return on the underside of the jaw.
  const jaw=bell(z-.118,.102)*smooth(-.098,-.210,y)*smooth(.222,.117,u)
  const lip=bell(y+.180,.010)*smooth(.226,.302,z)*smooth(.149,.054,u)
  const orbit=bell(y+.054-.25*(u-.12),.034)*bell(u-.126,.055)*smooth(.086,.168,z)
  p.y+=.076*jaw+.022*bell(z-.202,.071)*smooth(-.161,-.236,y)
  // Roll the lower lip into a small pad under the chin. Keep the
  // philtrum, mouth seam and throat at the original attachment points.
  const chin=bell(z-.232,.124)*smooth(.108,.196,z)*smooth(-.173,-.23,y)*smooth(.148,.06,u)
  p.y-=.012*chin
  p.z+=.0016*chin
  p.z-=(.0093-.004*bell(u,.022))*lip+.012*orbit+.018*jaw
  p.z-=.021*smooth(.212,.306,z)*smooth(-.190,-.226,y)
  p.z+=.024*bell(z-.067,.049)*bell(y+.249,.063)
  p.z+=.009*bell(z-.266,.085)*bell(y+.088,.053)*bell(u-.108,.044)
  // A flatter occiput, with a continuous transition behind the pinnae.
  const dome=smooth(.072,.266,y)*smooth(.197,-.019,z)
  p.y-=.039*dome
  p.z+=.054*bell(y-.119,.161)*smooth(-.060,-.266,z)
  return p
}
const [input,output]=process.argv.slice(2)
assert(input&&output,'Pass the input and output GLB paths')
const coat=openCoat(input,'contour')
const {doc:gltf,prim,a,pos,nor,wet,joints,weights,array,save}=coat
const skin=gltf.skins[0]
const head=skin.joints.findIndex(j=>/^Head(_|$)/.test(gltf.nodes[j].name))
assert(head>=0&&gltf.accessors[a.WEIGHTS_0].normalized)
const jaw=skin.joints.findIndex(j=>/^Jaw(_|$)/.test(gltf.nodes[j].name))
assert(jaw>=0&&gltf.nodes[skin.joints[head]].children.includes(skin.joints[jaw]))
const surface=array(a._SURFACE),index=array(prim.indices)
const bind=new Matrix4().fromArray(array(skin.inverseBindMatrices),head*16)
const world=bind.clone().invert()
const local=new Vector3()
let weighted=0
function weightChin(p){
  const {x,y,z}=local.copy(p).applyMatrix4(bind)
  const u=Math.abs(x),f=Math.min(1,u/.066)
  const seam=-.174-.008*Math.sin(.888*f*Math.PI)-.003*f
  return Math.round(250*smooth(.003,.012,seam-y)*smooth(.122,.041,u)*smooth(.117,.213,z))
}
function attach(i,w){
  if(!w)return
  assert(joints[4*i]===head&&weights[4*i]===255)
  weights[4*i]-=w
  joints[4*i+1]=jaw
  weights[4*i+1]=w
  weighted++
}
function fit(p,w){
  local.copy(p).applyMatrix4(bind)
  return p.lerp(sculpt(local).applyMatrix4(world),w)
}
const point=new Vector3(),normal=new Vector3(),after=new Vector3(),pressed=new Vector3()
const d=[new Vector3(),new Vector3(),new Vector3()],jacobian=new Matrix3()
let count=0
for(let i=0;i<pos.length/3;i++){
  let weight=0
  for(let k=4*i;k<4*i+4;k++)if(joints[k]===head)weight+=weights[k]/255
  if(!weight){
    // Long body hairs can lie down without moving the rib cage as much.
    const j=i*3,x=pos[j],y=pos[j+1],z=pos[j+2]
    const ventral=smooth(-.53,-.27,z)*smooth(.358,.122,z)*smooth(.811,.472,y)*smooth(.223,.416,y)
    wet[j+1]-=.036*ventral
    continue
  }
  count++
  const j=i*3
  point.fromArray(pos,j)
  fit(after.copy(point),weight)
  fit(pressed.fromArray(wet,j).add(point),weight).sub(after).toArray(wet,j)
  // Transport smoothed surface and fibre normals through the local
  // differential. Retain the groom's artistic normal across planar strips.
  for(let k=0;k<3;k++){
    const edge=d[k].copy(point)
    edge.setComponent(k,point.getComponent(k)+.00001)
    fit(edge,weight).sub(after).multiplyScalar(1e5)
    edge.toArray(jacobian.elements,3*k)
  }
  assert(jacobian.determinant()>.025,'Folded face near '+i)
  normal.fromArray(nor,j).applyMatrix3(jacobian.invert().transpose()).normalize().toArray(nor,j)
  after.toArray(pos,j)
  // A band under the lip follows the mandible. Keep the upper muzzle
  // fixed and feather out into each cheek and the back of the jaw.
  if(surface[i]<.95&&joints[4*i]===head&&weights[4*i]===255)attach(i,weightChin(after))
}
// Each guard hair follows its root, even if the tip crosses the lip.
// groom.py emits one triangle or a three-triangle bent strip.
for(let i=0;i<index.length;i+=3){
  const l=index[i],r=index[i+1],m=index[i+2]
  if(surface[l]<.95)continue
  const curved=surface[m]<1.28,c=index[i+4],t=curved?index[i+8]:m
  assert(surface[l]===1&&surface[r]===1&&surface[t]>1.28)
  if(curved){
    assert(index[i+3]===r&&index[i+5]===m&&index[i+6]===m&&index[i+7]===c)
    i+=6
  }
  if(joints[4*l]!==head||weights[4*l]!==255)continue
  const w=weightChin(point.fromArray(pos,3*l).lerp(after.fromArray(pos,3*r),.5))
  if(w)for(const v of curved?[l,r,m,c,t]:[l,r,t])attach(v,w)
}
assert(count>1000)
assert(weighted>0)
console.log('Jaw weights',weighted)
haunches(coat)
save(output)
console.log('Profile fitted on',count,'vertices, skin and groom')
