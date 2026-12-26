import * as T from 'three'
import {paperStage,portraitLights} from './studio-art.js'

const V=T.Vector3
const {sin,cos,PI,min,max,atan,exp}=Math
const {clamp,lerp,smoothstep}=T.MathUtils
const angles={full:[.711,.112],portrait:[.163,.043],profile:[PI/2,.032]}

// A few landmarks on the actual rig allow the camera and contact shadows to
// follow him without reskinning every vertex on the CPU. Positions use cat
// space, with the floor at Y=0 and the nose toward +Z.
function landmarks(cat){
  const bones=cat.root.children[0].skeleton.bones
  const find=name=>bones.find(b=>b.name===name)
  const head=find('Head'),spine=find('Spine')
  const tail=bones.filter(b=>b.name.startsWith('Tail '))
  const elbows=bones.filter(b=>b.name==='Elbow')
  const markers=[]
  function add(bone,x,y,z,r,face=false){
    markers.push({bone,anchor:new V(x,y,z),p:new V(),r,face})
  }
  add(head,0,-.047,.068,.235,true)
  add(head,0,-.23,.2,.045,true)
  add(head,0,-.111,.366,.036,true)
  for(const d of [-1,1]){
    const ear=bones.filter(b=>b.name==='Ear')[d>0?1:0]
    add(ear,d*.124,.291,-.009,.051,true)
    add(ear,d*.132,.11,.011,.039,true)
    add(head,d*.319,-.064,.014,.05,true)
    add(head,d*.437,-.17,.205,.024,true)
    add(head,d*.398,-.241,.163,.024,true)
  }
  for(const b of tail)add(b,0,0,0,.168)
  add(tail.at(-1),0,0,.081,.141)
  for(const b of bones){
    if(b.name==='Paw')add(b,0,.054,.049,.083)
    if(b.name==='Wrist'||b.name==='Elbow'||b.name==='Hock')add(b,0,0,0,.102)
    if(b.name==='Stifle'||b.name==='Thigh')add(b,0,0,0,.16)
  }
  for(const z of [-.06,.44,.934])add(spine,0,0,z,.337)
  function read(stage){
    cat.root.updateMatrixWorld(true)
    const mesh=cat.root.children[0]
    for(const m of markers)m.p.copy(m.anchor).applyMatrix4(m.bone.matrixWorld)
    stage.spine.setFromMatrixPosition(spine.matrixWorld)
    stage.chest.set(0,0,.956).applyMatrix4(spine.matrixWorld)
    for(let i=0;i<4;i++)stage.pads[i].copy(cat.feet[i]).applyMatrix4(mesh.matrixWorld)
    for(let i=0;i<2;i++)stage.elbows[i].setFromMatrixPosition(elbows[i].matrixWorld)
    stage.plume.forEach((p,i)=>p.setFromMatrixPosition(tail[Math.round((i+1)*(tail.length-1)/7)].matrixWorld))
  }
  return {head,markers,read}
}

export function createStudio(low=false){
  const scene=new T.Scene()
  const lights=portraitLights(scene,low)
  const stage=paperStage(scene)
  const optics={focus:6,aperture:1.32,exposure:1.016,studio:true}
  const aim=new V(),pose={aim,profileTail:0}
  const up=new V(),right=new V(),front=new V(),center=new V(),face=new V(),offset=new V(),p=new V()
  const all=new T.Box2(),portrait=new T.Box2()
  let rig,active,mode='full',age=0,first=true,manual=false,viewTime=0
  let yaw=0,pitch=0,targetYaw=0,targetPitch=0,scale=1,targetScale=1
  let close=0,side=0,height=0,pan=0,rise=0
  let viewportH=720,viewportW=1280

  function view(name){
    if(!Object.hasOwn(angles,name))return
    mode=name
    viewTime=0
    const [azimuth,elevation]=angles[mode]
    const delta=azimuth-yaw
    targetYaw=yaw+Math.atan2(sin(delta),cos(delta))
    targetPitch=elevation
    targetScale=1
    manual=false
  }
  function enter(cat){
    if(active&&active!==cat)scene.remove(active.root)
    active=cat
    scene.add(cat.root)
    cat.root.position.set(0,0,0)
    cat.root.rotation.set(0,0,0)
    cat.root.scale.setScalar(1)
    cat.scarf(false)
    rig=landmarks(cat)
    view('full')
    yaw=targetYaw=angles.full[0]
    pitch=targetPitch=angles.full[1]
    close=side=age=0
    pose.restAside=0
    pose.profileTail=.083
    first=true
    scale=targetScale=1
    // Settle any stride, action and tail inertia from the game off camera.
    aim.set(.693,1.251,4.31)
    for(let i=-54;i<0;i++)cat.update(i/60,1/60,0,false,'',0,0,pose)
  }
  function drag(dxPx,dyPx){
    manual=true
    targetYaw-=dxPx*PI/clamp(viewportW*.56,318,730)
    targetPitch=clamp(targetPitch+dyPx*1.85/clamp(viewportH,390,965),.021,1.17)
  }
  function zoom(multiplier){
    if(multiplier>0)targetScale=clamp(targetScale*multiplier,.694,mode==='portrait'?1.85:3.275)
  }

  // Project bounds into the camera plane in world units. A side profile
  // uses a longer lens. The portrait has a separate fit for the ear tips,
  // whiskers and chin and follows the head through grooming and rolls.
  function compose(distance,aspect,action){
    all.makeEmpty()
    portrait.makeEmpty()
    for(const m of rig.markers){
      p.subVectors(m.p,center)
      const s=distance/max(.325,distance-p.dot(front))
      const x=p.dot(right)*s,y=p.dot(up)*s,r=m.r*s
      all.min.x=min(all.min.x,x-r)
      all.min.y=min(all.min.y,y-r)
      all.max.x=max(all.max.x,x+r)
      all.max.y=max(all.max.y,y+r)
      if(m.face){
        portrait.min.x=min(portrait.min.x,x-r)
        portrait.min.y=min(portrait.min.y,y-r)
        portrait.max.x=max(portrait.max.x,x+r)
        portrait.max.y=max(portrait.max.y,y+r)
      }
    }
    const narrow=aspect<.95
    const short=!narrow&&viewportH<496
    const top=narrow?72:short?50:60
    const bottom=narrow?190:short?78:138
    const usable=clamp(1-(top+bottom)/viewportH,.375,.863)
    const shift=(bottom-top)*.5/viewportH
    // Keep the three still views on a fixed lens. The bounds allow a full
    // swish of the plume without continually chasing it with the camera.
    const wide=smoothstep(aspect,.52,1.13)
    const fullFit=max(2.173/usable,(2.44+.34*wide)/aspect)
    const sideFit=max(1.687/usable,3.609/aspect)
    const faceFit=max(.697/usable,.81/aspect)
    if(!action&&!manual&&Math.abs(scale-1)<.008){
      if(close>.973)return {x:0,y:.034,fit:faceFit,shift}
      if(side>.973)return {x:.574,y:-.079,fit:sideFit,shift}
      if(side+close<.024)return {x:.244+.017*wide,y:.012,fit:fullFit,shift}
    }
    const width=lerp(all.max.x-all.min.x,portrait.max.x-portrait.min.x,close)
    const h=lerp(all.max.y-all.min.y,portrait.max.y-portrait.min.y,close)
    // A roll exposes the pads above the forehead as he turns. Keep a
    // wider margin through that motion, then ease back to the still lens.
    const roll=action==='roll'
    const base=lerp(lerp(fullFit,sideFit,side),faceFit,close)
    const reserve=base*lerp(roll?.84:.775,roll?1.255:1.047,close)
    const fill=1.074+.079*close+(roll?.072:0)
    const fit=max(h*fill/usable,width*(roll?1.209:1.152)/aspect,reserve)/scale
    const follow=max(close,smoothstep(scale,1.09,2.4))
    const x=lerp(all.max.x+all.min.x,portrait.max.x+portrait.min.x,follow)*.5
    const y=lerp(all.max.y+all.min.y,portrait.max.y+portrait.min.y,follow)*.5
    return {fit,x,y,shift}
  }

  function frame(t,dt,camera,cat,action='',actionTime=0){
    if(!rig||active!==cat)enter(cat)
    const step=clamp(dt||0,0,.077)
    const aspect=camera.aspect
    const screenHeight=globalThis.innerHeight||720
    const resized=Math.abs(screenHeight-viewportH)>.24*viewportH||
      Math.abs(aspect-viewportW/viewportH)>.24*aspect
    const ease=k=>first||resized?1:1-exp(-k*step)
    age+=step
    viewTime+=step
    const turnIn=manual?1:smoothstep(viewTime,0,.17)
    viewportH=screenHeight
    viewportW=viewportH*aspect
    stage.size.set(viewportW,viewportH)
    if(!manual&&mode==='full'){
      const angle=lerp(.302,angles.full[0],smoothstep(aspect,.52,1.13))
      const d=angle-yaw
      targetYaw=yaw+Math.atan2(sin(d),cos(d))
    }
    yaw=lerp(yaw,targetYaw,ease(manual?20:8.2*turnIn))
    pitch=lerp(pitch,targetPitch,ease(manual?20:8.2*turnIn))
    scale=lerp(scale,targetScale,ease(18))
    close=lerp(close,mode==='portrait'?1:0,ease(7.8*turnIn))
    side=lerp(side,mode==='profile'?1:0,ease(7.8*turnIn))
    pose.profileTail=side+close+.083*(1-side-close)
    pose.restAside=side*smoothstep(-cos(yaw),.454,.893)
    const look=.178*(1-side)+.076*sin(.613*age)*(1-side)+.077*side
    const interest=close*smoothstep(cos(yaw),.14,.79)
    const az=lerp(look,Math.atan2(sin(yaw),cos(yaw))*.877,interest)
    aim.set(3.8*sin(az),1.206+.059*cos(age*.762)*(1-side)+1.88*interest*sin(pitch),.684+3.8*cos(az))
    cat.update(age,step,0,false,action,actionTime,0,pose)
    rig.read(stage)
    right.set(cos(yaw),0,-sin(yaw))
    front.set(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch))
    up.crossVectors(front,right)
    face.set(0,.016,.139).applyMatrix4(rig.head.matrixWorld)
    center.set(.077,.841,-.099).lerp(face,close)
    const distance=6.585+23.92*side-4.244*close
    const box=compose(distance,aspect,action)
    height=lerp(height,box.fit,ease(box.fit>height?27:6.4))
    pan=lerp(pan,box.x,ease(action?22:13.4))
    rise=lerp(rise,box.y,ease(action?22:14.4))
    // A fast uncurl can outrun the damped camera, especially on phones.
    // Preserve the final tuft and the whiskers until a deliberate zoom.
    if(aspect<1.36&&scale<=1.001&&(close<.03||close>.97)){
      const bounds=close>.97?portrait:all
      height=max(height,2.094*max(bounds.max.x-pan,pan-bounds.min.x)/aspect)
    }
    offset.copy(center).addScaledVector(right,pan).addScaledVector(up,rise-height*box.shift)
    camera.position.copy(offset).addScaledVector(front,distance)
    camera.up.set(0,1,0)
    camera.lookAt(offset)
    camera.fov=2*atan(.5*height/distance)*180/PI
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    lights.update(yaw,pitch,close)
    optics.focus=distance-p.subVectors(face,center).dot(front)
    optics.aperture=low?0:1.31+2.39*close
    first=false
    return optics
  }
  return {scene,lights,enter,frame,drag,zoom,view}
}
