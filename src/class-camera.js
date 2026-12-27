// The lawn is a short +Z lane. Keep the bearing through every jump
// and pose, even when Hummer turns to face a student behind him.
import {Vector3,MathUtils} from 'three'
import {SPRINT} from './physics.js'
const {abs,sin,cos,tan,min,max,exp,PI,atan2}=Math
const {clamp,lerp,smoothstep}=MathUtils

export function createClassCamera({terrain},camera){
  const anchor=new Vector3(),eye=new Vector3()
  const optics={focus:6,aperture:1.22}
  let yaw,turn,tilt,pitch,scale,zoomTo,distance,shift,rise,lift,first,lookCount=0
  let x0,z0,vx=0,vz=0,aspect=0
  function reset(p,bearing=0){
    yaw=turn=bearing
    tilt=pitch=shift=rise=lift=0
    scale=zoomTo=1
    first=true
    vx=vz=0
  }
  reset()
  function drag(dx,dy){
    if(!dx&&!dy)return
    turn-=dx*PI/clamp(camera.aspect*402,318,730)
    pitch=clamp(pitch+dy*.00286,-.35,.5)
    lookCount++
  }
  function face(angle){
    if(Number.isFinite(angle))turn=angle
  }
  function zoom(by){
    if(by>0){zoomTo=clamp(zoomTo*by,.8,1.52);lookCount++}
  }
  function frame(t,dt,cat,state,ending,round){
    const p=cat.root.position,still=state.motion===false
    if(aspect!==camera.aspect){aspect=camera.aspect;first=true}
    const ease=k=>first||still?1:1-exp(-k*min(.08,dt))
    yaw+=atan2(sin(turn-yaw),cos(turn-yaw))*ease(24)
    tilt=lerp(tilt,pitch,ease(24))
    scale=lerp(scale,zoomTo,ease(18))
    const narrow=1-smoothstep(camera.aspect,.51,1.19)
    const fov=51+7*narrow,angle=.47+.105*narrow+tilt
    // A sprint travels most of a body length in the time it takes to
    // open the lens. Anticipate only that part of the jump.
    const fast=!still&&state.jumping&&state.speed>.5
    if(!first&&dt>0){
      vx=lerp(vx,clamp((p.x-x0)/dt,-SPRINT,SPRINT),ease(15))
      vz=lerp(vz,clamp((p.z-z0)/dt,-SPRINT,SPRINT),ease(15))
    }
    x0=p.x;z0=p.z
    const leadX=fast?vx*.155:0,leadZ=fast?vz*.155:0
    const sy=sin(yaw),cy=cos(yaw),sa=sin(angle),ca=cos(angle)
    const v=tan(PI*fov/360),h=v*camera.aspect
    // Stay at ground height through a jump. Keep the view steady when
    // reduced motion disables prediction and automatic reframing.
    const floor=state.jumping?max(p.y-1.91,min(p.y,state.floor??0)):p.y
    anchor.set(p.x,floor+.67,p.z)
    let d=4.05+.98*narrow,x=0,y=.22
    const posed=!first&&!still&&state.action&&!state.moving&&!state.jumping
    if(posed){
      // An expression or held pose should not trigger a swing to
      // the next pair. Manual drag and zoom stay available.
      d=distance
      x=shift
      y=rise
    }else if(!still&&round){
      // A witness's head and shoes should stay in shot until the
      // reaction reads. We can compose both even on a narrow screen.
      let lead,priority=Infinity
      for(const a of round.actors){
        if(!a.clear||a.d>7.8||a.won&&a.since>1.05)continue
        const rank=a.d-(a.want?18:a.won?9:0)
        if(rank<priority){priority=rank;lead=a}
      }
      if(lead){
        const other=round.actors[lead.id^1]
        const pair=other?.clear&&other.d<=7.9
        const dx=(pair?(lead.x+other.x)*.5:lead.x)-p.x-leadX
        const dz=(pair?(lead.z+other.z)*.5:lead.z)-p.z-leadZ
        const lateral=dx*cy-dz*sy,forward=dx*sy+dz*cy
        const weight=1-smoothstep(lead.d,5.8,7.8)
        // Keep Hummer clear of the lower thumb controls in portrait.
        const side=fast?.61:.47
        x=clamp(lateral/(h*d)*.54,-side,side)*weight
        y=lerp(y,clamp((forward*sa+.76*ca)/(v*d)*.61,-.38,.31),weight)
        // Project in the fixed camera basis. Fit each edge separately
        // because the closer person can be a full stride in front.
        for(const a of round.actors){
          if(a!==lead&&(!pair||a!==other))continue
          const X=a.x-p.x-leadX,Z=a.z-p.z-leadZ,R=X*cy-Z*sy,F=X*sy+Z*cy
          const depth=F*ca-2.32*sa
          const width=(abs(R)+.52)/h/(.87+Math.sign(R)*x)-depth
          const top=(F*sa+2.32*ca)/v/(.72+y)-depth
          const bottom=(-F*sa+.67*ca)/v/(.72-y)-F*ca-.67*sa
          d=max(d,lerp(d,max(width,top,bottom),weight))
        }
      }
    }
    d=still?7.7+2.2*narrow:min(d,10.5+6*narrow)
    distance=first?d:lerp(distance,d,ease(d>distance?8:3.5))
    shift=lerp(shift,x,ease(9))
    rise=lerp(rise,y,ease(7))
    optics.focus=distance/scale
    // Lift over a lamp, railing or wall without steering around it.
    function at(up){
      const a=lerp(angle,PI*.499,up),r=optics.focus*cos(a)
      return eye.set(anchor.x-r*sy,anchor.y+optics.focus*sin(a),anchor.z-r*cy)
    }
    let barrier=0
    while(barrier<1&&terrain.sight(anchor,at(barrier),.114,.082)<1)barrier=min(1,barrier+.0625)
    lift=max(barrier,lerp(lift,barrier,ease(4)))
    camera.position.copy(at(lift))
    camera.lookAt(anchor)
    camera.fov=fov
    camera.updateProjectionMatrix()
    // An off-centre projection keeps the controls aligned with the lane.
    camera.projectionMatrix.elements[8]-=shift
    camera.projectionMatrix.elements[9]+=rise
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld(true)
    first=false
    return optics
  }
  return {reset,drag,zoom,face,frame,steer:()=>yaw,
    get view(){return yaw},get lookCount(){return lookCount},
    // The timed round stages its own photo after the bell.
    setPhoto(){},portrait(){}}
}
