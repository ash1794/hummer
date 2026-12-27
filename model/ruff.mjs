// Final offline groom after the profile sculpt. Settle the body first,
// then continue the throat and cheek guides over the shoulder blades.
import {Matrix4,Vector3} from 'three'
import {anchorLocks} from './anchors.mjs'
import {shoulders} from './shoulders.mjs'
import {fall} from './fall.mjs'
import {paintCheeks} from './cheeks.mjs'
import {openCoat,smooth,bell} from './coat-file.mjs'
import assert from 'node:assert/strict'

const [input,output,anchors]=process.argv.slice(2)
assert(input&&output&&anchors,'Pass the input and output GLB paths and coat anchor file')
const coat=openCoat(input,'ruff','contour')
const {doc,prim,a,pos,nor,wet,joints,array,save}=coat
const f=array(prim.indices),surface=array(a._SURFACE),color=array(a.COLOR_0)
const allowed=doc.skins[0].joints.map(i=>/^(Head|Ruff|Nape|Lower neck|Ribcage|Scapula [LR])_/.test(doc.nodes[i].name))
const at=(i,source=pos)=>new Vector3().fromArray(source,i*3)
fall(coat)

const skin=[]
for(let i=0;i<surface.length;i++){
  if(surface[i]<.95&&pos[i*3+1]>.36&&pos[i*3+1]<1.31&&pos[i*3+2]>.03)
    skin.push({p:at(i),n:at(i,nor),pigment:new Vector3().fromArray(color,4*i)})
}
// Sample the supporting skin just under the end of the lock. Follow
// the turn onto the sternum without averaging across the jaw crease.
const delta=new Vector3()
function settle(root,n,goal,clearance){
  const p=root.clone().add(goal),normal=new Vector3(),pigment=new Vector3()
  const radius=.048+.31*goal.length()
  let sum=0,gap=0,closest=Infinity,near
  for(const k of skin){
    const r=k.p.distanceToSquared(p)/(radius*radius)
    if(r<closest){closest=r;near=k}
    if(r>=1)continue
    const w=(1-r)**3*smooth(.11,.68,n.dot(k.n))
    normal.addScaledVector(k.n,w)
    pigment.addScaledVector(k.pigment,w)
    gap+=delta.subVectors(p,k.p).dot(k.n)*w
    sum+=w
  }
  const local=delta.subVectors(p,near.p).dot(near.n)
  const trust=smooth(.01,.45,sum)*smooth(-.019,.009,local)
  normal.normalize().lerp(near.n,1-trust).normalize()
  pigment.multiplyScalar(1/(sum||1)).lerp(near.pigment,1-trust)
  const lift=Math.min(.039,Math.max(-.069,clearance-local-trust*(gap/(sum||1)-local)))
  goal.addScaledVector(normal,lift*.93)
  goal.addScaledVector(n,Math.max(0,.031*goal.length()-goal.dot(n)))
  return {normal,pigment}
}

// Short, fine hair directly under the lip follows the moving jaw.
// Work in head space to keep its upper boundary below the smile line.
const skinInfo=doc.skins[0]
const head=skinInfo.joints.findIndex(i=>/^Head_/.test(doc.nodes[i].name))
assert(head>=0&&doc.accessors[a.COLOR_0].normalized)
const bind=new Matrix4().fromArray(array(skinInfo.inverseBindMatrices),16*head)
const world=bind.clone().invert()
function chinGuide(root,n,length,width){
  const {x,y,z}=root.clone().applyMatrix4(bind),u=Math.abs(x)
  const w=smooth(-.19,-.207,y)*smooth(.138,.084,u)*smooth(.162,.218,z)*smooth(.32,.294,z)*smooth(.00033,.00048,width)
  if(!w)return null
  const side=Math.tanh(34*x),fringe=smooth(-.198,-.235,y)
  const wave=Math.sin(103*x+47*y-32*z)
  const part=228*x+1.42*wave+23*y+16*z
  const span=(.007+.006*fringe+.003*Math.tanh(length/.022))*(1+.16*wave+.105*Math.cos(part))
  const flow=new Vector3(.46*side+.16*wave-.12*Math.sin(part),-.85+.15*wave,-.79+.31*smooth(.202,.278,z)+.095*wave)
  const goal=flow.transformDirection(world).setLength(span)
  goal.addScaledVector(n,Math.max(0,.355*span-goal.dot(n)))
  const across=n.clone().cross(goal).normalize()
  const normal=n.clone().addScaledVector(goal,.087/span).addScaledVector(across,.13*Math.cos(part)).normalize()
  const arc=n.clone().multiplyScalar(.049*span).addScaledVector(across,.032*span*wave)
  const pigment=new Vector3(231,223,213).multiplyScalar(.935+.106*Math.cos(part)+.053*wave)
  return {w,goal,normal,arc,pigment,pale:.92}
}

// Lift the short hairs between the ears in small groups. Let them
// settle into the nape and keep the pressed coat against the skull.
function crownGuide(root,n,d){
  const {x,y,z}=root.clone().applyMatrix4(bind)
  const w=smooth(.115,.212,y)*smooth(.198,.077,Math.abs(x))*smooth(-.368,-.073,z)*smooth(.235,.057,z)
  if(!w)return null
  const length=Math.min(.037,d.length())
  const wave=Math.cos(136*x-34*z+1.25*Math.sin(19*z-31*x))
  const ridge=smooth(.153,.051,Math.abs(x))*smooth(-.113,.053,z)
  const goal=d.clone().addScaledVector(n,(.334+.038*wave+.312*ridge)*length)
  goal.x+=length*(.099*wave+.048)
  const arc=n.clone().multiplyScalar(.054*length)
  return {w,goal,normal:n,arc}
}

function neckGuide(root,n,d,curved,red,blue){
  const {x,y,z}=root
  const w=smooth(.185,.468,z)*smooth(.51,.715,y)*smooth(1.238,1.145,y)*smooth(.819,.766,z)*smooth(.52,.78,blue/red)
  if(!w)return null
  const length=d.length()
  assert(length>0)
  const side=Math.tanh(19*x),outer=smooth(.072,.199,Math.abs(x)),high=smooth(.894,1.117,y)
  const breast=smooth(.42,.656,z),shoulder=smooth(.617,.286,z),lower=smooth(.911,.678,y)
  // Unroll the surface about the oblique neck axis. Softly warped
  // channels gather the ends, with a second, finer parting inside each.
  const wave=.52*Math.sin(29*x+23*y-18*z)+.31*Math.cos(37*z-17*x-38*y)+.17*Math.cos(82*x+43*y+11*z)
  const angle=Math.atan2(x,.84*(z-.44)-.54*(y-.895))
  const fan=angle+1.07*side*(y-.91)+.084*wave
  const channel=23*fan+1.21*Math.sin(7*fan-14*y+12*z)
  const fine=41*fan+1.7*Math.cos(13*fan+29*y-7*z)
  const ridge=.69*Math.cos(channel)+.31*Math.cos(fine)
  const gather=.137*Math.sin(channel)+.067*Math.sin(fine)
  const turn=Math.sin(44*z-36*y-42*x)
  const throat=bell(y-1.023,.125)*breast
  const hinge=bell(y-1.067,.108)*smooth(.084,.195,Math.abs(x))*smooth(.419,.602,z)
  const crest=bell(y-.947,.117)*smooth(.434,.641,z)
  const hook=smooth(.437,.617,z)*smooth(.711,.962,y)*smooth(1.188,1.045,y)
  const sweep=new Vector3(
    side*(.16+.38*breast+.24*high-.36*lower)+.26*wave+.17*turn,
    -.99+.21*high*outer+.36*shoulder+.062*turn,
    -.18-.71*outer-.81*shoulder-.39*high-.44*lower+.21*wave+hook*(.25+1.37*outer)
  ).projectOnPlane(n).normalize()
  const across=n.clone().cross(sweep).normalize()
  // Tuck the side fringe under the jaw hinge, just above the cloth.
  const collar=bell(y-.958,.086)*smooth(.021,.117,Math.abs(x))*smooth(.43,.595,z)
  const cap=.086+.037*shoulder+.018*outer-.021*high-.017*lower+.011*hinge-.027*collar
  const span=cap*Math.tanh(length/cap)*(curved?1.046:.681)*(1+.126*wave+.125*ridge+.054*turn)
  const lift=.003+span*(.174+.056*ridge+.024*wave+.03*throat-.147*collar+hinge*(.19+.056*ridge+.028*turn)+crest*(.147+.098*ridge))
  const goal=sweep.addScaledVector(across,-gather).addScaledVector(d,.175/length).setLength(span)
  goal.addScaledVector(n,lift-.35*goal.dot(n))
  const {normal,pigment}=settle(root,n,goal,Math.min(.044,lift))
  normal.lerp(new Vector3(.65*side,.015,.91-.55*outer).normalize(),.19*throat)
    .addScaledVector(across,1.07*gather).normalize()
  const bow=.048*side+.03*wave+.023*turn+.12*gather+.049*throat*side+.019*throat*Math.cos(49*x+20*y-16*z)
  const arc=n.clone().multiplyScalar(span*(.039+.015*ridge)).addScaledVector(across,span*bow)
  const pale=smooth(130,175,pigment.x)*smooth(.68,.88,pigment.z/Math.max(1,pigment.x))
  pigment.multiplyScalar(.989+.078*ridge+.029*wave)
  return {w,goal,normal,arc,pigment,pale}
}

let count=0
for(let i=0;i<f.length;i+=3){
  // groom.py emits either one triangle or a strip of three.
  const l=f[i],r=f[i+1],m=f[i+2]
  if(surface[l]<.95)continue
  const curved=surface[m]<1.28,c=f[i+4],t=curved?f[i+8]:m
  assert(surface[l]===1&&surface[r]===1&&surface[t]>1.28)
  if(curved){
    assert(f[i+3]===r&&f[i+5]===m&&f[i+6]===m&&f[i+7]===c)
    i+=6
  }
  const red=color[4*l],blue=color[4*l+2]
  // The dark cap sits above the pale neck locks in the bind pose.
  const crown=joints[4*l]===head&&pos[3*l+1]>1.30
  if(!crown&&(!allowed[joints[4*l]]||red<105||blue<92))continue
  const root=at(l).lerp(at(r),.5),d=at(t).sub(root),n=at(l,nor)
  const headGuide=crown?crownGuide(root,n,d):
    joints[4*l]===head&&root.z>.78?chinGuide(root,n,d.length(),at(l).distanceTo(at(r))):null
  const guide=headGuide??neckGuide(root,n,d,curved,red,blue)
  if(!guide)continue
  const {w,goal,normal,pigment,pale}=guide
  const shift=goal.clone().sub(d).multiplyScalar(w)
  function move(index,delta,part){
    const before=at(index)
    before.clone().add(delta).toArray(pos,index*3)
    // Preserve the pressed endpoint using the actual stored float.
    at(index,wet).add(before).sub(at(index)).toArray(wet,index*3)
    const axis=n.clone().lerp(normal,part).normalize()
    at(index,nor).lerp(axis,w).normalize().toArray(nor,index*3)
    if(!pale)return
    const light=.92+.114*part
    const ink=new Vector3().fromArray(color,index*4)
    ink.lerp(pigment.clone().multiplyScalar(light),.60*w*pale).round().clampScalar(0,255).toArray(color,index*4)
  }
  move(t,shift,1)
  if(curved){
    const arc=at(m).lerp(at(c),.5).sub(root).addScaledVector(d,-.47)
    const offset=arc.clone().multiplyScalar(1-.895*w).addScaledVector(guide.arc,w)
    const rail=at(r).sub(at(l)).normalize()
    const chord=goal.clone().lerp(d,1-w)
    const width=chord.clone().cross(rail).length()
    const limit=Math.min(.104*chord.length(),.123*width)
    offset.clampLength(0,limit)
    const bend=shift.multiplyScalar(.47).add(offset).sub(arc)
    // The profile sculpt can twist the midline spine across the root
    // rail. Align their axes, retaining the width of the original bend.
    const edge=at(c).sub(at(m))
    const aligned=edge.clone().normalize().lerp(rail,w).setLength(edge.length())
    const adjust=aligned.sub(edge)
    move(m,bend.clone().addScaledVector(adjust,-.5),.58)
    move(c,bend.addScaledVector(adjust,.5),.58)
  }
  count++
}
assert(count>1000)
paintCheeks({doc,a,pos,joints,array})
shoulders(coat)
anchorLocks(coat,anchors)
save(output)
console.log('Combed',count,'crown, throat, cheek and breast locks')
