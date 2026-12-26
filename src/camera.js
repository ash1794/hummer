import * as T from 'three'
import {clamp,wrap} from './layout.js'

const {PI,sin,cos,abs,min,max,exp,tan,atan,atan2,hypot}=Math
const V=T.Vector3,rad=PI/180
const {lerp,smoothstep}=T.MathUtils
const opening=-17*rad
const defaultPitch=.251

// Bearing is measured toward the scene, from +Z toward +X. Orbiting and
// field-of-view changes never alter the game's definition of "forward".
export function createCamera(world,camera){
  const {terrain}=world
  const aim=new V(),eye=new V(),head=new V(),torso=new V(),right=new V()
  const probe=new V(),future=new V(),last=new V(),velocity=new V()
  const frameCenter=new V(),target=new V(),direction=new V()
  const optics={focus:4,aperture:1.82}
  const game={yaw:0,pitch:defaultPitch,zoom:1}
  let yaw=0,pitch=defaultPitch,scale=1
  let targetYaw=0,targetPitch=defaultPitch,targetZoom=1
  let intro=0,leaving=false,photo=false,photoMix=0,close=false,closeMix=0
  let automatic=false,manual=false,first=true,ending=false,initialized=false
  let air=0,pace=0,posture=0,jumpHeight=0,obstruction=0,grip=0
  let yawAtReset=0,fitDistance=0,fitShift=0
  let rig,markers=[]

  function reset(p,angle=0,showIntro=false){
    yawAtReset=angle
    yaw=targetYaw=showIntro?opening+12.8*rad*(1-smoothstep(camera.aspect,.6,1.21)):angle
    pitch=targetPitch=defaultPitch
    scale=targetZoom=1
    intro=showIntro?1:0
    jumpHeight=p.y
    last.copy(p)
    velocity.set(0,0,0)
    fitDistance=fitShift=air=pace=posture=obstruction=grip=photoMix=closeMix=0
    leaving=photo=close=automatic=manual=ending=false
    first=initialized=true
  }
  function dismiss(){
    leaving=true
    automatic=false
  }
  function drag(dx,dy){
    if(!dx&&!dy)return
    dismiss()
    manual=true
    const width=clamp(camera.aspect,.51,2.15)
    targetYaw-=dx*PI/clamp(width*402,318,730)
    targetPitch=clamp(targetPitch+dy*.00286,photo?-.244:-.12,1.24)
  }
  function zoom(multiplier){
    if(!(multiplier>0))return
    targetZoom=clamp(targetZoom*multiplier,photo?.52:.61,photo?2.12:1.49)
  }
  function face(angle){
    if(!Number.isFinite(angle))return
    dismiss()
    manual=false
    targetYaw=angle
  }
  function setPhoto(on){
    if(!!on===photo)return
    if(on){
      game.yaw=targetYaw
      game.pitch=targetPitch
      game.zoom=targetZoom
      leaving=true
      automatic=true
      targetPitch=.051
      targetZoom=1
    }else{
      targetYaw=game.yaw
      targetPitch=game.pitch
      targetZoom=game.zoom
      automatic=false
    }
    photo=!!on
    manual=close=false
  }
  function portrait(){
    if(!photo)setPhoto(true)
    close=!close
    manual=false
    automatic=true
    targetPitch=close?.038:.051
    targetZoom=1
  }
  function lens(fov,focus,aperture){
    camera.fov=fov
    camera.position.copy(eye)
    camera.up.set(0,1,0)
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    optics.focus=max(.12,focus)
    optics.aperture=aperture
    return optics
  }
  function finale(p,time,motion){
    ending=true
    // Leave room for the five friends in the rear arc on tall screens.
    const aspect=camera.aspect
    const settle=motion?smoothstep(time,0,5.4):1
    const narrow=1-smoothstep(aspect,.57,1.3)
    const fov=43+14*narrow
    const d=max(4.38,(3.81-.63*narrow)/(tan(fov*.5*rad)*aspect)-.97)
    const h=2.24+max(0,d-4.38)*.334
    // Angle past the front cat to keep Footnote visible. As the cats
    // settle, replace the horizon with the inlaid sun on the stage.
    eye.set(p.x+.316*d,p.y+h*(1+.95*settle),p.z-d+.27*settle)
    aim.set(p.x,p.y+1.04-.44*settle,p.z+1.23)
    yaw=atan2(aim.x-eye.x,aim.z-eye.z)
    return lens(fov,eye.distanceTo(aim),1.91)
  }

  // Lift the boom while shortening it. A pure dolly would put the lens
  // inside Hummer when he backs up against a wall. Keeping the pivot and
  // eye on the same bearing also leaves steering stable in a tight corner.
  function arm(origin,to,top){
    const x=origin.x,z=origin.z,y=origin.y
    const dx=to.x-x||1e-9,dz=to.z-z||1e-9,dy=to.y-y
    const ax=min(x,to.x)-.15,bx=max(x,to.x)+.15
    const az=min(z,to.z)-.15,bz=max(z,to.z)+.15
    let hard=0
    // The first safe position is just in front of a wall or high enough
    // to look over it. Use the exact slab intersection for narrow poles
    // and corners, where a sampled ray can skip the last centimetres.
    function lift(near,far,h){
      const t=h>=y?near:far
      const gap=h-y-dy*t
      if(gap<=0)return
      hard=max(hard,min(1-near,gap/(gap+t*(top-y))))
    }
    for(const box of terrain.solids){
      if(box.h+.154<min(y,to.y)||box.right<ax||box.left>bx||box.back<az||box.front>bz)continue
      const l=(box.left-.15-x)/dx,r=(box.right+.15-x)/dx
      const a=(box.front-.15-z)/dz,b=(box.back+.15-z)/dz
      const near=max(0,min(l,r),min(a,b)),far=min(1,max(l,r),max(a,b))
      if(near<=far)lift(near,far,box.h+.154)
    }
    // The sloping lawn and amphitheatre steps use a height field.
    const n=max(1,Math.ceil(hypot(dx,dz)/.107))
    for(let i=1;i<=n;i++){
      const t=i/n
      lift(max(0,t-.08/n),t,terrain.base(x+dx*t,z+dz*t)+.18)
    }
    return hard>0?min(.998,hard+.003):0
  }
  // Predict the camera lift over the edges of a post or a tower. At
  // distance s along the boom, solve for the shortened length where
  // this obstacle just touches the sightline. The soft margin widens
  // toward the lens so dragging past a corner never cuts to overhead.
  function cushion(origin,to,top){
    if(!terrain.near)return 0
    const dx=to.x-origin.x,dz=to.z-origin.z
    const reach=hypot(dx,dz)
    const n=max(1,Math.ceil(reach/.136))
    let amount=0
    for(let i=1;i<=n;i++){
      const s=i/n,x=origin.x+dx*s,z=origin.z+dz*s
      const pad=.199+min(1.13,.59*reach*s)
      const y=lerp(origin.y,to.y,s)
      for(const b of terrain.near(x,z)){
        if(b.h+.24<=y)continue
        const d=max(0,b.left-x,x-b.right,b.front-z,z-b.back)
        if(d>pad)continue
        const a=s*(top-origin.y)
        const limit=max(s,a/(a+b.h+.24-y))
        amount=max(amount,(1-limit)*(1-smoothstep(d,.185,pad)))
      }
    }
    return amount
  }
  function protect(p,dt,motion,fov,state){
    const start=eye.distanceTo(aim)
    // Timber canopies and the Atrium bridge do not block the walkable
    // ground under them. Keep the lens under those roofs during a jump.
    const atCourt=abs(p.x+61)<8.1&&abs(p.z-38.5)<15.15
    const atBridge=abs(p.x+7)<5.8&&abs(p.z-89)<11
    const roof=atCourt?4.29:atBridge?6.48:Infinity
    eye.y=min(eye.y,max(roof,torso.y+.57))
    const top=max(eye.y,min(roof,p.y+clamp(2.29+.39*start,3.06,5.39)))
    const hard=arm(torso,eye,top)
    let soft=max(hard,cushion(torso,eye,top))
    // Look a fraction of a stride ahead to anticipate a wall or post
    // sliding in from the side, without putting lag into movement input.
    if(motion&&velocity.lengthSq()>.08&&hard<.98){
      future.copy(torso).addScaledVector(velocity,.132)
      if(terrain.sight(torso,future,.22,.17)===1){
        probe.copy(eye).addScaledVector(velocity,.132)
        soft=max(soft,.78*cushion(future,probe,top))
      }
    }
    // In a failed catch the back wall can rise through the boom in
    // three frames. Test the falling arc before the hind feet land.
    if(state.jump?.vy<-.5&&state.floor<p.y){
      const drop=min(p.y-state.floor,.17*(-state.jump.vy)+.21)
      future.copy(torso);future.y-=drop
      probe.copy(eye);probe.y-=drop
      soft=max(soft,.91*cushion(future,probe,top-drop))
    }
    const response=1-exp(-(soft>obstruction?12:7.5)*dt)
    const damped=lerp(obstruction,soft,response)
    obstruction=first?soft:max(hard,obstruction+clamp(damped-obstruction,-3.7*dt,3.7*dt))
    if(obstruction<.0005){obstruction=0;return fov}
    const y=lerp(eye.y,top,obstruction)
    eye.lerp(torso,obstruction);eye.y=y
    aim.lerp(torso,obstruction)
    const ratio=clamp(start/max(.35,eye.distanceTo(aim)),1,1.38)
    return min(79,2*atan(tan(fov*.5*rad)*ratio)/rad)
  }

  // On a phone the tail can sweep almost an entire frame as it passes
  // close to the lens. The joints give us a cheap conservative fit. Each
  // joint sets an interval of safe horizontal offsets at the current
  // depth. Back away only when those intervals no longer intersect.
  function compose(cat,center,distance,shift,fov,tilt,step){
    if(cat!==rig){
      rig=cat
      markers=[]
      for(const b of cat.root.children[0]?.skeleton?.bones||[]){
        const r=b.name==='Head'?.269:b.name==='Paw'?.093:b.name==='Spine'?.25:
          b.name.startsWith('Tail ')?.163:0
        if(r)markers.push({b,r})
      }
    }
    if(!markers.length||camera.aspect>1.54){
      fitDistance=distance
      fitShift=shift
      return
    }
    cat.root.updateMatrixWorld(true)
    const width=.889*tan(fov*rad*.5)*camera.aspect
    direction.set(sin(yaw)*cos(tilt),-sin(tilt),cos(yaw)*cos(tilt))
    let left=Infinity,rightmost=-Infinity
    for(const {b,r} of markers){
      probe.setFromMatrixPosition(b.matrixWorld).sub(center)
      const x=probe.dot(right),z=probe.dot(direction)
      rightmost=max(rightmost,x+r-width*z)
      left=min(left,x-r+width*z)
    }
    const range=max(distance,(rightmost-left)/(2*width))
    fitDistance=max(range,lerp(fitDistance,range,1-exp(-7.4*step)))
    const low=rightmost-width*fitDistance,high=left+width*fitDistance
    const next=lerp(shift,(low+high)*.5,.57)
    fitShift=clamp(lerp(fitShift,next,1-exp(-12*step)),low,high)
  }

  function frame(t,dt,cat,state={},endingTime=-1){
    const root=cat.root,p=root.position
    const motion=state.motion!==false
    if(!initialized)reset(p)
    if(endingTime>=0)return finale(p,endingTime,motion)
    if(ending)reset(p,0)
    const step=clamp(dt||0,0,.08)
    const ease=rate=>first?1:1-exp(-rate*step)
    const speed=clamp(state.speed||0,0,1)
    const moving=state.moving||speed>.045
    const jumping=!!state.jumping
    const action=state.action
    if(!leaving&&(moving||jumping||action)){
      leaving=true
      targetYaw=yawAtReset
    }
    if(leaving)intro=max(0,intro-(motion?step/.57:1))
    const shot=smoothstep(intro,0,1)
    const narrow=1-smoothstep(camera.aspect,.55,1.18)
    if(automatic){
      targetYaw=root.rotation.y-PI+(close?.118:.55-.22*narrow)
    }
    const delta=wrap(targetYaw-yaw)
    const limit=manual||!motion?PI:step*(automatic?4.91:5.42)
    yaw=wrap(yaw+clamp(delta*(motion?ease(manual?38:10.2):1),-limit,limit))
    pitch=lerp(pitch,targetPitch,motion?ease(manual?33:9.1):1)
    scale=lerp(scale,targetZoom,ease(18))
    photoMix=lerp(photoMix,photo?1:0,motion?ease(7.6):1)
    closeMix=lerp(closeMix,close?1:0,motion?ease(9.5):1)
    air=lerp(air,jumping&&motion?1:0,ease(jumping?10:6))
    grip=lerp(grip,state.gripping&&motion?1:0,ease(8.2))
    pace=lerp(pace,motion?speed:0,ease(5.58))
    const low=action==='nap'?1:action==='roll'?.73:action==='stretch'?.41:0
    posture=lerp(posture,low,ease(6.2))
    if(step>0){
      probe.subVectors(p,last);probe.y=0
      probe.multiplyScalar(1/step).clampLength(0,10)
      velocity.lerp(probe,ease(22))
    }
    last.copy(p)
    jumpHeight=clamp(lerp(jumpHeight,p.y,ease(jumping?10.2:14.5)),p.y-.69,p.y+.48)
    torso.set(p.x,p.y+.688-.294*posture,p.z)
    if(cat.headPoint)cat.headPoint(head)
    else head.copy(torso)
    right.set(-cos(yaw),0,sin(yaw))
    const ratio=camera.aspect
    const aperture=lerp(lerp(1.61,5.49,shot),5.15+1.27*closeMix,photoMix)
    let fov=51.3+6.54*narrow+3.16*pace+.81*air
    let d=4.61+.47*narrow+.68*pace+.38*air
    let elevation=pitch+.046*pace+.073*air+.026*grip
    let lateral=.12*grip
    frameCenter.set(p.x,jumpHeight+1.203-.08*narrow-.248*posture+.032*air-.247*grip,p.z)
    if(shot>.0001){
      const introFov=41+10.25*narrow
      const introDist=max(3.18,1.41/(max(.3,ratio)*tan(.5*introFov*rad)))
      fov=lerp(fov,introFov,shot)
      d=lerp(d,introDist,shot)
      elevation=lerp(elevation,-.0129,shot)
      frameCenter.y=lerp(frameCenter.y,p.y+.883-.141*narrow,shot)
      lateral=lerp(lateral,-.14+.523*(1-smoothstep(ratio,.83,1.58)),shot)
    }
    if(photoMix>.0001){
      const profile=abs(sin(yaw-root.rotation.y))
      const width=1.62+1.37*profile
      const full=max(2.307,width/max(.3,ratio))
      const fullFov=36.2+10*narrow,faceFov=26.1+6*narrow
      const fullDist=full/(2*tan(fullFov*.5*rad))
      const faceDist=max(.799,.682/max(.3,ratio))/(2*tan(faceFov*.5*rad))
      target.set(p.x,p.y+.685-.251*posture,p.z)
      const shift=.289*sin(root.rotation.y-yaw)+.116*narrow
      compose(cat,target,fullDist,shift,fullFov,elevation,step)
      fov=lerp(fov,lerp(fullFov,faceFov,closeMix),photoMix)
      d=lerp(d,lerp(fitDistance,faceDist,closeMix),photoMix)
      target.lerp(head,closeMix)
      target.y+=closeMix*.034
      frameCenter.lerp(target,photoMix)
      lateral=lerp(lateral,fitShift*(1-closeMix),photoMix)
    }
    d/=scale**.65
    fov=clamp(fov/scale**.35,18,76)
    aim.copy(frameCenter).addScaledVector(right,lateral)
    eye.set(-sin(yaw)*cos(elevation),sin(elevation),-cos(yaw)*cos(elevation))
      .multiplyScalar(d).add(aim)
    fov=protect(p,step,motion,fov,state)
    direction.subVectors(aim,eye).normalize()
    const focus=probe.copy(torso).lerp(head,.46+.54*closeMix).sub(eye).dot(direction)
    first=false
    return lens(fov,focus,aperture)
  }
  return {reset,drag,zoom,face,setPhoto,portrait,frame,get view(){return yaw}}
}
