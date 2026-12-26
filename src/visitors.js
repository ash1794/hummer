import {Group,Vector3} from 'three'
import {createCat} from './cat.js'
import {catShadows} from './friends.js'
import {CAT_SCALE} from './scale.js'
import {clamp} from './layout.js'
import {sendPose,walkLink} from './walk.js'

const {abs,cos,sin,PI,hypot,max,min}=Math
const sizes=[.984,1.06,.968,1.04,1,.946]

// The five quest cats and Hummer belong to this copy of the game. Other
// players only supply poses for these visitors. They cannot move the local
// motor, open doors, change objectives, award coins or signal UI actions.
export function visitors(audio){
  const group=new Group()
  group.name='Visiting cats'
  const pool=[]
  let world,shadow,local=null,signal=0,closest=null
  const link=walkLink(()=>local,reset)
  function reset(){
    group.removeFromParent()
    group.visible=false
    closest=null
    for(const actor of pool)if(actor){
      actor.active=false
      actor.rig.root.visible=false
      actor.lastCall=null
      actor.aside=null
      actor.dx=actor.dz=0
    }
  }
  function enter(where){
    world=where
    world.scene.add(group)
    if(!shadow)shadow=catShadows(group,{
      floor:(...args)=>world.terrain.floor(...args),
      base:(...args)=>world.terrain.base(...args)
    })
  }
  function make(slot){
    const rig=createCat(6+slot),scale=CAT_SCALE*sizes[slot]
    rig.root.scale.setScalar(scale)
    rig.root.name='Visiting cat '+(slot+1)
    group.add(rig.root)
    const pose={feet:new Float32Array(4),shadow:.2,aim:null,jump:null}
    return {rig,scale,pose,slot,dx:0,dz:0,active:false,lastCall:null,callAt:-1e5,aim:new Vector3(),grip:new Vector3()}
  }
  function moveAside(actor,frame,own,dt){
    // A shared save point can put two cats on top of one another. Give
    // each of them room on a clear patch of the same floor. Only displace
    // the visual visitor and fade out the offset as the players separate.
    const p=own.position
    const dist=hypot(frame.x-p.x,frame.z-p.z)
    const overlaps=dist<.66&&abs(frame.y-p.y)<.32&&!frame.phase
    if(overlaps&&!actor.aside){
      const yaw=own.rotation.y
      const options=[-PI*.5,PI*.5,-.826,.826,.016,2.26,-2.26]
      for(let i=0;i<options.length;i++){
        const angle=yaw+options[(actor.slot+i)%options.length]
        const dx=sin(angle)*.94,dz=cos(angle)*.94
        const x=frame.x+dx,z=frame.z+dz,t=world.terrain
        if(abs(t.floor(x,z,Infinity,.225)-frame.y)>.092||t.water?.(x,z))continue
        if(pool.some(a=>a&&a!==actor&&a.active&&hypot(a.rig.root.position.x-x,a.rig.root.position.z-z)<.56))continue
        actor.aside={dx,dz}
        break
      }
    }
    if(dist>.83)actor.aside=null
    const weight=overlaps&&actor.aside?clamp((.66-dist)*3.5,0,1):0
    const k=actor.active?1-Math.exp(-dt*15):1
    actor.dx+=((actor.aside?.dx||0)*weight-actor.dx)*k
    actor.dz+=((actor.aside?.dz||0)*weight-actor.dz)*k
    return hypot(frame.x+actor.dx-p.x,frame.z+actor.dz-p.z)>.26||abs(frame.y-p.y)>.32
  }
  function frame(area,where,own,m,action,age,paused,now,t,dt,dusk){
    if(!enabled)return null
    local=sendPose(own,m,action,age,area,signal,paused)
    closest=null
    if(!link.tracks.size){if(group.visible)reset();return null}
    if(world!==where||!group.parent){reset();enter(where)}
    group.visible=true
    shadow.mesh.count=0
    const p=own.position,terrain=where.terrain
    let allocated=false
    for(let i=0;i<6;i++){
      const f=link.tracks.sample(i,now)
      let actor=pool[i]
      const d=f?hypot(f.x-p.x,f.z-p.z):Infinity
      if(!f||f.area!==area||d>72){
        if(actor){
          actor.rig.root.visible=actor.active=false
          actor.lastCall=null
          actor.aside=null
        }
        continue
      }
      if(!actor){
        if(allocated)continue
        actor=pool[i]=make(i)
        allocated=true
      }
      const {rig,pose,scale}=actor,root=rig.root
      const show=moveAside(actor,f,own,dt)
      root.position.set(f.x+actor.dx,f.y,f.z+actor.dz)
      root.rotation.y=f.yaw
      root.visible=show
      pose.terrain=terrain
      pose.shadow=.11+.62*dusk
      pose.aim=null
      pose.jump=null
      pose.swimPhase=['paddle','climb','splash'].includes(f.phase)?f.phase:''
      pose.swim=pose.swimPhase?f.u:0
      pose.swimAge=pose.swimPhase==='climb'?.538*Math.acos(2*f.u-1)/PI:0
      const airborne=f.phase&&!pose.swimPhase&&f.phase!=='land'&&f.phase!=='gather'
      if(f.phase&&!pose.swimPhase){
        pose.jump={phase:f.phase,u:f.u,vy:f.vy}
        if(['reach','hang','pull'].includes(f.phase)){
          const top=terrain.floor(f.x+sin(f.yaw)*.41,f.z+cos(f.yaw)*.41)
          pose.jump.grip=actor.grip.set(0,clamp((top-f.y)/scale,.32,1.72),.56)
        }
      }
      const encounter=show&&d<6.4&&abs(p.y-f.y)<1.16&&terrain.sight(
        {x:p.x,z:p.z,y:p.y+.42},{x:f.x,z:f.z,y:f.y+.42},.01,.015)===1
      if(encounter){
        const dx=p.x-root.position.x,dz=p.z-root.position.z
        if(!f.speed&&dx*sin(f.yaw)+dz*cos(f.yaw)>.08*d)
          pose.aim=actor.aim.set(dx*cos(f.yaw)-dz*sin(f.yaw),p.y+.41-f.y,dx*sin(f.yaw)+dz*cos(f.yaw)).divideScalar(scale)
        if(!closest||d<closest.d)closest={slot:i,d,point:root.position,move:f.move}
      }
      if(actor.lastCall!=null&&f.signal!==actor.lastCall&&now-actor.callAt>550){
        const take=f.signal&15
        actor.callAt=now
        if(take<=9){
          rig.react(take)
          const side=((p.z-f.z)*sin(own.rotation.y)-(p.x-f.x)*cos(own.rotation.y))/max(.5,d)
          if(d<20)audio.visitor?.(take,clamp(side,-.8,.8),.56*(1-d/20)**2)
        }
      }
      actor.lastCall=f.signal
      if(!actor.active){
        pose.feet.fill(0)
        for(let j=0;j<6;j++)rig.update(t,.04,0,false,f.move,f.age,0,pose)
      }
      rig.update(t,dt,f.speed,!!airborne,f.move,f.age,f.turn,pose)
      actor.active=true
      if(show&&d<29&&!pose.swim&&!airborne)shadow.paint(actor)
    }
    shadow.mesh.instanceMatrix.needsUpdate=true
    return closest
  }
  let enabled=false
  return {
    frame,group,
    hold(){if(local)local[4]=local[5]=0},
    seed(root,m,action,age,area){if(enabled)local=sendPose(root,m,action,age,area,signal,true)},
    call(take){if(enabled)signal=(((signal>>4)+1&4095)<<4)|take},
    share(on){enabled=on===true;link.share(enabled);if(!enabled)local=null},
    play(on){local=null;signal=0;link.play(on)},
    get count(){return link.tracks.size}
  }
}
