import {Euler,Quaternion,Vector3} from 'three'
import {fromSite} from './campus-props.js'
import {perchApproach as approach,perchDuration,perchedDuration} from './actions.js'

const {abs,atan2,cos,max,min,PI,sin}=Math
const mix=(a,b,x)=>a+(b-a)*x
const clamp=x=>max(0,min(1,x))
const smooth=t=>(t=clamp(t),t*t*(3-2*t))
const ramp=(t,a,b)=>smooth((t-a)/(b-a))

// A regular assisted bench landing leaves Hummer parallel to the boards.
// Keep the motor exactly where he landed. The pose needs room on both
// sides of the shoulders, an open lip and no one sharing that space.
export function perchSite(root,terrain){
  const p=root.position,scale=root.scale.x,c=cos(root.rotation.y),s=sin(root.rotation.y)
  const nearby=terrain.near(p.x,p.z)
  for(const b of nearby){
    if(b.part!=='seat'||abs(p.y-b.h)>.002)continue
    const {x,z,nx,nz}=b.bench
    const {s:along,t:depth}=fromSite(b.bench,p.x,p.z)
    const lip=.5*(nx?b.right-b.left:b.back-b.front)
    const edge=(lip-depth)/scale,across=s*nx+c*nz
    if(abs(along)>.78||edge<.94||edge>1.26||abs(across)>.18)continue
    const side=Math.sign(c*nx-s*nz)
    for(const item of nearby){
      if(item.bench===b.bench||item.h<p.y-.16&&!item.occupied)continue
      if(p.x+.58>item.left&&p.x-.58<item.right&&p.z+.58>item.front&&p.z-.58<item.back)return null
    }
    return {edge,side,angle:atan2(-side*across,abs(c*nx-s*nz)),nx,nz,lip:lip+nx*x+nz*z}
  }
  return null
}

// The reference starts already draped. Allow a separate approach to
// the lip. Times below are seconds since that first settled pose.
// These are normalized cues from one view, not measured joint angles.
// The obscured hind contacts and depth of the turn are authored here.
export {perchDuration}
const look=[0,.04,.64,.06,1.83,.03,2.17,.49,2.57,.58,2.82,.51,3.27,.84,
  3.91,.86,4.41,.66,4.74,.73,5.26,.98,6.78,1,7.26,.94,7.53,.71,
  7.77,.02,8.08,-.62,8.57,-.95,9.39,-.89,10.38,-.58,11.11,-.71,perchedDuration,-.68]
const bow=[0,.04,.72,.16,1.91,.12,2.16,.23,2.5,.12,2.88,.35,3.72,.55,
  4.36,1,4.65,.76,5.17,.17,6.58,.14,7.04,.23,7.49,.09,7.74,0,
  8.13,.38,8.76,.62,9.6,.71,10.29,.86,10.93,.16,11.32,.22,perchedDuration,.18]
const chestLift=[-1.96,1,-1.25,.94,-.53,.14,0,.055,1.84,.045,2.22,.25,2.53,.23,
  3.19,.02,4.43,0,5.12,.04,7.31,.035,7.64,.43,7.93,.84,8.24,1,8.62,.93,
  9.26,.74,9.68,.52,10.37,.035,10.91,.12,11.32,0,perchedDuration,0]
const hipLift=[-1.96,1,-1.55,1,-.83,.12,-.44,0,.56,0,.79,.044,1.1,0,
  2.08,0,2.47,.07,3.28,0,7.29,.02,7.78,.39,8.21,.83,8.56,.72,
  9.04,.58,9.36,.71,9.82,.53,10.45,.39,10.72,.34,11.19,.02,11.56,0]
const swivel=[-1.96,0,-1.69,0,-1.08,.53,-.65,.85,0,.89,1.9,.89,2.68,1,
  3.4,.93,7.36,.93,7.74,.77,8.19,.47,8.59,.35,9.25,.17,9.64,.02,10.27,0]
const reach=[-1.96,0,-1.76,0,-1.24,.37,-.76,.8,-.29,1,1.89,1,
  2.15,.94,2.55,.88,3.47,.91,6.95,.91,7.47,.84,7.99,.56,
  8.3,.3,8.81,.35,9.26,.18,9.68,.08,10.34,0]

// Carry velocity through intermediate keys. Stop at changes in direction.
function slope(k,i){
  if(!i||i+2>=k.length)return 0
  const a=(k[i+1]-k[i-1])/(k[i]-k[i-2]),b=(k[i+3]-k[i+1])/(k[i+2]-k[i])
  return a*b>0?2*a*b/(a+b):0
}
function read(k,t){
  let i=0
  while(i+4<k.length&&t>k[i+2])i+=2
  const h=k[i+2]-k[i],u=clamp((t-k[i])/h)
  return mix(k[i+1],k[i+3],smooth(u))+h*u*(1-u)*((1-u)*slope(k,i)-u*slope(k,i+2))
}
export function perchAt(t,out={}){
  out.look=read(look,t)
  out.bow=read(bow,t)
  out.chest=read(chestLift,t)
  out.hip=read(hipLift,t)
  out.turn=read(swivel,t)
  out.reach=read(reach,t)
  out.drape=ramp(t,-.54,-.29)*ramp(t,2.92,2.55)
  out.blink=.36*ramp(t,-.59,-.02)*ramp(t,.62,.13)+.19*ramp(t,4,4.35)*ramp(t,4.76,4.38)
  return out
}

// Contacts are in the fixed board frame. +X is always toward the lip,
// +Z along the seat. Each row is lift, land, x, y, z, yaw, pitch, arc.
// Adjacent rows leave the pads exactly still during the intervening hold.
function placements({edge:e,side,angle}){
  const d=e-1.16
  const tracks=[]
  // Express the first and last ordinary poses in the same board frame
  // even if the player arrived a few degrees off the long axis.
  function local(x,z,yaw,lift=0){
    const a=side*angle
    return [x*cos(a)-z*sin(a),0,z*cos(a)+x*sin(a),yaw-a,0,lift]
  }
  for(const front of [true,false])for(const near of [true,false]){
    const n=near?1:-1,sign=n*side
    const start=[-2,-2,...local(n*(front?.144:.149),front?.415+.038*sign:-.563-.226*sign,n*.078)]
    const end=front?local(n*.132,.91+.018*sign,n*.024,.076):local(n*.148,-.375,n*.078,.075)
    if(front&&near)tracks.push([start,
      [-1.78,-1.41,e-.56,0,.28,.73,0,.105],
      [-.91,-.32,e+.123,.065,.32,1.28,.21,.14],
      [-.32,.03,e+.116,-.294,.312,1.31,1.26,0],
      [2.24,2.57,e+.128,.048,.381,1.33,.97,.017],
      [2.57,2.73,e+.024,.015,.402,1.39,.71,.011],
      [7.74,7.97,e+.024,.143,.381,1.12,.43,.022],
      [7.97,8.29,.437+d*.45,0,.329,.41,0,.069],
      [9.29,9.61,.161,0,.528,.04,0,.13],
      [9.83,10.27,...end]])
    else if(front)tracks.push([start,
      [-1.37,-.85,e-.368,0,.535,1.04,0,.128],
      [1.9,2.19,e-.465,.013,.464,1.36,.096,.132],
      [2.68,3.12,e-.692,0,.494,1.34,0,.105],
      [7.49,7.92,.18+d*.44,0,.505,.39,0,.133],
      [8.63,8.97,-.132,0,.569,-.096,0,.125],
      [9.43,9.94,...end]])
    else if(near)tracks.push([start,
      [-1.56,-1.26,.271+d*.39,0,-.42,.62,0,.106],
      [-.92,-.54,.406+d,0,-.316,1.19,0,.084],
      [.55,.88,.358+d,0,-.277,1.08,0,.053],
      [7.3,7.64,.126+d*.74,0,-.53,.61,0,.11],
      [8.9,9.26,.202,0,-.523,.26,0,.111],
      [10.42,10.98,...end]])
    else tracks.push([start,
      [-1.29,-.88,.061+d,0,-.109,.94,0,.117],
      [7.58,7.91,-.178+d*.62,0,-.299,.57,0,.08],
      [8.36,8.72,-.189,0,-.454,.23,0,.088],
      [10.17,10.56,...end]])
  }
  return tracks
}

export function perchRest(){
  const sample={},point=new Vector3(),axis=new Vector3(0,1,0)
  const attitude=new Quaternion(),euler=new Euler(0,0,0,'YXZ')
  let site,tracks,t,weight=0,held=0,release=0,side=1,turn=0,shift=0,offset=0
  function frame(seat,age,dt,fast){
    if(seat&&age<perchDuration){
      if(seat!==site){
        site=seat
        tracks=placements(seat)
        side=seat.side
      }
      t=age-approach
      perchAt(t,sample)
      held=weight=ramp(age,0,.18)*ramp(t,perchedDuration,11.77)
      release=0
    }else if(weight){
      release+=dt/(fast?.175:.289)
      weight=held*(1-smooth(release))
    }
    return weight
  }
  function body(mesh,hip,chest,breath){
    const {hip:h,chest:f,turn:k,reach:r}=sample
    turn=.628*k
    shift=(site.edge-.576)*r
    offset=-.033*k+.039*sin(PI*r)
    const a=site.angle
    mesh.rotation.y+=weight*(a+side*turn)
    mesh.position.x+=weight*(cos(a)*side*shift+sin(a)*offset)
    mesh.position.z+=weight*(cos(a)*offset-sin(a)*side*shift)
    hip.lerp(point.set(-side*.039*k,mix(.251,.782,h)+breath*.38,-.531-.034*h+.034*k),weight)
    chest.lerp(point.set(side*.043*k,mix(.313,.829,f)+breath,.412-.021*f-.021*k),weight)
    return side*weight*k*(.139-.086*f)
  }
  function face(head,chest){
    const {look:l,bow:b,chest:f}=sample
    const yaw=side*ramp(t,-1.94,-.74)*(.669+.202*sample.turn+l*(l>0?.939:1.54))
    point.set(chest.x+.184*sin(yaw),chest.y+.36+.043*f-.128*b,chest.z+.254*cos(yaw))
    head.position.lerp(point,weight)
    head.rotation.set(mix(head.rotation.x,-.059+.48*b,weight),mix(head.rotation.y,yaw,weight),
      mix(head.rotation.z,side*(.066*b-.077*l),weight),'YXZ')
    return head.rotation.y
  }
  function foot(front,sign,paw){
    const track=tracks[(front?0:2)+(sign===side?0:1)]
    let i=1
    while(i<track.length-1&&t>track[i][1])i++
    const a=track[i-1],b=track[i],u=ramp(t,b[0],b[1])
    const x=mix(a[2],b[2],u)-shift,z=mix(a[4],b[4],u)-offset
    const y=mix(a[3],b[3],u)+b[7]*sin(PI*u)
    point.set(side*(x*cos(turn)-z*sin(turn)),y,z*cos(turn)+x*sin(turn))
    // Lift a hanging foot over the lip on release before tucking it in.
    const pitch=mix(a[6],b[6],u)
    const clear=release&&front&&sign===side?ramp(pitch,.12,.59):0
    const w=clear?mix(weight,held*(1-ramp(release,.21,1)),clear):weight
    // The contact sampler still sees the ground beyond the lip while
    // the returning toes are above it. Discard that drop until they clear.
    if(release){
      const toe=axis.set(0,0,.159).applyQuaternion(paw.quaternion)
      paw.position.y+=ramp(release,1,.81)*max(0,max(0,-toe.y)-paw.position.y)
    }
    paw.position.lerp(point,w)
    if(clear)paw.position.y+=clear*w*max(0,.038+.164*sin(pitch)-y)*ramp(release,0,.225)
    attitude.setFromEuler(euler.set(pitch,side*(mix(a[5],b[5],u)-turn),0))
    paw.quaternion.slerp(attitude,w)
  }
  function limb(front,sign,base,knee,ankle,paw){
    const lift=front?sample.chest:sample.hip
    const fold=weight*(1-lift)
    const p=paw.position
    if(front){
      point.set(0,.078,-.125).applyQuaternion(paw.quaternion).add(p)
      ankle.lerp(point,fold)
      const near=sign===side
      const elbow=near?sample.drape*ramp(p.y,.101,-.144):0
      point.set(sign*.17,max(.096,ankle.y+.039),min(base.z-.043+(near?.138*sample.turn:0),ankle.z-.079))
      if(elbow){
        const x=site.edge+.101-shift,z=.285-offset
        point.lerp(axis.set(side*(x*cos(turn)-z*sin(turn)),.134,z*cos(turn)+x*sin(turn)),elbow)
      }
      knee.lerp(point,fold)
    }else{
      ankle.lerp(point.set(sign*.165,p.y+.105,min(base.z+.018,p.z-.084)),fold)
      knee.lerp(point.set(sign*.179,max(.169,ankle.y+.079),base.z+.249),fold)
    }
  }
  function plume(target,s){
    const w=weight*ramp(t,-1.57,-.35)*ramp(t,9.64,8.19)
    if(!w)return
    const lift=ramp(t,7.17,8.42)
    const x=(.48+.56*ramp(s,0,.25))*(1-lift)
    const y=-.347*ramp(s,.22,0)-1.47*ramp(s,.69,.91)+.09*sin(t*3.11-3*s)*s**4
    const z=-.84*ramp(s,.28,0)-.136-lift
    point.set(side*(x*cos(turn)-z*sin(turn)),y,z*cos(turn)+x*sin(turn))
    target.lerp(point.normalize(),w)
  }
  return {frame,body,face,foot,limb,plume,sample}
}
