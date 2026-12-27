import {Vector3} from 'three'
import {actions,washPasses} from './actions.js'

const {atan2,cos,hypot,max,min,sin,sqrt}=Math
const clamp=x=>max(0,min(1,x))
const ramp=(t,a,b)=>(t=clamp((t-a)/(b-a)),t*t*(3-2*t))
const pulse=(t,a,b,c,d)=>ramp(t,a,b)*ramp(t,d,c)
const mix=(a,b,t)=>a+(b-a)*t
export const washDuration=actions.groom.duration

// The tongue catches the fur briefly. The chin follows through as the
// tongue withdraws, then lifts in preparation for the next stroke.
const wet=[.667,1.132,1.542,2.682,3.106,4.104,4.542,5.714,6.147]
const clean=[.917,1.381,1.975,2.53,3.018,4.211,4.685,5.28,5.748,6.157]
const wipes=[[1.724,1.997,2.386,2.609,1],[3.301,3.543,3.818,4.007,.72],[4.765,5.017,5.378,5.6,.92]]

export function groomingAt(age,weight,out,side=1,variant=0){
  const phase=(Math.floor(age/washDuration)+variant)%washPasses,t=age%washDuration
  const face=phase<2
  const hold=face?weight*pulse(t,.225,.583,6.413,6.812):0
  let sweep=0,duck=0,ear=0,forward=0
  for(const [lift,peak,draw,back,size] of wipes){
    const w=hold*pulse(t,lift,peak,draw,back)
    duck+=size*hold*pulse(t,lift-.05,peak,draw-.071,back-.028)
    sweep+=w
    ear+=size*hold*pulse(t,peak-.13,peak+.018,peak+.089,draw-.014)
    forward+=w*ramp(t,peak-.022,draw+.057)
  }
  let tongue=0,nod=0,stroke=0
  let pull=0,curl=0
  for(const start of face?wet:clean){
    const offset=t-start
    const tr=weight*pulse(offset,-.046,.029,.134,.22)
    if(face&&tr){
      pull=tr*ramp(offset,.009,.143)
      curl=tr*ramp(offset,.094,.174)
    }
    tongue+=tr
    nod+=weight*pulse(offset,-.132,.012,.111,.281)
    stroke+=tr*ramp(offset,-.047,.209)
  }
  out.pull=pull
  out.curl=curl
  out.side=phase===1?-side:side
  out.face=face?weight*pulse(t,0,.54,6.63,washDuration):0
  out.chest=phase===2?weight*pulse(t,.127,.772,6.403,7.104):0
  out.flank=phase===3?weight*pulse(t,.163,.832,6.406,7.116):0
  out.shift=weight*pulse(t,3.213,4.035,6.426,7.124)
  out.hold=hold
  out.nod=nod
  out.duck=duck
  out.wipe=sweep
  out.tongue=tongue
  out.stroke=stroke
  out.fold=ear
  out.forward=forward
  out.blink=clamp(.29*hold+.87*nod+.92*duck+.44*sweep+.29*(out.chest+out.flank))
  return out
}

export function seatedWash(){
  const p=new Vector3(),q=new Vector3()
  let weight=0,held=0,release=0,join=1,age=0,sign=1,pass=0
  function frame(time,request,direction,variant,dt,fast){
    // On a walk, jump, or another G press ease out of the actual
    // pose we left. The motor always takes input immediately.
    if(weight>.001&&(!request||time<age||direction!==sign||variant!==pass||release)){
      release+=dt/(fast?.166:.252)
      weight=held*(1-ramp(release,0,1))
    }else{
      sign=direction
      pass=variant
      age=time
      join=min(1,(release?0:join)+dt/.142)
      held=weight=request*ramp(join,0,1)
      release=0
    }
    return weight
  }
  function sample(amount,out){
    return groomingAt(age,amount,out,sign,pass)
  }
  function face(head,chest,care){
    const {face,chest:bib,flank,side:s,nod,duck,stroke,forward,shift}=care
    const active=face+bib+flank
    if(!active)return
    let pitch,yaw,tilt
    if(face){
      pitch=.378+.226*nod+.039*stroke+.506*duck
      yaw=s*(.16-.511*duck+.196*forward)
      tilt=s*(-.091+.414*duck-.21*forward)
      p.set(chest.x+s*(.078-.078*duck+.033*forward),
        chest.y+.27-.094*nod-.114*duck+.023*stroke,
        chest.z+.409+.012*nod-.022*care.pull+.016*duck-.027*forward)
    }else if(bib){
      const cross=1-2*shift
      pitch=1.575+.301*nod-.053*stroke
      yaw=s*.61*cross
      tilt=s*.245*cross
      p.set(chest.x+s*.18*cross,chest.y+.221-.118*nod+.044*stroke,
        chest.z+.466-.046*nod+.008*stroke)
    }else{
      // Carry the crown around the outside of the shoulder. The last
      // few centimetres come from the chin and tongue, not the neck.
      const arch=sin(Math.PI*flank)
      pitch=.404+.23*nod-.067*stroke
      yaw=s*(3.079+.119*nod-.061*shift)
      tilt=s*(.783+.086*shift-.076*stroke)
      p.set(chest.x+s*(.428-.048*nod+.009*stroke+.053*arch),
        chest.y+.252-.12*nod+.042*stroke+.118*arch,
        chest.z+.213-.083*shift-.056*nod+.014*stroke+.166*arch)
    }
    head.position.lerp(p,active)
    head.rotation.set(mix(head.rotation.x,pitch,active),mix(head.rotation.y,yaw,active),
      mix(head.rotation.z,tilt,active),'YXZ')
  }
  function collar(neck,scarf,chest,head,care){
    const {flank,chest:bib,side:s}=care
    neck.position.y+=.048*bib+.059*flank
    if(bib){
      scarf.position.x=mix(scarf.position.x,chest.x,bib)
      scarf.position.y-=.053*bib
      scarf.position.z-=.016*bib
      scarf.rotation.y*=1-bib
    }
    if(!flank)return
    // Turn the base of the neck with the reach. Keep the knot at
    // the withers as the muzzle passes outside the shoulder.
    p.subVectors(head.position,chest)
    neck.rotation.set(mix(neck.rotation.x,atan2(hypot(p.x,p.z),p.y),flank),
      mix(neck.rotation.y,atan2(p.x,p.z),flank),neck.rotation.z,'YXZ')
    neck.scale.lerp(p.set(.949,.994,.942),flank)
    scarf.position.lerp(p.set(chest.x-s*.061,chest.y-.051,chest.z+.108),flank)
    scarf.rotation.set(mix(scarf.rotation.x,.274,flank),mix(scarf.rotation.y,s*.236,flank),
      mix(scarf.rotation.z,-s*.264,flank))
  }
  function foot(paw,chest,head,care){
    const {side:s,hold,wipe,forward,nod,stroke,duck}=care
    const slide=forward/max(.001,wipe)
    const pitch=.127-.117*nod-.394*wipe+.137*forward
    const yaw=-s*(.279+.247*wipe+.099*forward)
    const roll=-s*(.194+.166*wipe+.108*forward)
    paw.rotation.set(mix(paw.rotation.x,pitch,hold),mix(paw.rotation.y,yaw,hold),mix(paw.rotation.z,roll,hold))
    // Keep the wrist steady for the first lick. The outer face of the
    // same paw then sweeps from the folded ear down to the whisker pads.
    p.set(chest.x+s*(.126-.017*nod),chest.y-.254+.025*nod+.01*stroke,
      chest.z+.458+.025*nod+.012*stroke)
    if(wipe){
      const angle=.135+.881*slide
      q.set(s*.344*cos(angle),.097+.037*duck-.198*slide,.363*sin(angle)+.014)
        .multiply(head.scale).applyQuaternion(head.quaternion).add(head.position)
      q.x+=s*(.046-.044*slide)
      q.z-=.061+.016*slide
      q.y-=.062
      p.lerp(q,wipe)
      p.x+=s*.262*wipe*(1-wipe)
    }
    paw.position.lerp(p,hold)
  }
  function arm(upper,knee,ankle,paw,care){
    const {hold,side:s,wipe,forward}=care
    upper.z+=hold*.042
    upper.y-=hold*.031
    upper.x+=s*hold*.022
    p.copy(paw.position)
    p.x+=s*(.016+.027*wipe)
    p.y+=.035-.109*wipe+.024*forward
    p.z-=.096-.021*wipe
    ankle.lerp(p,hold)
    // Two links in the shoulder-to-wrist plane. The elbow remains
    // below the shoulder even as the wrist comes up beside the ear.
    const dy=ankle.y-upper.y,dz=ankle.z-upper.z
    const d=max(.001,hypot(dy,dz)),mid=.5-.009/max(.04,d*d)
    const bend=sqrt(max(.003,.319*.319-d*d*mid*mid))
    p.set(mix(upper.x,ankle.x,.42)+s*.026,upper.y+dy*mid-dz*bend/d,upper.z+dz*mid+dy*bend/d)
    knee.lerp(p,hold)
  }
  return {frame,sample,face,foot,arm,collar}
}
