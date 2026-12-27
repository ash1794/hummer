// The main and Unity editions share a physical camera setup. The lens and
// standoff are properties of the screen. Nobody crossing the lane, asking
// for a photo or switching poses gets to move them.
import {Vector3,MathUtils} from 'three'
const {sin,cos,min,max,exp,PI,atan2,hypot}=Math
const {clamp,lerp}=MathUtils

export function createClassCamera({terrain},camera){
  const anchor=new Vector3(),eye=new Vector3(),body=new Vector3(),follow=new Vector3()
  const optics={focus:3,aperture:1.22}
  let yaw,turn,tilt,pitch,scale,zoomTo,lift,first,aspect,side=0,lookCount=0
  function reset(p,bearing=0){
    yaw=turn=bearing
    tilt=pitch=lift=side=0
    scale=zoomTo=1
    first=true
  }
  reset()
  function drag(dx,dy){
    if(!dx&&!dy)return
    turn-=dx*PI/clamp(camera.aspect*402,318,730)
    pitch=clamp(pitch+dy*.00286,-.21,.645)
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
    yaw+=atan2(sin(turn-yaw),cos(turn-yaw))*ease(21)
    tilt=lerp(tilt,pitch,ease(13))
    scale=lerp(scale,zoomTo,ease(9))
    const wide=clamp((aspect-.55)/.69,0,1)
    const fov=70+6*wide, angle=(15-25*wide)*PI/180+tilt*(tilt<0?.35:1)
    const sy=sin(yaw),cy=cos(yaw)
    const floor=state.jumping?max(p.y-1.91,min(p.y,state.floor??0)):p.y
    const close=max(0,1-1/scale)
    const height=1.10+.74*wide-2.13*close
    const lead=.47-.26*wide
    // Settle the lateral bias while walking. A new request at rest must
    // never swing the shot away from the student reacting to Hummer.
    if(first||state.moving){
      const target=round?.lead
      const x=(target?.x??p.x)-p.x,z=(target?.z??p.z)-p.z
      const weight=.22*clamp((8-hypot(x,z))/3,0,1)
      side=still?0:clamp(x*cy-z*sy,-2.1,2.1)*weight
    }
    body.set(p.x,p.y+.67,p.z)
    follow.set(p.x+lead*sy+side*cy,floor+height+(still?0:(.09+close)*(p.y-floor)),p.z+lead*cy-side*sy)
    anchor.lerp(follow,ease(13))
    optics.focus=(3.97-1.17*wide)/scale
    // Only an obstruction can raise the boom. Clear the cat as well as
    // the optical centre when the view is shifted toward a student.
    function at(up){
      const a=lerp(angle,PI*.499,up),r=optics.focus*cos(a)
      return eye.set(anchor.x-r*sy,anchor.y+optics.focus*sin(a),anchor.z-r*cy)
    }
    function clear(up){
      const end=at(up)
      return terrain.sight(anchor,end,.114,.082)>=1&&terrain.sight(body,end,.114,.082)>=1
    }
    let barrier=0
    while(barrier<1&&!clear(barrier))barrier=min(1,barrier+.0625)
    lift=max(barrier,lerp(lift,barrier,ease(5)))
    if(!clear(lift))lift=barrier
    camera.position.copy(at(lift))
    camera.lookAt(anchor)
    camera.fov=fov
    camera.updateProjectionMatrix()
    camera.projectionMatrix.elements[9]-=.466*wide*(1-lift)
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
