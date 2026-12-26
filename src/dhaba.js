import {Group,Quaternion,Vector3} from 'three'
import {indoorGuest} from './students.js'
import {chaiTable,setChaiTable} from './props.js'

const {sin,cos,atan2,abs,hypot,exp,min,max,sqrt,PI}=Math
const smooth=x=>(x=min(1,max(0,x)),x*x*(3-2*x))
const beat=(t,a,b,c,d)=>smooth((t-a)/(b-a))*smooth((d-t)/(d-c))
const down=new Vector3(0,-1,0),across=new Vector3(1,0,0)
const {x,z,top,ground,radius}=chaiTable

// The hands stay on their own side of the table even as the torso
// shifts. Solve in the seated guest's local frame, with the elbow out.
function reach(body,arm,elbow,hand){
  const delta=new Vector3(),upper=new Vector3(),lower=new Vector3()
  const qa=new Quaternion(),qb=new Quaternion()
  const a=-elbow.position.y,b=-hand.position.y,side=Math.sign(arm.position.x)
  return (wrist,rotation)=>{
    delta.copy(arm.position).applyQuaternion(body.quaternion).add(body.position)
    delta.subVectors(wrist,delta)
    const d=min(a+b-.0001,delta.length()),l=(a*a-b*b+d*d)/(2*d)
    delta.normalize()
    upper.set(.43*side,-1,-.23)
    upper.addScaledVector(delta,-upper.dot(delta)).setLength(sqrt(max(0,a*a-l*l))).addScaledVector(delta,l)
    lower.copy(delta).multiplyScalar(d).sub(upper)
    qa.setFromUnitVectors(down,upper.normalize())
    qb.setFromUnitVectors(down,lower.normalize())
    arm.quaternion.copy(body.quaternion).invert().multiply(qa)
    elbow.quaternion.copy(qa).invert().multiply(qb)
    hand.quaternion.copy(qb).invert().multiply(rotation)
  }
}

function atTable(parent,people,side){
  const tea=side<0,axis=PI/4+chaiTable.rotation,yaw=tea?axis:axis-PI
  const u=x+side*radius*sin(axis),v=z+side*radius*cos(axis)
  const actor=indoorGuest(parent,u,v,yaw,tea?1:7,'sit',ground)
  const {mesh}=actor,far=mesh.geometry,scale=mesh.scale.x
  mesh.name=tea?'Dhaba · chai':'Dhaba · conversation'
  const part=name=>mesh.getObjectByName(name)
  const body=part('body'),head=part('head')
  const hands=[-1,1].map(s=>reach(body,part('arm'+s),part('elbow'+s),part('hand'+s)))
  const feet=[-1,1].map(s=>part('shoe'+s))
  const wrist=new Vector3(),lip=new Vector3(),rotation=new Quaternion(),twist=new Quaternion()
  const listener={id:tea?'dhaba-tea':'dhaba-friend',teaTable:true,x:u,y:ground,z:v,attention:0}
  people.push(listener)
  const tableY=(top-ground)/scale
  let watch=0,ack=0,attention=0,turn=0,near=false,last=0
  return function visit(t,dt,cat,meow,purr,shadows){
    if(t<last||t-last>.5)watch=turn=attention=0
    last=t
    const dx=cat.x-u,dz=cat.z-v,d=hypot(dx,dz)
    const delta=atan2(dx,dz)-yaw,angle=atan2(sin(delta),cos(delta))
    if(meow&&d<9||purr&&d<5.75){
      if(!watch)ack=t+(tea?.32:0)
      watch=2.7
    }else watch=max(0,watch-dt)
    const notice=smooth((2.72-abs(angle))/.94)*max(smooth((5.6-d)/3.4),smooth(watch/.85)*smooth((t-ack)/.34))
    attention+=(notice-attention)*(1-exp(-dt*(tea?4:6.2)))
    turn+=(attention*max(-1.47,min(1.47,angle))-turn)*(1-exp(-dt*6.4))
    // Aim at the near edge of the body for the world's line-of-sight test.
    const edge=.43/max(.43,d)
    listener.x=u+dx*edge;listener.z=v+dz*edge;listener.attention=attention
    actor.update(t,dt,cat)
    near=d<(near?9:8)
    if(!near)mesh.geometry=far
    mesh.castShadow=d<18
    // One tells a story over the shared plate. The other takes a sip,
    // nods and answers. A nearby call interrupts them at different times.
    const time=t%10.8
    const sip=tea?beat(time,1.1,2.33,3.41,4.65)*(1-attention):0
    const tell=(tea?beat(time,5.2,6.05,6.87,7.67):beat(time,.12,1.02,1.84,2.81)+
      .65*beat(time,3.06,3.52,3.92,4.45))*(1-attention)
    const reply=tea?beat(time,4.61,4.97,5.14,5.62):beat(time,7.32,7.58,7.75,8.1)
    const hello=watch?beat(t-ack,.14,.61,1.01,1.68)*attention:0
    const lean=.132+.066*tell+.104*attention+.015*cos(1.52*t+side)
    const pitch=atan2(ground+.746+1.163*scale-cat.y-.54,max(.76,d))
    body.rotation.set(lean,.32*turn,side*(.024*sin(.96*t)-.047*attention),'YXZ')
    head.rotation.set(-lean+.093+.04*sin(1.52*t+side)+.125*reply-.151*sip+
      attention*max(-.42,min(.79,pitch-.06))+.115*hello,
      .68*turn+(1-attention)*(.105*sin(t*.83+side)+.044*cos(t*1.56)),
      side*(.05*cos(1.8*t)+.15*attention),'YXZ')
    for(let i=0;i<2;i++){
      const s=2*i-1
      if(tea&&s>0){
        // The clay cup is already part of the hand. Bring the near
        // rim to the mouth, tilting only once the wrist is raised.
        const tip=.43*smooth((sip-.78)/.22)
        rotation.setFromAxisAngle(across,-PI/2-tip)
        wrist.set(.218/scale,tableY+.023/scale+.107,.87/scale)
        lip.set(0,-.13,.169).applyQuaternion(head.quaternion).add(head.position)
        lip.applyQuaternion(body.quaternion).add(body.position)
        lip.z+=.112*sin(PI*sip)
        wrist.lerp(lip,sip)
        lip.set(-.073,-.143+.067*sip,.067*sip).applyQuaternion(rotation)
        wrist.sub(lip)
      }else{
        const speaking=s<0?tell:0,wave=!tea&&s<0?hello:0
        const lift=.21*speaking+.22*wave
        wrist.set(s*(.258+.068*speaking+.157*wave),tableY+.069+lift,.754-.085*lift-.181*wave)
        rotation.setFromAxisAngle(across,-PI/2-.44*speaking-.67*wave)
        if(wave)rotation.premultiply(twist.setFromAxisAngle(down,-.6*wave*turn))
      }
      hands[i](wrist,rotation)
    }
    shadows.add(u,ground+.009,v,yaw,.53,.69)
    if(d<13)for(const foot of feet){
      const fx=foot.position.x*scale,fz=(foot.position.z+.076)*scale
      shadows.add(u+cos(yaw)*fx+sin(yaw)*fz,ground+.007,v-sin(yaw)*fx+cos(yaw)*fz,yaw+foot.rotation.y,.146,.298)
    }
  }
}

export function createTeaBreak(parent,listeners){
  const people=[]
  let group,setting,first,second
  return function update(t,dt,cat,meow,purr,shadows){
    const dx=cat.x-x,dz=cat.z-z,range=group?.parent?36:32
    const squared=dx*dx+dz*dz
    if(squared>range*range){
      if(group?.parent){
        group.removeFromParent()
        listeners.splice(listeners.indexOf(people[0]),people.length)
      }
      return
    }
    if(!group){
      group=new Group()
      group.name='Dhaba · tea for two'
      setting=setChaiTable(group)
      first=atTable(group,people,1)
      second=atTable(group,people,-1)
    }
    if(!group.parent){
      parent.add(group)
      listeners.push(...people)
    }
    setting.visible=squared<18*18
    setting.castShadow=squared<9*9
    first(t,dt,cat,meow,purr,shadows)
    second(t,dt,cat,meow,purr,shadows)
  }
}
