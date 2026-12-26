import {Vector3,Quaternion} from 'three'
import {sideWashAt,sideWashDuration} from './side-wash.js'

const mix=(a,b,t)=>a+(b-a)*t
const smooth=t=>(t=Math.min(1,Math.max(0,t)),t*t*(3-2*t))
const ramp=(t,a,b)=>smooth((t-a)/(b-a))

// Keep the cat's floor frame fixed while the pelvis rolls onto one hip.
// The limb targets, like the standing rig, are in local cat coordinates.
export function sideWashPose(){
  const motion={},p=new Vector3(),up=new Vector3(0,1,0),q=new Quaternion()
  let direction=1,weight=0,transfer=0,release=0,held=0,elapsed=0
  function frame(time,sign,dt,fast){
    if(time>=0&&time<sideWashDuration){
      direction=sign
      elapsed=time
      held=weight=ramp(time,0,.71)*ramp(time,sideWashDuration,sideWashDuration-.93)
      release=0
      sideWashAt(time,motion)
      transfer=ramp(time,1.92,3.47)
    }else if(weight>0){
      // Carry the last pose into movement, including interrupted jumps.
      release+=dt/(fast?.19:.345)
      weight=held*(1-smooth(release))
    }
    return weight
  }

  function body(hip,chest,breath,frontHeight,hindHeight){
    const {recline:r,shoulder}=motion,s=direction
    hip.lerp(p.set(-s*(.048+.089*r),.238+.032*r+breath*.23+hindHeight,-.498+.023*r),weight)
    chest.lerp(p.set(s*(.018+.035*r-.059*shoulder),
      .381-.114*r-.082*shoulder+breath*.5+frontHeight,.339-.034*r+.056*shoulder),weight)
    return weight*s*(.682+.578*r)
  }

  function face(head,chest){
    const {bow,flank,nod,stroke,shoulder}=motion,s=direction
    // His chin has to travel around the shoulder before it can drop
    // onto the opposite wrist. Without the arc it tunnels through the bib.
    const across=ramp(elapsed,1.74,2.56)*ramp(elapsed,3.61,2.92)
    const back=ramp(elapsed,5.02,5.49)*ramp(elapsed,6.04,5.74)
    const pitch=mix(.37+.415*bow+.101*nod,.166+.963*bow+.082*nod,transfer)
    const yaw=s*mix(1.66+.775*flank-.164*stroke,-.253+1.704*flank,transfer)
    const tilt=s*mix(.341+.17*bow,-.07+.292*flank,transfer)
    head.position.lerp(p.set(
      chest.x+s*(mix(.024+.037*flank-.025*stroke,-.137+.208*flank,transfer)+.155*across+.094*back),
      chest.y+mix(.493-.026*bow-.045*nod,.385-.265*bow-.061*nod+.008*shoulder,transfer)+.087*across+.061*back,
      chest.z+mix(.058-.072*flank+.026*stroke,.283-.109*flank,transfer)+.049*across+.052*back
    ),weight)
    head.rotation.set(mix(head.rotation.x,pitch,weight),mix(head.rotation.y,yaw,weight),
      mix(head.rotation.z,tilt,weight),'YXZ')
  }

  function cloth(scarf,chest,head){
    // The cloth catches on the near shoulder. Let its point fall below
    // the lowered chin and carry the knot towards the nape.
    p.copy(chest).lerp(head.position,.23)
    p.x+=direction*.035*(1-transfer)
    p.z-=.018+.013*(1-transfer)
    p.y+=.037
    scarf.position.lerp(p,weight)
    scarf.scale.lerp(p.set(1.002+.049*(1-transfer),.745,.94+.075*(1-transfer)),weight)
    scarf.rotation.set(mix(scarf.rotation.x,.52-.31*(1-transfer),weight),
      mix(scarf.rotation.y,direction*1.16*(1-transfer),weight),
      mix(scarf.rotation.z,-direction*.275*(1-transfer),weight))
  }
  // Weight shifts from one pair of pads to the next. Lift each paw
  // through an arc, then keep its contact fixed in the floor frame.
  function restFoot(raised){
    return raised?ramp(weight,0,.55):ramp(weight,.5,1)
  }
  function foot(front,sign,paw,terrain){
    const {brace,plant,sleeve}=motion,s=direction,upper=sign===s
    let pitch=0,yaw=0,roll=0
    if(front){
      if(upper){
        const curl=1-ramp(brace,.31,.954)
        p.set(s*(.235+.074*curl),(.222-.079*sleeve)*curl,.837-(.337-.057*sleeve)*curl)
        pitch=.736*curl
        yaw=s*(.136-.58*curl)
        roll=-s*.47*curl
      }else{
        const reach=1-ramp(plant,.15,.874)
        p.set(s*(-.172+.051*reach),.053*reach*ramp(weight,.88,.99),.772-.231*reach)
        yaw=-s*.169
        pitch=.12*reach*ramp(weight,.88,.99)
      }
    }else if(upper){
      p.set(s*.528,0,-.275)
      yaw=s*1.312
    }else{
      p.set(s*.298,0,-.567)
      yaw=s*1.76
    }
    p.y+=terrain
    const w=front?(upper?ramp(weight,.39,1):ramp(weight,0,.43)):restFoot(upper)
    paw.position.lerp(p,w)
    paw.position.y+=(front?.22:.34)*w*(1-w)
    paw.rotation.set(mix(paw.rotation.x,pitch,w),mix(paw.rotation.y,yaw,w),
      mix(paw.rotation.z,roll,w))
  }

  function limb(front,sign,base,upper,knee,ankle,paw,terrain){
    const {recline:r,brace}=motion,s=direction,raised=sign===s
    const {x,y,z}=paw.position
    if(front){
      const curl=raised?1-ramp(brace,.31,.954):0
      upper.lerp(p.set(base.x+sign*(.14-.043*r),base.y-.006+sign*s*.09*r,base.z+.026),weight)
      knee.lerp(p.set(s*(raised?.219+.058*curl:-.181+.034*r),terrain+.099+.062*curl,
        .334-.119*curl),weight)
      ankle.lerp(p.set(x+.014*s*curl,y+.074+.032*curl,z-.137+.027*curl),weight)
      // A walking wrist can already be travelling backwards under the
      // chest. Clear the elbow before the two joints pass each other.
      if(release){
        const high=Math.min(upper.y-.057,ankle.y+.105)
        knee.y+=ramp(release,0,.16)*ramp(weight,0,.35)*ramp(weight,1,.8)*Math.max(0,high-knee.y)
      }
    }else{
      const w=restFoot(raised)
      upper.lerp(p.set(base.x+sign*(.153-.016*r),base.y-.012+sign*s*(.042+.079*r),base.z-.008),weight)
      knee.lerp(p.set(s*(raised?.218+.032*r:.028),
        terrain+(raised?.21+.01*r:.138),raised?-.275:-.354),w)
      ankle.lerp(p.set(s*(raised?.354:.159),terrain+(raised?.104:.092),raised?-.439:-.583),w)
      ankle.y+=.34*w*(1-w)
      knee.y+=.23*w*(1-w)
      if(release)knee.z+=ramp(release,0,.22)*ramp(weight,0,.43)*Math.max(0,ankle.z+.22-knee.z)
    }
  }
  // With the thigh lying across the floor its sagittal projection can
  // change sign at the knee. Rotate the whole cross-section onto its
  // tangent instead of letting a near-zero projection twist the shin.
  function orient(bone,dx,dy,dz){
    p.set(dx,dy,dz).normalize()
    const across=ramp(Math.abs(p.x),.15,.67)
    if(across)bone.quaternion.slerp(q.setFromUnitVectors(up,p),weight*across)
  }
  return {frame,body,face,cloth,foot,limb,orient,motion,get side(){return direction}}
}
