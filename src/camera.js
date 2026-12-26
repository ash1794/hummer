import * as T from 'three'
import {cats,clamp,readingLedge,surfaces,wrap} from './layout.js'
import {CAT_SCALE,PLAN} from './scale.js'

const {PI,sin,cos,abs,min,max,exp,tan,atan,atan2,hypot}=Math
const V=T.Vector3,rad=PI/180
const {lerp,smoothstep}=T.MathUtils
const opening=-17*rad
const defaultPitch=.196
const {food}=surfaces
const body=CAT_SCALE
const clearance=.105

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
  let aside=0,view=0,lookCount=0,yawSpeed=0,pitchSpeed=0,sideSpeed=0,focusDistance=0,lensBoost=0,liftTilt=0,liftSpeed=0
  let targetYaw=0,targetPitch=defaultPitch,targetZoom=1
  let arrival=0,ledgeView=0
  let intro=0,leaving=false,photo=false,photoMix=0,close=false,closeMix=0
  let automatic=false,manual=false,first=true,ending=false,initialized=false
  let air=0,pace=0,posture=0,jumpHeight=0,obstruction=0,grip=0
  let yawAtReset=0,fitDistance=0,fitShift=0,extraFov=0,filmShift=0,filmRise=0
  let rig,tipRoot,tailTip,markers=[]
  let basis=0,inputAngle=0,stick=false,inputAge=0,manualTime=0
  let approach=null,catchYaw=0,dropYaw=null,swimYaw=null,readingYaw=null,tracking=false,fall=0,preview=0
  let rest=null,chosenView=false,resume=null

  function reset(p,angle=0,showIntro=false){
    basis=yawAtReset=angle
    inputAge=manualTime=fall=preview=0
    stick=tracking=false
    approach=dropYaw=swimYaw=readingYaw=null
    rest=resume=null
    chosenView=false
    yaw=targetYaw=showIntro?opening+6*rad*(1-smoothstep(camera.aspect,.6,1.21)):angle
    aside=yawSpeed=pitchSpeed=sideSpeed=focusDistance=lensBoost=liftTilt=liftSpeed=0;view=yaw
    pitch=targetPitch=defaultPitch
    scale=targetZoom=1
    intro=showIntro?1:0
    arrival=ledgeView=0
    jumpHeight=p.y
    last.copy(p)
    velocity.set(0,0,0)
    filmRise=filmShift=extraFov=fitDistance=fitShift=air=pace=posture=obstruction=grip=photoMix=closeMix=0
    leaving=photo=close=automatic=manual=ending=false
    first=initialized=true
  }
  function dismiss(){
    leaving=true
    automatic=false
  }
  function drag(dx,dy){
    if(!dx&&!dy)return
    lookCount++
    dismiss()
    chosenView=true
    if(aside||rest?.pan){
      yaw=targetYaw=view
      aside=sideSpeed=0
      if(rest){rest.pan=rest.speed=0;rest.angle=null}
    }
    manual=true
    manualTime=.92
    const width=clamp(camera.aspect,.51,2.15)
    targetYaw-=dx*PI/clamp(width*402,318,730)
    targetPitch=clamp(targetPitch+dy*.00286,photo?-.244:-.12,1.24)
  }
  function zoom(multiplier){
    if(!(multiplier>0)||multiplier===1)return
    lookCount++
    chosenView=true
    if(rest)rest.speed=0
    targetZoom=clamp(targetZoom*multiplier,photo?.52:.61,photo?2.12:1.49)
  }
  function face(angle){
    if(!Number.isFinite(angle))return
    dismiss()
    chosenView=true
    if(rest)rest.exiting=true
    manual=false
    manualTime=.74
    targetYaw=angle
  }
  function setPhoto(on){
    if(!!on===photo)return
    if(on){
      chosenView=true
      if(rest)rest.exiting=true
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
    stick=false
    manualTime=on?0:.53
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
  // A held direction keeps its world heading as the lens turns.
  // A sustained D press therefore sends the cat along a straight path.
  // Taking a fresh direction or dragging the camera deliberately reframes it.
  function steer(right,forward,dt){
    const a=atan2(-right,forward)
    if(approach!==null){
      // The same key that took us to the lip must not count as a fresh
      // push away, even if we came in backwards relative to the lens.
      const active=hypot(right,forward)>.055
      if(!stick||!active||abs(wrap(a-inputAngle))>.66)basis=approach
      stick=active
      if(stick)inputAngle=a
      return basis
    }
    if(hypot(right,forward)<=.055){
      stick=false
      return view
    }
    const newHeading=abs(wrap(a-inputAngle))>.66
    if(!stick||newHeading||manualTime>0){
      // A wall can push the lens over one shoulder. Preserve the chosen
      // direction through that detour, so W still walks down the aisle.
      // A deliberate drag already folds the shoulder offset into yaw.
      basis=intro&&!leaving?yawAtReset:yaw
      inputAge=0
    }
    inputAngle=a
    stick=true
    inputAge+=dt||0
    return basis
  }

  // Evaluate the two three-quarter views once per catch. Stay on the
  // chosen side throughout the hang, even as the shoulders clear the lip.
  function sideView(p,angle,dropDistance=null){
    let best=angle,cost=Infinity
    // During a drop, judge the camera choices at the foot of the wall.
    // A clear view above the lip may run straight into a lower step.
    const drop=dropDistance!==null
    const x=p.x-(dropDistance??0)*sin(angle),z=p.z-(dropDistance??0)*cos(angle)
    const y=drop?terrain.floor(x,z,p.y,.1):p.y
    const radius=body*((drop?6.38:5.52)+.82*(1-smoothstep(camera.aspect,.55,1.18)))
    const offsets=drop?[1.52,-1.52,1.24,-1.24,.82,-.82,0]:[1.311,-1.311,.946,-.946,0]
    torso.set(x,y+.97*body,z)
    for(const offset of offsets){
      const a=angle+offset
      probe.set(x-radius*sin(a),y+body*(drop?3.1:1.39),z-radius*cos(a))
      const top=y+5.42*body
      const score=arm(torso,probe,top)*3+cushion(torso,probe,top)
        +.235*(offsets[0]-abs(offset))+(drop?.39:.086)*abs(wrap(yaw-a))
      if(score<cost){best=a;cost=score}
    }
    return best
  }

  function waterView(p,bank){
    const preferred=bank+clamp(wrap(view-bank),-1.63,1.63)
    // A shallow ladder projects into the pool. Choose the open side
    // before the turn instead of lifting the lens over the rail.
    torso.set(p.x,p.y+.77*body,p.z)
    let best=preferred,cost=Infinity
    for(const a of [preferred,bank,bank-.68,bank+.68,bank-1.44,bank+1.44,bank+PI]){
      probe.set(p.x-2.52*sin(a),p.y+.896,p.z-2.52*cos(a))
      const hit=arm(torso,probe,p.y+1.91)
      const score=2.78*hit+.38*abs(wrap(a-preferred))+.12*abs(wrap(a-view))
      if(score<cost){best=a;cost=score}
      if(!hit&&a===preferred)break
    }
    return best
  }

  function lens(fov,focus,aperture){
    camera.fov=fov
    camera.position.copy(eye)
    camera.up.set(0,1,0)
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    if((filmShift||filmRise)&&!ending){
      camera.projectionMatrix.elements[9]-=filmRise
      camera.projectionMatrix.elements[8]+=filmShift/(camera.aspect*tan(fov*rad*.5))
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    camera.updateMatrixWorld(true)
    optics.focus=max(.12,focus)
    optics.aperture=aperture
    return optics
  }

  // Integrate the change in angular speed over this frame. The previous
  // velocity is kept on a turn or reversal, even across the ±π seam.
  function followBearing(dt,motion,tracking,rate,limit){
    const delta=wrap(targetYaw-yaw)
    if(!motion){yawSpeed=0;yaw=targetYaw;return}
    if(manual){
      const speed=13.45-7.45*smoothstep(obstruction,.05,.52)
      const response=41,k=exp(-response*dt)
      const aim=clamp(delta,-2*speed/response,2*speed/response)
      const gap=aim*response-yawSpeed
      const turn=aim-(aim+gap*dt)*k
      yaw=wrap(yaw+clamp(turn,-speed*dt,speed*dt))
      yawSpeed=clamp((yawSpeed+gap*response*dt)*k,-speed,speed)
      return
    }
    const response=tracking?max(18.8,rate*3.43):32
    const wanted=limit*Math.tanh(delta*rate/limit)
    const change=(wanted-yawSpeed)*(1-exp(-response*dt))
    yaw=wrap(yaw+wanted*dt-change/response)
    yawSpeed+=change
  }
  function finale(p,time,motion){
    ending=true
    // Keep tree silhouettes and the last light in the frame. Compose
    // for the entire group, backing up as the screen gets narrower.
    const aspect=camera.aspect
    const settle=motion?smoothstep(time,.31,5.39):1
    const narrow=1-smoothstep(aspect,.57,1.3)
    const fov=37+12*narrow+3*(1-settle)
    const d=body*max(6.76,(3.99-.56*narrow)/(tan(fov*.5*rad)*aspect)+.36)
    const rise=max(0,d-6.76*body)
    const h=body*lerp(3.44,1.53,settle)+rise*(.26+.034*narrow)
    const angle=lerp(.207,.425+.162*narrow,settle)
    aim.set(p.x-.62*body,p.y+body*lerp(1.01,.77,settle),p.z+1.13*body)
    eye.set(aim.x+sin(angle)*d,p.y+h,aim.z-cos(angle)*d)
    view=yaw=atan2(aim.x-eye.x,aim.z-eye.z)
    return lens(fov,eye.distanceTo(aim),1.91)
  }

  // Lift the boom while shortening it. A pure dolly would put the lens
  // inside Hummer when he backs up against a wall. Keeping the pivot and
  // eye on the same bearing also leaves steering stable in a tight corner.
  function arm(origin,to,top){
    const x=origin.x,z=origin.z,y=origin.y
    const dx=to.x-x||1e-9,dz=to.z-z||1e-9,dy=to.y-y
    const ax=min(x,to.x)-clearance,bx=max(x,to.x)+clearance
    const az=min(z,to.z)-clearance,bz=max(z,to.z)+clearance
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
    for(const box of terrain.region?.(ax,az,bx,bz)??terrain.solids){
      if(box.h+clearance<min(y,to.y)||box.right<ax||box.left>bx||box.back<az||box.front>bz)continue
      const l=(box.left-clearance-x)/dx,r=(box.right+clearance-x)/dx
      const a=(box.front-clearance-z)/dz,b=(box.back+clearance-z)/dz
      const near=max(0,min(l,r),min(a,b)),far=min(1,max(l,r),max(a,b))
      if(near<=far)lift(near,far,box.h+clearance)
    }
    // The sloping lawn and amphitheatre steps use a height field.
    const n=max(1,Math.ceil(hypot(dx,dz)/.107))
    for(let i=1;i<=n;i++){
      const t=i/n
      // A riser can begin anywhere between the previous sample and
      // this one. Reserve the whole interval at the higher elevation.
      lift((i-1)/n,t,terrain.base(x+dx*t,z+dz*t)+.128)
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
      const pad=.129+min(.63,.375*reach*s)
      const y=lerp(origin.y,to.y,s)
      for(const b of terrain.near(x,z)){
        if(b.h+.16<=y)continue
        const separation=max(b.left-origin.x,origin.x-b.right,b.front-origin.z,origin.z-b.back)
        const end=max(b.left-to.x,to.x-b.right,b.front-to.z,to.z-b.back)
        const broad=max(b.right-b.left,b.back-b.front)>3.9
        if(broad&&end>=separation&&separation>=clearance)continue
        const approach=broad&&end>clearance?smoothstep((separation-end)/(separation-clearance),0,.8):1
        const d=max(0,b.left-x,x-b.right,b.front-z,z-b.back)
        if(d>pad)continue
        const a=s*(top-origin.y)
        const limit=max(s,a/(a+b.h+.16-y))
        // Running parallel to a lamp leaves room for the eye beside it.
        // Reserve the full margin when the boom begins to swing across it.
        let nearby=1
        if(max(b.back-b.front,b.right-b.left)<.52&&b.h>origin.y+1.35){
          const side=abs((b.x-origin.x)*dz-(b.z-origin.z)*dx)
          const gap=(side-.5*((b.right-b.left)*abs(dz)+(b.back-b.front)*abs(dx)))/(reach||1)
          nearby=1-.511*smoothstep(gap,.105,.171)*(1-smoothstep(abs(yawSpeed),.03,.67))
        }
        amount=max(amount,min(nearby,approach*(1-limit)*(1-smoothstep(d,.115,pad))))
      }
    }
    return amount
  }
  // Backed against a façade, a short boom alone would look vertically
  // down at the cat. Find the nearest clear side of the wall instead.
  // Preserve the chosen shoulder until we are clear of the obstruction.
  function wallView(p,d,elevation,enabled,step){
    let offset=0
    if(enabled&&terrain.near(p.x,p.z).some(b=>b.h>p.y+1.7&&max(b.right-b.left,b.back-b.front)>1.16)){
      const reach=d*cos(elevation),height=frameCenter.y+d*sin(elevation),top=max(height,p.y+1.91)
      function blocked(angle){
        probe.set(frameCenter.x-reach*sin(angle),height,frameCenter.z-reach*cos(angle))
        return arm(torso,probe,top)
      }
      const direct=blocked(yaw)
      if(direct>.39){
        let score=direct*1.65
        for(const sign of [1,-1]){
          for(let i=1;i<=8;i++){
            const a=sign*i*.222,hit=blocked(yaw+a)
            const cost=hit*1.65+abs(a)*.277+abs(a-aside)*.142
            if(cost<score){score=cost;offset=a}
            if(hit<.035)break
          }
        }
      }
    }
    if(first)aside=offset
    else{
      const speed=clamp((offset-aside)*5.2,-2.2,2.2)
      const change=(speed-sideSpeed)*(1-exp(-17*step))
      aside+=speed*step-change/17
      sideSpeed+=change
    }
    if(abs(aside)<.001&&abs(sideSpeed)<.01)aside=sideSpeed=0
    view=wrap(yaw+aside)
    right.set(-cos(view),0,sin(view))
  }
  // Choose one side for the entire pause. Test the arc of the boom,
  // including the wider return trip, before committing to that side.
  function restArc(p,heading,greeting,narrow){
    const relative=wrap(view-heading)
    const sweep=greeting?.69-.29*narrow:min(1.71,2.16-abs(relative))
    if(sweep<.085||obstruction>.06||abs(aside)>.02)return 0
    let side=relative>.01?1:-1
    // On a path with two good profiles, take the side opposite the
    // nearest pedestrian lane. Never chase a passer-by during a pose.
    if(!greeting&&abs(relative)<.18&&world.listeners){
      let nearest=21
      for(const walker of world.listeners){
        const x=walker.x-p.x,z=walker.z-p.z
        const lane=x*cos(view)-z*sin(view),distance=hypot(x,z)
        if(abs(lane)<.17||abs(lane)>2.85||distance>=nearest)continue
        side=lane>0?1:-1
        nearest=distance
      }
    }
    let best=0
    const n=Math.ceil(sweep/.14),reach=body*(6.82+.82*narrow)
    for(const sign of [side,-side]){
      if(sign!==side&&abs(relative)>.27)break
      for(let i=1;i<=n;i++){
        const arc=sign*sweep*i/n,a=view+arc
        probe.set(p.x-reach*sin(a),p.y+body*1.16,p.z-reach*cos(a))
        if(arm(torso,probe,p.y+1.96)>.015||cushion(torso,probe,p.y+1.96)>.084)break
        if(abs(arc)>abs(best))best=arc
      }
      if(abs(best)>.96*sweep)break
    }
    return best
  }
  // A resting pose is a temporary composition over the gameplay bearing.
  // A new movement uses the same world direction as before the pause.
  // A deliberate drag instead adopts the visible angle, just as at a wall.
  function settle(p,heading,state,step,stopped,narrow){
    const action=state.action
    const pose=action==='sit'||action==='groom'||action==='loaf'||action==='nap'
    const greeting=state.greeting||(rest?.greeting&&action===rest.action)
    if(state.moving)chosenView=false
    const ready=stopped&&!photo&&state.motion!==false
    if(!rest){
      if(!ready||(!pose&&!greeting)||chosenView||manual||manualTime||targetZoom!==1||photoMix>.01)return
      let friend=state.reading
      if(greeting&&!friend)friend=cats.find(c=>hypot(c.x-p.x,c.z-p.z)<4.1)
      // Watch both sides of the exchange when Hummer sits for a photo.
      // Stay behind him if the player is already looking at the group.
      let arc=state.reading?0:restArc(p,heading,greeting,narrow)
      if(state.perch){
        // Keep the lip in profile. Use only the clear part of the ordinary
        // rest arc, without orbiting farther than the open side of the bench.
        const turn=wrap(heading+state.perch.angle-state.perch.side*1.43-view)
        arc=turn*arc>0?clamp(turn,-abs(arc),abs(arc)):0
      }
      if(!friend&&action==='sit'&&world.listeners)for(const person of world.listeners){
        if(!person.gathering?.available||person.attention<.32||hypot(p.x-person.x,p.z-person.z)>5.75)continue
        const {x,z}=person.gathering
        const a=wrap(atan2(x-p.x,z-p.z)-view)
        if(abs(a)>.86)continue
        friend=person.gathering
        arc=a-(a<0?-1:1)*(.47-.357*narrow)
        break
      }
      // An interrupted arrival already has a close view. Cross-fade
      // directly into the pose without widening twice.
      const age=intro>.92&&!arc?1.13:0
      rest={action,friend,greeting,arc,edge:0,rise:0,pan:0,mix:0,low:0,age,exit:0,speed:0,exiting:false}
    }
    const r=rest
    r.pose=pose
    r.edge=lerp(r.edge,state.perch?1:0,1-exp(-5.7*step))
    if(pose)r.greeting=false
    const reply=r.greeting&&!action&&r.age<1.94
    if(state.motion===false){rest=null;return}
    if(!ready||(!pose&&!greeting&&!reply))r.exiting=true
    if(r.exiting){
      if(!r.exit)r.strength=r.mix
      r.exit+=step
      r.mix=r.strength*(1-smoothstep(r.exit,0,.71))
      // Steer straight to the requested direction. Simply subtracting
      // the old profile arc while yaw follows a new key can add the two
      // turns together and carry the lens the long way around the cat.
      if(!manual&&(r.pan||state.moving)){
        const heading=state.moving&&stick?basis+inputAngle:targetYaw+aside
        const goal=heading+wrap(yaw+aside-heading)*smoothstep(r.exit,1.27,1.96)
        const delta=wrap(goal-view)
        const speed=2.36*Math.tanh(delta*2.23)
        const change=(speed-r.speed)*(1-exp(-10*step))
        r.speed+=change
        r.angle=view+speed*step-change/10
        if(abs(r.pan)<.002&&abs(r.speed)<.02&&abs(yawSpeed)<.02)r.pan=0
      }
      if(!r.pan&&!r.mix)rest=null
      return
    }
    r.age+=step
    if(chosenView)return
    const angle=r.arc*smoothstep(r.age,.06,r.greeting?1.13:.56+1.23*abs(r.arc))
    r.speed=step?(angle-r.pan)/step:0
    r.pan=angle
    r.mix=smoothstep(r.age,0,r.greeting?.89:1.13)
    r.low=lerp(r.low,action==='nap'?1:action==='loaf'?.65:0,1-exp(-4.8*step))
  }
  function protect(p,dt,motion,fov,state,tailward){
    const start=eye.distanceTo(aim)
    // Timber canopies and the Atrium bridge do not block the walkable
    // ground under them. Keep the lens under those roofs during a jump.
    const atCourt=abs(p.x-food.x+2.95*PLAN)<4.85*PLAN+3&&abs(p.z-food.z)<13.8*PLAN+3
    const atBridge=abs(p.x+7*PLAN)<5.8*PLAN&&abs(p.z-89*PLAN)<11*PLAN
    // Clear the underside before the boom enters either mouth of the
    // passage. A high, zoomed-out view needs room to descend during a sprint.
    const toAC02=max(abs(p.x-17*PLAN)-7.5*PLAN,abs(p.z-38.5*PLAN)-3.445)
    const roof=terrain.indoor?5.96:toAC02<11?4.13+5.3*smoothstep(toAC02,3.6,11):
      atCourt?food.eaves-.46:atBridge?7.32:Infinity
    eye.y=min(eye.y,max(roof,torso.y+.18))
    const top=max(eye.y,min(roof,p.y+clamp(1.04+.34*start,1.6,2.79)))
    const hard=arm(torso,eye,top)
    let soft=max(hard,cushion(torso,eye,top))
    // Look a fraction of a stride ahead to anticipate a wall or post
    // sliding in from the side, without putting lag into movement input.
    if(motion&&(velocity.lengthSq()>.08||abs(yawSpeed)>.3)&&hard<.98){
      // A sprint turn can sweep a pole across the sightline between two
      // frames. Predict both the travel and the rotation of the boom.
      const dx=eye.x-torso.x,dz=eye.z-torso.z,remaining=wrap(targetYaw-yaw)
      for(let i=1;i<=5;i++){
        const t=i*.041
        // Never extrapolate past the intended heading into the opposite wall.
        const a=manual?yawSpeed*t:clamp(yawSpeed*t,min(0,remaining),max(0,remaining))+sideSpeed*t
        future.copy(torso).addScaledVector(velocity,t)
        if(terrain.sight(torso,future,.124,.112)<1)break
        probe.set(future.x+dx*cos(a)+dz*sin(a),eye.y,future.z+dz*cos(a)-dx*sin(a))
        soft=max(soft,(1-.017*i*i)*arm(future,probe,top))
        if(i===3)soft=max(soft,.87*cushion(future,probe,top))
      }
    }
    // In a failed catch the back wall can rise through the boom in
    // three frames. Test the falling arc before the hind feet land.
    if(state.jump?.vy<-.5&&state.floor<p.y){
      const drop=min(p.y-state.floor,.13*(-state.jump.vy)+.138)
      future.copy(torso);future.y-=drop
      probe.copy(eye);probe.y-=drop
      soft=max(soft,.91*cushion(future,probe,top-drop))
    }
    // An abrupt reversal beside a post can carry the waist around its
    // far corner before the camera turns. Test the next few steps on
    // both sides of the pole, including the turn of the shoulders.
    let hazard=0
    if(motion){
      const length=hypot(eye.x-torso.x,eye.z-torso.z)||1
      const swinging=smoothstep(abs(yawSpeed)+2.1*abs(state.turn||0),.04,1.15)
      for(const b of terrain.near(torso.x,torso.z)){
        if(b.h<p.y+1.65||max(b.back-b.front,b.right-b.left)>1.15)continue
        const bx=b.x-p.x,bz=b.z-p.z
        const radius=hypot(b.right-b.left,b.back-b.front)*.5+.13
        for(let i=0;i<=3;i++){
          const t=i*.047,dx=bx-velocity.x*t,dz=bz-velocity.z*t
          const gap=hypot(dx,dz)-radius
          const along=(dx*(eye.x-torso.x)+dz*(eye.z-torso.z))/length
          const lateral=abs(dx*(eye.z-torso.z)-dz*(eye.x-torso.x))/length
          const margin=smoothstep(along,-.76,-.08)*(1-smoothstep(lateral,radius+.08,radius+.64))
          const danger=(1-smoothstep(radius,.34,.54))*(1-smoothstep(gap,.296,.763))
          hazard=max(hazard,margin*danger)
          const retract=.265+(.515+.191*danger)*swinging
          soft=max(soft,margin*clamp(1-(gap-.27)/length,0,retract)-.005*i*i)
        }
      }
    }
    const response=1-exp(-(soft>obstruction?16.5+19.7*hazard:5.2)*dt)
    const damped=lerp(obstruction,soft,response)
    obstruction=first?soft:max(hard,obstruction+clamp(damped-obstruction,-1.48*dt,(manual?3.97-.83*hazard:2.84)*dt))
    if(obstruction<.0005)obstruction=0
    const y=lerp(eye.y,top,obstruction)
    eye.lerp(torso,obstruction);eye.y=y
    aim.lerp(torso,obstruction)
    aim.y-=body*(.14+1.22*tailward)*pace*smoothstep(obstruction,0,.42)
    const ratio=clamp(start/max(.35,eye.distanceTo(aim)),1,1.39)
    const boost=min(17,.84*(2*atan(tan(fov*.5*rad)*ratio)/rad-fov))
    lensBoost=first?boost:lerp(lensBoost,boost,1-exp(-8.2*dt))
    return min(79,fov+lensBoost)
  }

  // On a phone the tail can sweep almost an entire frame as it passes
  // close to the lens. The joints give us a cheap conservative fit. Each
  // joint sets an interval of safe horizontal offsets at the current
  // depth. Back away only when those intervals no longer intersect.
  function compose(cat,center,distance,shift,fov,tilt,step,playing=false){
    if(cat!==rig){
      rig=cat
      markers=[]
      for(const b of cat.root.children[0]?.skeleton?.bones||[]){
        const r=body*(b.name==='Head'?.379:b.name==='Paw'?.131:b.name==='Spine'?.352:
          b.name.startsWith('Tail ')?.23:0)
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
    direction.set(sin(view)*cos(tilt),-sin(tilt),cos(view)*cos(tilt))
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
    const next=playing?clamp(shift,low,high):lerp(shift,(low+high)*.5,.57)
    fitShift=clamp(lerp(fitShift,next,1-exp(-12*step)),low,high)
  }

  function frame(t,dt,cat,state={},endingTime=-1){
    const root=cat.root,p=root.position
    const motion=state.motion!==false
    if(!initialized)reset(p)
    if(endingTime>=0)return finale(p,endingTime,motion)
    if(ending){
      // Leave the group at the same bearing. Ease back to the usual
      // distance, without delaying the first step or a manual orbit.
      const shot=motion?{eye:eye.clone(),aim:aim.clone(),fov:camera.fov,time:0}:null
      reset(p,view)
      resume=shot
      chosenView=true
    }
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
    if(intro)arrival+=step
    if(leaving)intro=max(0,intro-(motion?step/.64:1))
    const shot=smoothstep(intro,0,1)
    const hello=shot*(1-smoothstep(arrival,1.08,3.16))
    const narrow=1-smoothstep(camera.aspect,.55,1.18)
    const lastView=view
    const phase=state.jump?.phase
    const swimming=!!state.swimPhase,wet=state.swim||0
    const onWall=!!state.gripping&&phase!=='land'
    const caught=onWall&&phase!=='slip'&&(phase!=='reach'||state.jump?.grip)
    const dropping=phase==='fall'||phase==='slip'
    manualTime=max(0,manualTime-step)
    tracking=false
    if(onWall&&approach===null){
      // Ledges are axis-aligned. A diagonal reach straightens into the
      // lip, and the backwards key must still push off along this normal.
      approach=state.jump?.wallYaw??root.rotation.y
      catchYaw=sideView(p,approach)
    }
    if(phase==='slip'&&dropYaw===null)dropYaw=sideView(p,approach,state.jump.dropDistance)
    if(!dropping&&(phase!=='land'||state.moving))dropYaw=null
    if(!swimming){
      if(!moving||state.moving||jumping)swimYaw=null
    }else if(swimYaw===null){
      // Keep the deck and the paddling paws in the same shot without
      // following each change in heading during the turn back to shore.
      swimYaw=waterView(p,state.swimHeading)
      if(first&&motion)yaw=swimYaw
    }
    if(!state.reading)readingYaw=null
    if(automatic){
      targetYaw=root.rotation.y-PI+(close?.118:.55-.22*narrow)
    }else if(!photo&&motion&&!manualTime){
      if(state.reading&&!manual){
        // Leave Footnote in view after a corner catch. Stay on the same
        // side as the hanging shot until the player moves or looks away.
        if(readingYaw===null){
          const a=atan2(state.reading.x-p.x,state.reading.z-p.z)
          readingYaw=a+(.55-.2*narrow)*(wrap(yaw-a)<0?-1:1)
        }
        targetYaw=readingYaw
        tracking=true
      }else if(swimYaw!==null){
        targetYaw=swimYaw
        tracking=true
      }else if(state.seat){
        // A side-on landing reads best from the open edge of the seat,
        // just off the direction of travel, clear of the back and arms.
        const front=atan2(-state.seat.nx,-state.seat.nz)
        targetYaw=front+.32*wrap((state.jump?.landingYaw??root.rotation.y)-front)
        tracking=true
      }else if(dropYaw!==null){
        targetYaw=dropYaw
        tracking=true
      }else if(caught){
        targetYaw=catchYaw
        tracking=true
      }else if(!onWall&&(moving||jumping||approach!==null)){
        const heading=stick?basis+inputAngle:root.rotation.y
        // Lead the shoulders a little. During a reversal this keeps the
        // lens on the same side of the arc as the cat, across ±π as well.
        targetYaw=approach??(intro>0||!state.turn?heading:
          root.rotation.y+clamp(wrap(heading-root.rotation.y),-.48,.48))
        tracking=true
      }
      if(tracking)manual=false
    }
    if(!onWall)approach=null
    const ramp=stick?smoothstep(inputAge,0,.136):1
    const rate=swimming?3.44:caught?10.3:(5.53+speed*1.72)*(.62+.38*ramp)
    const limit=swimming?1.55:tracking?(caught?4.18:2.24+.57*ramp+speed*.49):automatic?4.91:5.42
    followBearing(step,motion,tracking,tracking?rate:10.2,limit)
    if(motion&&manual){
      const response=32,k=exp(-response*step),delta=targetPitch-pitch,gap=delta*response-pitchSpeed
      pitch+=clamp(delta-(delta+gap*step)*k,-4*step,4*step)
      pitchSpeed=clamp((pitchSpeed+gap*response*step)*k,-4,4)
    }else{
      pitch=lerp(pitch,targetPitch,motion?ease(9.1):1)
      pitchSpeed=0
    }
    scale=lerp(scale,targetZoom,ease(18))
    photoMix=lerp(photoMix,photo?1:0,motion?ease(7.6):1)
    closeMix=lerp(closeMix,close?1:0,motion?ease(9.5):1)
    air=lerp(air,jumping&&motion?1:0,ease(jumping?10:6))
    grip=lerp(grip,caught&&motion?1:0,ease(caught?7.1:5.8))
    fall=lerp(fall,dropping&&motion?1:0,ease(dropping?9:6))
    pace=lerp(pace,motion?speed:0,ease(5.58))
    const low=action==='nap'?1:action==='roll'?.73:action==='stretch'?.41:0
    posture=lerp(posture,low,ease(6.2))
    if(step>0){
      probe.subVectors(p,last);probe.y=0
      probe.multiplyScalar(1/step).clampLength(0,10)
      velocity.lerp(probe,ease(22))
    }
    last.copy(p)
    // Sample the landing plane a short stride ahead. During a miss
    // follow the body all the way down to the ground.
    const landing=jumping&&!onWall&&motion?terrain.floor(p.x+velocity.x*.21,
      p.z+velocity.z*.21,p.y+.34,.13)-p.y:0
    preview=lerp(preview,clamp(landing,-1.75,.34),ease(8.2))
    jumpHeight=clamp(lerp(jumpHeight,p.y,ease(dropping?23:jumping?14:16.5)),p.y-.425,p.y+.16)
    torso.set(p.x,p.y+body*(.97-.414*posture-.21*wet),p.z)
    if(cat.headPoint)cat.headPoint(head)
    else head.copy(torso)
    const ratio=camera.aspect
    let aperture=lerp(lerp(1.61,5.49,shot),5.15+1.27*closeMix,photoMix)
    let fov=51.3+6.54*narrow+3.16*pace+.81*air
    let d=body*(6.73+.74*narrow+1.66*pace+.85*air)
    let elevation=pitch+.027*pace+.079*air+.072*fall-.042*wet
    let lateral=0
    const lead=motion?.041*pace+.041*air:0
    frameCenter.set(p.x+velocity.x*lead,jumpHeight+body*(1.621-.09*narrow-.35*posture
      -.092*fall-.09*(state.land||0)-.39*wet)+.08*preview,p.z+velocity.z*lead)
    if(grip>.0001){
      const a=approach??root.rotation.y
      // Leave room behind the hips for the plume to sweep out as he pulls up.
      const along=body*(.128-.448*narrow)
      frameCenter.x=lerp(frameCenter.x,p.x+along*sin(a),grip)
      frameCenter.y=lerp(frameCenter.y,p.y+body*(.425+.144*narrow),grip)
      frameCenter.z=lerp(frameCenter.z,p.z+along*cos(a),grip)
      d=lerp(d,body*(5.54+.82*narrow),grip)
      elevation=lerp(elevation,.147+.53*(pitch-defaultPitch),grip)
      fov=lerp(fov,43.5+8.4*narrow,grip)
    }
    // Telegraph the library climb before the tall plinth fills the view.
    // The motor retains the incoming bearing. Only the elevation changes.
    let approachShot=0
    if(state.campus&&!manual&&!photo&&!jumping&&!swimming&&!state.reading&&p.y<.26){
      const rx=readingLedge.x-p.x,rz=readingLedge.z-p.z
      const edge=hypot(max(0,abs(rx)-readingLedge.w/2),max(0,abs(rz)-readingLedge.d/2))
      if(edge<7){
        const front=(rx*sin(yaw)+rz*cos(yaw))/max(.01,hypot(rx,rz))
        approachShot=(1-smoothstep(edge,2.1,7))*smoothstep(front,.24,.88)
      }
    }
    ledgeView=lerp(ledgeView,approachShot,motion?ease(jumping?8:5.2):1)
    if(ledgeView>.0001){
      d=lerp(d,body*(14.95+.68*narrow),ledgeView)
      elevation=lerp(elevation,.657+.033*narrow,ledgeView)
      frameCenter.y=lerp(frameCenter.y,p.y+1.35,ledgeView)
      frameCenter.x+=1.13*ledgeView*sin(yaw)
      frameCenter.z+=1.13*ledgeView*cos(yaw)
      fov=lerp(fov,58+5*narrow,ledgeView)
    }
    settle(p,root.rotation.y,state,step,!moving&&!jumping&&!swimming&&!onWall&&!state.seat,narrow)
    if(rest){
      const {mix,low,greeting,friend}=rest
      const portrait=friend?.portrait
      // Leave the friends below the score on a short portrait screen.
      const headroom=portrait?narrow*(1-smoothstep(globalThis.innerHeight??800,545,808)):0
      const pair=greeting||!!friend
      d=lerp(d,body*((portrait?5.83+1.22*headroom:pair?5.38:3.54)+.84*narrow-.29*low),mix)
      // See a strip of ground behind a sleeping cat so a passer-by's
      // shoes stay visually separate from his back.
      elevation=lerp(elevation,pitch-defaultPitch+(portrait?.077-.106*headroom:.126)+.136*low+(pair?0:.155)*low**4,mix)
      fov=lerp(fov,(portrait?50.8:pair?45.5:48.4)+9.4*narrow,mix)
      frameCenter.y=lerp(frameCenter.y,p.y+body*((portrait?1.094+.244*headroom:.857)-.376*low),mix)
      if(rest.edge){
        // A relaxed wrist hangs a paw length below the seat. Leave room
        // below it, then rise with the shoulders as he stands and turns.
        const drape=mix*rest.edge
        rest.rise=lerp(rest.rise,smoothstep((head.y-p.y)/body,.83,1.14),ease(7.9))
        frameCenter.y-=body*drape*(.34-.395*rest.rise)
        elevation-=.119*drape
        d+=body*.74*drape
      }
      aperture=lerp(aperture,portrait?.73:pair?1.85:3.82,mix)
    }
    if(shot>.0001){
      const introFov=41+10.25*narrow
      const introDist=body*max(4.48,1.986/(max(.3,ratio)*tan(.5*introFov*rad)))
      fov=lerp(fov,introFov,shot)
      d=lerp(d,introDist,shot)
      elevation=lerp(elevation,-.0129,shot)
      // Keep the front paws above the move strip, even in landscape
      // where it takes up a larger fraction of a phone's short edge.
      const small=1-smoothstep(globalThis.innerHeight??720,340,650)
      frameCenter.y=lerp(frameCenter.y,p.y+body*(1.079-.034*narrow-.168*small),shot)
      lateral=lerp(lateral,body*(-.197+.516*(1-smoothstep(ratio,.83,1.58))),shot)
      // Open on his gaze, then widen to reveal the way to Chai. Player
      // input interrupts this one-shot without a cut or a change of axis.
      fov=lerp(fov,26.5+6.2*narrow,hello)
      d=lerp(d,body*max(2.62,.905/(max(.26,ratio)*.561)),hello)
      target.copy(head)
      target.y+=body*(.008+.005*narrow)
      frameCenter.lerp(target,hello)
      elevation=lerp(elevation,.021,hello)
      lateral=lerp(lateral,.09*body*(1-narrow),hello)
    }
    wallView(p,d/scale**.65,elevation,motion&&speed<.45&&!manual&&!manualTime&&!state.jump&&!jumping&&!swimming&&!state.seat&&!shot&&photoMix<=.0001,step)
    if(rest){
      if(rest.angle!=null)rest.pan=wrap(rest.angle-view)*(1-smoothstep(rest.exit,2.03,2.85))
      view=wrap(view+rest.pan)
      right.set(-cos(view),0,sin(view))
      const friend=rest.friend
      if(friend){
        const x=friend.x-p.x,z=friend.z-p.z
        const across=x*right.x+z*right.z,depth=x*sin(view)+z*cos(view)
        const room=d*tan(fov*rad*.5)*ratio*.48
        lateral+=rest.mix*clamp(across*d/(2*d+max(0,depth)),-room,room)
      }
    }
    if(ratio<1.25&&shot<.0001&&photoMix<=.0001){
      compose(cat,frameCenter,d,lateral,fov,elevation,step,true)
      d=fitDistance
      lateral=fitShift
    }else if(photoMix>.0001){
      const profile=abs(sin(view-root.rotation.y))
      const width=2.282+1.93*profile
      const full=body*max(3.25,width/max(.3,ratio))
      const fullFov=36.2+10*narrow,faceFov=26.1+6*narrow
      const fullDist=full/(2*tan(fullFov*.5*rad))
      const faceDist=body*max(1.125,.96/max(.3,ratio))/(2*tan(faceFov*.5*rad))
      target.set(p.x,p.y+body*(.965-.354*posture),p.z)
      const shift=body*(.407*sin(root.rotation.y-view)+.163*narrow)
      compose(cat,target,fullDist,shift,fullFov,elevation,step)
      fov=lerp(fov,lerp(fullFov,faceFov,closeMix),photoMix)
      d=lerp(d,lerp(fitDistance,faceDist,closeMix),photoMix)
      target.lerp(head,closeMix)
      target.y+=closeMix*.048*body
      frameCenter.lerp(target,photoMix)
      lateral=lerp(lateral,fitShift*(1-closeMix),photoMix)
    }
    d/=scale**.65
    fov=clamp(fov/scale**.35,18,76)
    aim.copy(frameCenter).addScaledVector(right,lateral)
    eye.set(-sin(view)*cos(elevation),sin(elevation),-cos(view)*cos(elevation))
      .multiplyScalar(d).add(aim)
    if(motion&&(manual||rest?.exiting)&&abs(wrap(view-lastView))>.0001){
      const arc=wrap(view-lastView),reach=d*cos(elevation)
      const top=max(eye.y,p.y+clamp(1.04+.34*d,1.6,2.79))
      const allowed=obstruction+(manual?3.38:1.67)*step
      if(arm(torso,eye,top)>allowed){
        // A turn in a narrow lane can carry the hips sideways faster
        // than the arm retracts. Give the eye a little room to yield.
        // Manual drags must always keep their chosen direction.
        let left=manual||!state.moving?0:-1.71*step/abs(arc),rightEdge=1
        for(let i=0;i<8;i++){
          const t=(left+rightEdge)*.5,angle=lastView+arc*t
          probe.set(aim.x-reach*sin(angle),eye.y,aim.z-reach*cos(angle))
          if(arm(torso,probe,top)>allowed)rightEdge=t
          else left=t
        }
        view=wrap(lastView+arc*left)
        if(manual)yaw=view
        else rest.pan=wrap(view-yaw-aside)
        right.set(-cos(view),0,sin(view))
        eye.set(aim.x-reach*sin(view),eye.y,aim.z-reach*cos(view))
      }
    }
    const tailward=max(0,cos(view-root.rotation.y))
    fov=protect(p,step,motion,fov,state,tailward)
    const horizontal=hypot(aim.x-eye.x,aim.z-eye.z)
    const need=atan2(eye.y-aim.y,horizontal)-elevation
    if(motion){
      const desired=clamp((need-liftTilt)*(manual?27:21),-1.9,manual?3.6:2.37)
      const change=(desired-liftSpeed)*(1-exp(-35*step))
      liftTilt+=desired*step-change/35
      liftSpeed+=change
      const lag=.276-.124*tailward
      const low=need-lag
      // Round the lower travel stop so a sudden contraction of the
      // boom does not also cause an instant jump in tilt velocity.
      const band=.127
      const rounded=max(low,liftTilt)+max(0,band-abs(low-liftTilt))**2/(4*band)*min(1,60*step)
      liftTilt=first?need:clamp(rounded,low,min(1.53-elevation,need+.224))
      aim.y=eye.y-horizontal*tan(liftTilt+elevation)
    }else{liftTilt=need;liftSpeed=0}
    direction.subVectors(aim,eye).normalize()
    // A lamp or wall may have forced the eye closer after composition.
    // On tall screens widen just enough for the last tail joints to pass,
    // then ease back to the normal lens once the corner is clear.
    if(ratio<.7&&obstruction>0&&markers.length&&shot<.0001&&photoMix<=.0001&&scale<=1){
      let left=Infinity,rightmost=-Infinity
      for(const {b,r} of markers){
        probe.setFromMatrixPosition(b.matrixWorld).sub(eye)
        const dist=max(.1,probe.dot(direction)),x=probe.dot(right)
        left=min(left,(x-r)/dist);rightmost=max(rightmost,(x+r)/dist)
      }
      const composition=clamp((rightmost+left)*.47,-.112,.112)*smoothstep(obstruction,.04,.41)
      filmShift=lerp(filmShift,composition,ease(22))
      const width=max(rightmost-filmShift,filmShift-left)
      const safe=2*atan(width/ratio)/rad-fov
      const ideal=2*atan(width/(.913*ratio))/rad-fov
      extraFov=max(safe,min(extraFov+72*step,max(extraFov*exp(-8*step),ideal)))
    }else{
      filmShift*=exp(-12*step)
      extraFov*=exp(-8*step)
    }
    fov=min(89,fov+extraFov)
    // While turning the plume can trail behind the pelvis by most of a
    // stride. Follow its actual tip with a small vertical film offset.
    let lift=0
    if(obstruction>.015&&pace>.1&&!photo&&motion&&scale<=1){
      if(tipRoot!==root){
        tipRoot=root
        tailTip=null
        for(const joint of root.children[0]?.skeleton?.bones||[]){
          if(joint.name.startsWith('Tail '))tailTip=joint
        }
      }
      if(tailTip){
        tailTip.getWorldPosition(probe).sub(eye)
        const depth=max(.1,probe.dot(direction))
        const down=(depth*direction.y-probe.y)/max(.06,hypot(direction.x,direction.z))
        const edge=down/(depth*tan(.5*fov*rad))
        lift=clamp(edge-.69,0,.43)*smoothstep(obstruction,.015,.165)*smoothstep(pace,.1,.66)
      }
    }
    filmRise=lerp(filmRise,lift,ease(lift>filmRise?24:8))
    const focus=probe.copy(torso).lerp(head,.46+.54*max(hello,closeMix)).sub(eye).dot(direction)
    focusDistance=lerp(focusDistance,focus,ease(14))
    first=false
    if(resume){
      resume.time+=step
      const u=motion?smoothstep(resume.time,0,.82):1
      if(u>=1)resume=null
      else{
        eye.lerp(resume.eye,1-u)
        aim.lerp(resume.aim,1-u)
        return lens(lerp(resume.fov,fov,u),lerp(eye.distanceTo(aim),focusDistance,u),aperture)
      }
    }
    return lens(fov,focusDistance,aperture)
  }
  return {reset,drag,zoom,face,steer,setPhoto,portrait,frame,
    get greeting(){return intro>0&&!leaving&&arrival<1.78},
    get resting(){return !!rest?.pose&&!rest.exiting&&rest.mix>.01},
    get view(){return view},get lookCount(){return lookCount}}
}
