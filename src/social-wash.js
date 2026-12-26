import {Vector3} from 'three'

const ramp=(t,a,b)=>{
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)))
  return u*u*(3-2*u)
}
const mix=(a,b,w)=>a+(b-a)*w

// The three late bows in Hummer's sofa wash. Seconds at the low points,
// measured from frame timestamps. The tabby's coat hides most of the
// tongue, so the reach and pull are fitted to Chai's forehead here.
const bows=[11.938,12.603,13.237]

export function socialWash({head:friend,ears}){
  const crown=new Vector3(),tip=new Vector3()
  let weight,reach,dip,pull,shift,eyes,look,stop=-1
  function frame(t,root,motion=true){
    if(t<0||t>=5.65)return null
    // A change to reduced motion during the shot eases him back down.
    // Turning it on again mid-stroke must not teleport his head to Chai.
    if(t===0)stop=-1
    if(!motion&&stop<0)stop=t
    if(stop===0||stop>=0&&t>=stop+.35)return null
    weight=(1-ramp(t,4.64,5.65))*(stop<0?1:1-ramp(t,stop,stop+.35))
    reach=ramp(t,1.78,2.59)*(1-ramp(t,4.46,5.22))
    eyes=ramp(t,1.68,2.54)
    look=ramp(t,.4,1.36)*(1-ramp(t,4.57,5.27))
    const age=t+bows[0]-2.84
    shift=ramp(age,bows[0],bows[2])
    let u=age-bows[0]
    for(let i=1;i<bows.length;i++)if(Math.abs(age-bows[i])<Math.abs(u))u=age-bows[i]
    dip=ramp(u,-.244,-.045)*(1-ramp(u,.073,.303))
    pull=ramp(u,-.084,.121)*(1-ramp(u,.155,.306))
    const tongue=ramp(u,-.163,-.061)*(1-ramp(u,.105,.196))
    // The second cat breathes and is still settling after the sit.
    // Follow the moving skull instead of a spot on the stone.
    if(reach){
      crown.set(-.016+.031*shift,.217+.027*pull,.117-.039*pull)
      root.worldToLocal(friend.localToWorld(crown))
      // The resident rig has already set the ear's resting angle and
      // twitch this tick. Fold it away from the chin before contact.
      ears[1].rotation.x-=weight*reach*(.735+.111*dip)
    }
    state.tongue=weight*tongue
    state.stroke=state.tongue*pull
    state.look=weight*(1-eyes)
    return state
  }
  function body(chest,nap){
    const w=weight*nap
    chest.x-=w*(.046+.083*reach)
    chest.y+=w*(.168-.016*dip)
  }
  function face(head,nap,care){
    const w=weight*nap
    const pitch=.045-.174*look+.455*eyes+(.132+.065*shift)*dip
    const yaw=-.358-1.11*look+.701*reach+.072*shift
    const tilt=-.078-.045*shift+.05*dip+.122*(look-eyes)
    head.rotation.set(mix(head.rotation.x,pitch,w),mix(head.rotation.y,yaw,w),
      mix(head.rotation.z,tilt,w),'YXZ')
    // Place the extended tongue first. Lift in an arc and tuck the chin
    // back on the way out, keeping both front feet in their nap pose.
    head.position.x-=w*(.032+.09*look)
    head.position.y+=w*.523
    head.position.z-=w*.087
    if(reach){
      tip.set(-.025,-.282,.387+.0226*pull)
        .multiply(head.scale).applyQuaternion(head.quaternion)
      tip.subVectors(crown,tip)
      tip.x+=.041*(1-dip)
      tip.y+=.127*(1-dip)
      head.position.lerp(tip,reach*w)
      care.side=-1
      care.tongue=state.tongue
      care.stroke=state.stroke
    }
  }
  const state={body,face}
  return frame
}
