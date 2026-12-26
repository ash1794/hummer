// After watching the little floor toy, Hummer peeks up, settles his chin,
// lifts the rump and springs in about .2 s. Tie that wait to the player's
// approach. The gesture is all in the skeleton, with no motor or game events.
import {Quaternion,Vector3} from 'three'
import {CAT_SCALE} from './scale.js'
import {SPRINT} from './physics.js'

const {abs,hypot,min,max}=Math
function ramp(x,a,b){
  const k=min(1,max(0,(x-a)/(b-a)))
  return k*k*(3-2*k)
}

export function butterflyPlay(){
  let watching=0,low=0,hips=0,age=-1,side=1,bias=0
  let dip=0,rise=0,bat=0,lean=0,peek=0,probe=0
  const rump=new Vector3(),ribs=new Vector3(),chin=new Vector3()
  const lifted=new Vector3(),facing=new Quaternion()
  let release=0,weight=1,held=false,wasWalking,lastHit,trail
  const pose={body,head,paw,trail:0}
  function reset(){
    watching=low=hips=bias=probe=dip=lean=release=0
    weight=1
    held=false
    age=-1
    return null
  }
  function frame(dt,aim,speed,enabled=true){
    // Yield control on the first tick. Carry only the last pose into the
    // new action, so a raised foot needn't drop a whole leg in one frame.
    const visible=aim&&aim.z>abs(aim.x)*.71&&aim.y>0&&aim.y*CAT_SCALE<1.48
    if(!release&&(!enabled||held&&age<0&&!visible))release=1
    if(release){
      release=max(0,release-dt/.18)
      if(!release||!dip&&!lean&&!held){
        const spent=enabled&&age>=0
        reset()
        if(spent)age=.75
        return null
      }
      weight=ramp(release,0,1)
      pose.trail=trail*weight
      return pose
    }
    const pace=SPRINT*speed
    const d=aim?CAT_SCALE*hypot(aim.x,aim.z):Infinity
    if(age<0&&visible){
      watching+=dt
      if(!held)side=aim.x<0?-1:1
      bias+=(side-bias)*(1-Math.exp(-dt*10))
      const ready=ramp(watching,.04,.38)*ramp(d,5.24,3.21)*ramp(watching,4.8,3.2)
      low+=(ready-low)*(1-Math.exp(-dt*13))
      hips=low*max(ramp(d,3.46,1.98),ramp(watching,1.65,2.18))*max(ramp(watching,.52,.79),ramp(speed,.02,.29))
      if(d<max(1.36,.68+.221*pace)&&watching>(pace>.7?.095:.83)&&abs(aim.x)*CAT_SCALE<.94)age=0
    }else if(age<0){
      watching=0
      low=max(0,low-5.8*dt)
      hips=min(hips,low)
    }
    if(age>=0){
      age+=dt
      // One swipe per encounter, even if we stay beside it in free roam.
      if(age>.74)return aim?null:reset()
    }
    if(low<.001&&age<0){dip=0;held=false;return null}
    const spring=ramp(age,0,.156)
    const settle=ramp(age,.28,.56)
    dip=low*(1-spring)*(1-.31*ramp(speed,.02,.29))
    rise=hips*(1-spring)
    peek=dip*ramp(watching,.35,.62)*ramp(watching,.93,.69)
    probe=dip*ramp(watching,.24,.49)*ramp(watching,.83,.61)*ramp(speed,.08,.005)
    bat=ramp(age,.046,.145)*ramp(age,.413,.254)
    lean=spring*(1-settle)
    pose.trail=trail=max(low*(1-settle),lean)
    return pose
  }
  function body(hip,chest){
    if(release){
      hip.lerp(rump,weight)
      chest.lerp(ribs,weight)
      return
    }
    hip.y+=-.276*dip+.194*rise+.031*lean
    chest.y+=-.352*dip+.156*lean
    chest.x+=bias*.06*dip+side*.141*lean
    rump.copy(hip)
    ribs.copy(chest)
  }
  function head(point){
    if(release)return point.lerp(chin,weight)
    point.y+=-.59*dip+.133*peek+.149*lean
    point.z+=.117*dip+.044*lean
    chin.copy(point)
  }
  function remember(paw,hit){
    held=true
    lifted.copy(paw.position)
    facing.copy(paw.quaternion)
    lastHit=hit
    return hit
  }
  function paw(sign,paw,walking,swing,duty,cadence,terrain){
    // Only the nearer forepaw reaches. During a stride use its free
    // interval so a planted pad stays exactly where the gait put it.
    if(sign!==side)return 0
    if(held&&walking!==wasWalking&&!release)release=1
    if(release){
      if(!held)return 0
      paw.position.lerp(lifted,weight)
      paw.quaternion.slerp(facing,weight)
      return lastHit*weight
    }
    wasWalking=walking
    held=false
    if(!walking&&probe){
      paw.position.z+=.27*probe
      paw.position.y+=.27*probe*(1-probe)
      paw.rotation.x-=.22*probe
      remember(paw,0)
    }
    if(age<0)return 0
    let hit=bat,phase=ramp(age,.05,.4)
    if(walking){
      const middle=age+(.5-swing)*(1-duty)/cadence
      const start=max(.084,.212-.5/cadence)
      if(middle<start||middle>=start+1/cadence)return 0
      hit=(4*swing*(1-swing))**2*ramp(age,0,.078)*ramp(age,.72,.576)
      phase=swing
    }
    if(!hit)return 0
    const p=paw.position
    p.x+=(sign*(.693-.085*phase)-p.x)*hit
    p.y+=(terrain+1.313-p.y)*hit
    p.z+=(.962+.181*phase-p.z)*hit
    paw.rotation.x+=(-.954-paw.rotation.x)*hit
    paw.rotation.y+=sign*.25*hit
    return remember(paw,hit)
  }
  return {frame,reset}
}
