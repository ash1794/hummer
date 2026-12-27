// Final corrective sculpt in the bind pose. Perform once at asset build,
// after emitting both the undercoat and guard fibres. Keep the brows, lip
// seam and ear roots registered when the rig moves or the coat is pressed.
import {Matrix3,Matrix4,Vector3} from 'three'
import {haunches} from './haunches.mjs'
import {paws} from './paws.mjs'
import {saddle} from './saddle.mjs'
import {openCoat,smooth,bell} from './coat-file.mjs'
import assert from 'node:assert/strict'

function sculpt(p){
  const {x,y,z}=p,u=Math.abs(x)
  // Add forehead in front of the inner corners. Keep the nose leather
  // and the outside edges of the eyelids fixed. An almost planar stop
  // made the eyes the first point of contact in a true side view.
  const nasal=bell(u,.055)*bell(y-.038,.088)*smooth(-.094,-.014,y)*smooth(.120,.199,z)
  p.z+=.054*nasal+.012*bell(y-.123,.072)*bell(u,.074)*smooth(.107,.173,z)
  // Fill the nose bed behind the leather. Leave both nostril
  // openings clear while supporting the bridge and the outer wings.
  const ridge=bell(y+.09,.026)*bell(u,.029)
  const wing=bell(y+.115,.015)*bell(u-.034,.018)
  const vestibule=bell(y+.125,.012)*bell(u-.025,.011)
  p.z+=(.008*ridge+.0084*wing-.003*vestibule)*smooth(.25,.31,z)
  // Shallow diagonal hollow below each eye. Restore the break between
  // canine pads and chin, and a return on the underside of the jaw.
  const jaw=bell(z-.118,.102)*smooth(-.098,-.210,y)*smooth(.222,.117,u)
  const lip=bell(y+.180,.010)*smooth(.226,.302,z)*smooth(.149,.054,u)
  const orbit=bell(y+.054-.25*(u-.12),.034)*bell(u-.126,.055)*smooth(.086,.168,z)
  p.y+=.076*jaw+.022*bell(z-.202,.071)*smooth(-.161,-.236,y)
  // Roll the lower lip into a small pad under the chin. Keep the
  // philtrum, mouth seam and throat at the original attachment points.
  const chin=bell(z-.232,.124)*smooth(.108,.196,z)*smooth(-.173,-.23,y)*smooth(.148,.06,u)
  p.y-=.019*chin
  p.z+=.006*chin
  // Fill the return from the chin into the neck. Hold the pad split
  // and lower lip steady as the jaw opens and the tongue comes through.
  const jawline=smooth(.335,.282,z)*smooth(-.165,-.223,y)
  p.y+=jawline*(.0098*chin-.029*jaw)
  p.z+=.010*chin*jawline
  p.z-=(.0093-.004*bell(u,.022))*lip+.012*orbit+.018*jaw
  p.z-=.021*smooth(.212,.306,z)*smooth(-.190,-.226,y)
  p.z+=.024*bell(z-.067,.049)*bell(y+.249,.063)
  p.z+=.009*bell(z-.266,.085)*bell(y+.088,.053)*bell(u-.108,.044)
  // The nasal bones are narrow at the stop. The cheek turns out
  // along the zygoma, then back in before each rounded canine pad.
  const side=bell(u-.067,.036)*bell(y+.052,.064)
  const shelf=bell(u-.187,.056)*bell(y+.041-.19*(u-.147),.043)
  const brow=bell(u-.119,.086)*bell(y-.089-.148*(u-.113),.057)
  // The ridge follows the outer canthus. A rectangular keep-out mask
  // here made a straight bar of downward normals across the eyebrow.
  // The inner ellipse leaves the entire lid backing registered.
  const orbitRadius=Math.hypot((u-.113)/.068,(y-.021-.225*(u-.113))/.05)
  const orbitFade=smooth(.98,2.34,orbitRadius)
  p.z+=orbitFade*((.014*shelf+.011*brow)*smooth(.079,.162,z)-.009*side*smooth(.191,.244,z))
  p.y+=.003*brow*orbitFade*smooth(.093,.197,z)
  // Continue the soft tissue of the orbit under the moving lids. The
  // brow and the strip below the eye turn over the same globe. Preserve
  // both canthi and the shallow hollow at the base of the bridge.
  const orbitY=y-.016-.221*(u-.112)
  const rim=bell(u-.107,.048)*Math.exp(-((orbitY/.063)**4))
  p.z+=.0119*rim*smooth(.132,.177,z)
  const pad=bell(u-.064,.044)*bell(y+.136,.032)*smooth(.021,.047,u)
  const roll=bell(u-.042,.036)*bell(y+.149,.024)*smooth(.006,.031,u)
  const muzzle=smooth(.205,.283,z)*smooth(-.188,-.155,y)
  const division=bell(u,.011)*bell(y+.17,.008)
  const under=bell(u,.053)*bell(y+.212,.018)
  p.z+=muzzle*(.014*pad+.006*roll)+smooth(.216,.283,z)*(-.0016*division+.009*under)
  p.y-=muzzle*(.003*pad+.002*roll)*smooth(.012,.042,u)
  // Tuck the lower cheek toward the tooth row while leaving the
  // masseter broad enough to carry the two sweeping tabby bars.
  const taper=smooth(.088,.188,u)*smooth(.011,-.176,y)*smooth(-.094,.078,z)
  const masseter=bell(u-.136,.067)*bell(z-.222,.094)*smooth(-.071,-.18,y)
  p.y-=.025*masseter
  p.y+=.008*bell(u-.083,.038)*bell(y+.217,.032)*smooth(.183,.246,z)
  p.x*=1-.057*taper+.033*masseter
  // The plane between the ears is broader than the top of the nose.
  // Carry the frontal bone up from the brow, then back into the nape.
  const dome=smooth(.072,.266,y)*smooth(.197,-.019,z)
  p.y+=.014*bell(u,.177)*smooth(.118,.239,y)-.044*dome
  p.z+=.034*bell(y-.119,.161)*smooth(-.060,-.266,z)
  // Roll the frontal plane forward under the blaze. Spread the temporal
  // fossa behind the outer corner, clear of the sliding lids. The upper
  // skull can then read at low eye level without lifting the ear pivots.
  const browCap=smooth(.083,.217,y)*smooth(-.097,.082,z)
  const temple=smooth(.077,.163,u)*bell(y-.087,.135)*smooth(.210,.118,z)
  p.x*=1+.078*temple+.041*browCap
  p.z+=.013*browCap+.008*temple
  p.y+=.008*bell(u,.163)*bell(y-.193,.039)*smooth(.036,.141,z)
  p.y+=.005*smooth(.077,.146,y)*smooth(.225,.139,y)*bell(u,.181)
  p.y-=.0025*smooth(.173,.257,y)
  // Fill the upper temples, fading out before the outer cheek bears
  // against the floor in a roll. Ease the poll into the nape.
  const crown=smooth(.087,.201,y)*smooth(.229,.149,u)
  const nape=smooth(-.076,-.245,z)*smooth(-.045,.073,y)
  p.x*=1+.047*crown*smooth(.168,-.046,z)
  p.y+=.016*crown*smooth(.028,.181,u)+.013*nape*smooth(.131,.25,y)
  p.z+=.020*crown*smooth(.021,.141,z)-.026*nape*bell(y-.072,.089)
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
paws(coat)
saddle(coat)
save(output)
console.log('Profile fitted on',count,'vertices, skin and groom')
