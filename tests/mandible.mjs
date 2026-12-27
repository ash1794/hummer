// Check the visible GLB chin in head space. Joint angles alone cannot
// distinguish a moving mandible from a mouth drawn on a stationary head.
import assert from 'node:assert/strict'
import {Matrix4,Vector3} from 'three'
import {loadCharacter} from '../model/identity.mjs'
import {articulationAt} from '../src/temperament.js'

const cat=await loadCharacter({staged:process.argv.includes('--staged')})
const {root,body}=cat,detail=body.parent,bones=body.skeleton.bones
const head=bones.find(b=>b.name==='Head'),inv=new Matrix4()
const pose={aim:new Vector3(0,1.2,100),feet:[0,0,0,0]}
let time=0
function frame(age=0,action=''){
  cat.update(time+=1/60,1/60,0,false,action,age,0,pose)
  root.updateMatrixWorld(true)
  inv.copy(head.matrixWorld).invert()
}
const at=(m,i)=>m.getVertexPosition(i,new Vector3()).applyMatrix4(m.matrixWorld).applyMatrix4(inv)
const mean=points=>points.reduce((p,q)=>p.add(q),new Vector3()).divideScalar(points.length)
const vertices=name=>detail.userData.parts.filter(p=>p.name===name)
  .flatMap(p=>Array.from({length:p.vertexCount},(_,i)=>p.vertexStart+i))
for(let i=0;i<90;i++)frame()
const {skinIndex,_surface}=body.geometry.attributes
const chin=[],pad=[],jawline=[]
for(let i=0;i<_surface.count;i++){
  if(_surface.getX(i)>.95||bones[skinIndex.getX(i)]!==head)continue
  const {x,y,z}=at(body,i)
  if(Math.abs(x)<.05&&y<-.125&&z>.076&&z<.32)jawline.push(i)
  if(Math.abs(x)<.025&&y<-.22&&z>.195)chin.push(i)
  if(Math.abs(x)<.03&&y>-.174&&y<-.153&&z>.296)pad.push(i)
}
const inside=vertices('jaw'),lip=vertices('mouth')
assert(chin.length&&pad.length&&lip.length&&inside.length,'Missing muzzle landmarks')
const centre=()=>mean(chin.map(i=>at(body,i)))
const fixed=()=>[...pad.map(i=>at(body,i)),...lip.map(i=>at(detail,i))]
const drift=(p,q)=>Math.max(...p.map((v,i)=>v.distanceTo(q[i])))
// Approximate centres of the loudest 25 ms windows in the existing takes.
// The split call, whisper, refusal and hiss exercise separate voice paths.
const peaks=[.638,.413,.313,.363,.313,.263,.163,.413,.513,.288]
for(const fur of [1,0]){
  cat.setFur(fur)
  frame()
  const line=jawline.map(i=>at(body,i))
  const reach=z=>Math.min(...line.filter(p=>Math.abs(p.z-z)<.012).map(p=>p.y))
  // Side view, in head space. A deep notch just behind the chin
  // made it look detached from the cheek even with the lips sealed.
  const arch=[.132,.166,.205,.249,.286].map(reach)
  assert(arch.every(Number.isFinite),'Missing underside of the jaw')
  const rise=arch[0]-arch[3]
  assert(rise>.012&&rise<.043,'Chin to throat transition outside the fitted profile, rise '+rise)
  for(let i=1;i<arch.length;i++)
    assert(Math.abs(arch[i]-arch[i-1])<.018,'Abrupt break under the lower jaw')
  const closed=centre(),pads=fixed(),rest=inside.map(i=>at(detail,i))
  function quiet(){
    assert(centre().distanceTo(closed)<1e-5,'Chin drift while quiet')
    assert(drift(fixed(),pads)<1e-5,'Upper lip drift while quiet')
    assert(drift(inside.map(i=>at(detail,i)),rest)<1e-5,'Interior still open after release')
  }
  // Let breathing, head tracking and blinking run through several cycles.
  for(let i=0;i<360;i++){frame();if(i%7===0)quiet()}
  function check(take,age){
    const response=articulationAt(take,age),jaw=centre()
    const drop=closed.y-jaw.y,retract=closed.z-jaw.z
    const label='Take '+take+' at '+age+' s'
    assert(drop>.022*response&&drop<.059*response,label+' did not lower the fitted chin with the call, drop '+drop)
    assert(retract>0&&retract<.066,label+' projected the chin forward or into the throat')
    assert(drift(fixed(),pads)<1e-5,label+' pulled the upper lip off the face')
    const interior=inside.map(i=>at(detail,i))
    assert(interior.every(p=>p.z<.321&&p.y>jaw.y),label+' exposed a plate beyond the jaw')
    if(response>.6){
      const floor=Math.min(...interior.map(p=>p.y))
      assert(floor<-.195&&floor>jaw.y+.014,label+' mouth floor detached from the chin')
    }
    return drop
  }
  const drops=[]
  for(const [take,age] of peaks.entries()){
    cat.react(take)
    if(take===9)for(let i=0;i<Math.round(age*60);i++)frame()
    else frame(age,'meow')
    drops.push(check(take,age))
    if(take===6){
      frame(.58,'meow')
      assert(check(take,.58)<.002,'Mouth stayed open between syllables')
      frame(.76,'meow')
      assert(check(take,.76)>.015,'Second syllable missing')
    }
    if(take===9)for(let i=0;i<60;i++)frame()
    else frame(1.23,'meow')
    quiet()
  }
  assert(drops[8]<.2*drops[7]&&drops[9]>drops[7],'Whisper, ordinary call and hiss lost their dynamics')
  cat.react(-1)
  frame(.28,'meow')
  quiet()
  console.log('Fur',fur,'chin descent in head units by take',drops.map(x=>+x.toFixed(4)))
}
