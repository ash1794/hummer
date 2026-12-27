import * as T from 'three'
import {fromSite,onSite} from './campus-props.js'
import {ActorGroup} from './actors.js'
import {panInView} from './audio.js'
import {CAT_SCALE,PLAN} from './scale.js'
import {createCat} from './cat.js'
import {actions} from './actions.js'
import {socialWash} from './social-wash.js'
import {cats,centre,clamp,toward,wrap} from './layout.js'

const {PI,abs,max,min,hypot,sin,cos,atan2}=Math
const distance=(a,b)=>hypot(a.x-b.x,a.z-b.z)

// Resting directions face the approaches to each friend's favourite spot.
// The short reply plays before departure. A delayed call leaves room for
// Hummer's own voice, and a roll always gets to finish right side up.
const clip=id=>[id,actions[id].duration]
const habits=[
  {scale:.72,facing:PI,pace:3.78,seat:[.886,.565],angle:3.492,sleep:1.65,
    rest:[['sit',6.4],['',1.8]],
    idle:[['sit',5.2],['',2.3],clip('groom'),['',2]],
    hello:[['',.25],['meow',1.05]],reply:[['',.72],['meow',1.05]]},
  {scale:.76,facing:1.68,pace:3.45,seat:[-1.659,-0.292],angle:1.867,sleep:.76,
    rest:[['sit',4.1],['purr',3.4]],
    idle:[['purr',3.7],['sit',5.4],['nap',7.1],['',.6],clip('stretch'),['',1.4]],
    hello:[['sit',.75],['purr',2.4]],approach:true,
    reply:[['',1.93],['purr',1.21],['meow',1.05]]},
  {scale:.68,facing:-.32,pace:4.32,seat:[0.551,2.524],angle:3.182,sprawl:true,sleep:1.84,
    rest:[['sit',5],clip('stretch'),['',.9]],
    idle:[['',3.25],clip('stretch'),['',2.1],clip('pounce'),['',2.2],['sit',3.25]],
    hello:[['',.38],clip('pounce')],reply:[clip('pounce'),['meow',1.05]]},
  {scale:.735,facing:-.19,pace:3.56,seat:[-0.755,2.344],angle:2.117,sleep:.38,
    rest:[['sit',3.65],['nap',7.85]],
    idle:[['nap',11.6],['',.8],clip('groom'),['sit',2.8]],
    hello:[['sit',2.2]],reply:[['',.42],['meow',1.05]]},
  {scale:.712,facing:-1.7,pace:3.85,seat:[-2.314,1.249],angle:1.670,sprawl:true,sleep:1.27,
    rest:[['sit',5.7],clip('groom')],
    idle:[clip('groom'),['',2.7],clip('roll'),['',2.4],['sit',4.6]],
    hello:[['',.87],clip('roll')],reply:[clip('roll'),['meow',1.05]]}
]

// Remove the grid zigzags only along clear segments. Test a rounded corner
// at the same paw clearance before accepting it in place of a sharp turn.
function walkToStage(world,from,to,player) {
  const {floor,base}=world.terrain
  const clear=(a,b)=>{
    const n=Math.ceil(distance(a,b)/.18)
    for(let i=0;i<=n;i++) {
      const t=i/max(1,n),x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t
      if(floor(x,z,Infinity,.43)>.28)return false
      // The curved stone seats are part of the ground, so floor's box
      // margin alone cannot keep the whole cat inside the narrow aisle.
      if(abs(x-centre.x)<14*PLAN && abs(z-centre.z)<14*PLAN &&
        max(base(x+.42,z),base(x-.42,z),base(x,z+.42),base(x,z-.42))>.28)return false
    }
    return true
  }
  const aisle={x:centre.x,z:centre.z+(from.z<centre.z?-5:5)*PLAN}
  const raw=[{x:from.x,z:from.z},...world.route(from,aisle)]
  if(distance(raw.at(-1),aisle)>.001)raw.push(aisle)
  const path=[raw[0]]
  for(let i=0;i<raw.length-1;){
    let j=raw.length-1
    while(j>i+1 && !clear(raw[i],raw[j]))j--
    if(distance(raw[i],raw[j])>.001)path.push(raw[j])
    i=j
  }
  // Fan out inside the stage before settling down. The outside cats then
  // arrive from behind the semicircle, clear of friends already resting.
  const side=to.x-centre.x
  if(aisle.z>centre.z && abs(side)>1) {
    path.push({x:centre.x+side*1.29,z:centre.z+4.8-.39*abs(side)})
  }
  path.push(to)
  // Hummer is often standing directly between Chai and the amphitheatre.
  // Sample where he actually is at departure and go around his shoulder.
  let lead=1
  while(lead<path.length-1 && distance(from,path[lead])<8)lead++
  const before=path[lead-1],after=path[lead]
  const join=blend(before,after,min(1,(8-distance(from,before))/distance(before,after)))
  const d=distance(from,join)
  const dx=(join.x-from.x)/d,dz=(join.z-from.z)/d
  const x=player.x-from.x,z=player.z-from.z
  const ahead=x*dx+z*dz, lateral=x*dz-z*dx
  if(ahead>.12 && ahead<min(d,6) && abs(lateral)<1.25) {
    const offset=(s,w)=>({x:from.x+dx*s+dz*w,z:from.z+dz*s-dx*w})
    for(const pass of [1,-1]) {
      const w=lateral+(lateral<0?1:-1)*pass*1.6
      const a=offset(max(.18,ahead-.58),w),b=offset(min(d,ahead+.57),w)
      if(clear(from,a) && clear(a,b) && clear(b,join)) {
        path.splice(1,lead-1,a,b,join)
        break
      }
    }
  }
  const round=[]
  function blend(a,b,u) {
    return {x:a.x+(b.x-a.x)*u,z:a.z+(b.z-a.z)*u}
  }
  for(let i=1;i<path.length-1;i++){
    const a=path[i-1],b=path[i],c=path[i+1]
    const back=distance(a,b),next=distance(b,c)
    let r=min(1.75,back*.43,next*.43)
    for(;r>.19;r*=.5) {
      const entry=blend(b,a,r/back),exit=blend(b,c,r/next)
      const arc=[entry]
      for(let k=1;k<=6;k++) {
        const u=k/6
        const p=blend(blend(entry,b,u),blend(b,exit,u),u)
        if(!clear(arc.at(-1),p))break
        arc.push(p)
      }
      if(arc.length===7){round.push(...arc);break}
    }
    if(r<=.19)round.push(b)
  }
  round.push(to)
  return round
}

// One soft body shadow and four smaller contact patches, all in one draw.
// The paw positions come from the animated joints, including raised paws.
export function catShadows(scene,terrain) {
  const side=48,data=new Uint8Array(side*side*4)
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const a=(2*x+1)/side-1,b=(2*y+1)/side-1,k=4*(y*side+x)
    data[k]=data[k+1]=data[k+2]=255
    data[k+3]=Math.round(max(0,1-a*a-b*b)**2.85*171)
  }
  const tex=new T.DataTexture(data,side,side)
  tex.magFilter=tex.minFilter=T.LinearFilter
  tex.needsUpdate=true
  const mat=new T.MeshBasicMaterial({color:0x16151a,map:tex,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetUnits:-1})
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(2,2).rotateX(-PI/2),mat,cats.length*5)
  mesh.name='Paws on the ground'
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  const m=new T.Matrix4()
  function stamp(x,y,z,width,length,s,c,slopeX=0,slopeZ=0) {
    m.set(c*width,0,s*length,x,
      (slopeX*c-slopeZ*s)*width,1,(slopeX*s+slopeZ*c)*length,y+.00075,
      -s*width,0,c*length,z,0,0,0,1)
    mesh.setMatrixAt(mesh.count++,m)
  }
  function paint(f) {
    const {root,feet}=f.rig, body=root.children[0],p=root.position
    const size=f.scale,s=sin(root.rotation.y),c=cos(root.rotation.y)
    const h=terrain.floor(p.x,p.z)
    const finish=f.pose.terrain?.floorFinish??0
    const slopeX=(terrain.base(p.x+.15,p.z)-terrain.base(p.x-.15,p.z))/.3
    const slopeZ=(terrain.base(p.x,p.z+.15)-terrain.base(p.x,p.z-.15))/.3
    const spread=size*clamp(1-.6*(p.y-h),.48,1)
    const offset=body.position.x*size
    stamp(p.x+offset*c,h===0?finish:h,p.z-offset*s,spread*.623,spread*1.23,s,c,slopeX,slopeZ)
    const tilt=body.rotation.z
    for(let i=0;i<4;i++) {
      const pad=feet[i],dx=(pad.x*cos(tilt)-pad.y*sin(tilt))*size+offset,dz=pad.z*size
      const x=p.x+c*dx+s*dz,z=p.z-s*dx+c*dz
      const floor=terrain.floor(x,z,h+.28,.015)
      f.pose.feet[i]=(floor-h)/size
      const y=p.y+(pad.y*cos(tilt)+pad.x*sin(tilt)+body.position.y)*size
      const weight=size*clamp(1-(y-floor)*6.2,0,1)
      if(weight>.05)stamp(x,floor===0?finish:floor,z,.209*weight,.258*weight,s,c,slopeX,slopeZ)
    }
  }
  return {mesh,paint}
}

function turn(f,goal,dt,rate) {
  const e=f.rig.root.rotation
  const change=clamp(wrap(goal-e.y),-rate*dt,rate*dt)
  e.y+=change
  return change/max(.001,rate*dt)
}

export function createFriends(world,audio,camera) {
  const group=new ActorGroup()
  group.name='Sunset catnap'
  world.scene.add(group)
  const shadow=catShadows(group,world.terrain)
  const friends=cats.map((home,index)=>{
    const {seat,scale:size}=habits[index],rig=createCat(home.variant)
    const ratio=CAT_SCALE/.71,scale=size*ratio
    const destination={x:centre.x+seat[0]*ratio,z:centre.z+seat[1]*ratio}
    rig.root.name=home.name
    rig.root.scale.setScalar(scale)
    group.add(rig.root)
    return {index,home,rig,scale,destination,personality:habits[index],p:rig.root.position,
      facing:habits[index].facing+(home.ledge?.yaw??0),
      seatAngle:habits[index].angle,aim:new T.Vector3(),
      pose:{aim:null,feet:new Float32Array(4)},queue:[]}
  })
  let previousAction='',previousAge=0

  function place(f,atStage) {
    const point=atStage?f.destination:f.home.ledge??f.home
    f.p.set(point.x,world.terrain.floor(point.x,point.z),point.z)
    f.rig.root.rotation.y=atStage?f.seatAngle:f.facing
    f.rig.root.visible=true
    f.rig.root.scale.setScalar(f.scale)
    f.pose.aim=null
    f.pose.blink=0
    f.pose.feet.fill(0)
    f.queue.length=0
    Object.assign(f,{phase:atStage?'stage':'home',path:null,step:0,speed:0,idle:0,
      seen:false,attention:0,wait:0,callWait:0,action:'',age:0,limit:0,elapsed:0,drop:null})
    const first=atStage?'sit':f.personality.idle[0][0]
    // Let the joints relax into their initial pose before the first frame.
    for(let j=-12;j<0;j++)f.rig.update(j*.05,.05,0,false,first,0)
  }
  function reset(state) {
    previousAction='';previousAge=0
    for(const f of friends)place(f,state.friends.includes(f.index))
    shadow.mesh.count=0
  }
  function gather() {
    for(const f of friends){
      if(f.phase!=='stage')place(f,true)
      f.rig.root.rotation.y=f.seatAngle
    }
  }
  function nearest(p) {
    let best=null
    for(const f of friends)if(f.phase==='home') {
      const d=distance(p,f.p)
      if(!best || d<best.distance)best={index:f.index,point:f.p,distance:d}
    }
    return best
  }
  function react(f,sequence) {
    f.queue=sequence.slice()
    if(f.action!=='roll' && f.action!=='pounce')f.limit=0
    else if(sequence[0][0]===f.action)f.queue.shift()
  }
  function invite(index) {
    const f=friends[index]
    if(!f || f.phase!=='home')return
    f.phase='reply'
    f.step=0
    react(f,f.personality.reply)
  }
  // Toofan decides to close the last few steps after Hummer purrs.
  // Credit the invitation immediately. He can stop short at a table,
  // or let a player who has already left the Dhaba get on their way.
  function approach(f,player,range,dt){
    const age=f.age
    f.pose.blink=.89*Math.sin(PI*clamp((age-.055)/.44,0,1))**2
    const gap=range-2.43*f.scale
    const heading=f.rig.root.rotation.y
    const fx=sin(heading),fz=cos(heading)
    const alignment=((player.x-f.p.x)*fx+(player.z-f.p.z)*fz)/max(range,.01)
    const window=clamp((age-.27)/.28,0,1)*clamp((1.83-age)/.43,0,1)
    const willing=range<4.2&&abs(player.y-f.p.y)<.35&&gap>.01
    const pace=willing?min(1.78,4.8*gap)*clamp((alignment-.81)/.17,0,1)*window:0
    f.speed=toward(f.speed,pace,7.8,dt)
    const step=min(max(0,gap),f.speed*dt)
    if(!step)return
    const x=f.p.x+step*fx,z=f.p.z+step*fz
    if(abs(world.terrain.floor(x,z,Infinity,.33)-f.p.y)>.06){
      f.speed=0
      return
    }
    f.p.x=x
    f.p.z=z
  }
  function trot(f,dt) {
    const point=f.path[f.step]
    const heading=atan2(point.x-f.p.x,point.z-f.p.z)
    // Hold the last look, turn the shoulders, then push off on the path.
    f.age+=dt
    if(f.age<.16)return 0
    const takingOff=f.age<.95
    const turning=turn(f,heading,dt,takingOff?4.7:8.8)
    const angle=abs(wrap(heading-f.rig.root.rotation.y)), d=distance(f.p,f.destination)
    const pace=min(f.personality.pace,Math.sqrt(13*d))*clamp((takingOff?1.1:1.58)-angle,0,1)
    f.speed=toward(f.speed,pace,takingOff?6.4:13,dt)
    let travel=f.speed*dt
    while(travel>0) {
      const next=f.path[f.step],gap=distance(next,f.p)
      if(gap>travel) {
        f.p.x+=(next.x-f.p.x)*travel/gap
        f.p.z+=(next.z-f.p.z)*travel/gap
        break
      }
      travel-=gap
      f.p.x=next.x;f.p.z=next.z
      if(++f.step===f.path.length) {
        f.phase='stage';f.path=null;f.speed=0;f.idle=0
        f.action='';f.age=0;f.limit=.6;f.wait=1
        break
      }
    }
    return turning
  }

  function leave(f,player){
    f.path=walkToStage(world,f.p,f.destination,player)
    f.phase='trot';f.speed=0
    f.action='';f.age=0
  }
  // Footnote crosses to the sunlit edge and hops down before joining the
  // walking grid. Use the side opposite Hummer so their tails stay clear.
  function descend(f,dt,player){
    const shelf=f.home.ledge,side=f.drop.side
    const t=f.drop.time+=dt
    const yaw=turn(f,shelf.yaw+Math.atan2(1.19*side,shelf.depth/2),dt,5.7)
    const a=clamp((t-.24)/.634,0,1),u=a*a*(2-a)
    const flight=Math.max(0,t-.874),fall=clamp(flight/.599,0,1)
    const point=onSite(shelf,side*1.19*(u+.47*fall),shelf.depth/2*u+1.69*fall)
    f.p.set(point.x,shelf.h*(1-fall*fall)+.56*fall*(1-fall),point.z)
    f.speed=a>0?3.1:0
    if(fall===1){f.drop=null;leave(f,player)}
    return yaw
  }
  function act(f,range,player) {
    const {personality}=f
    if(f.phase==='reply' && !f.queue.length) {
      if(f.home.ledge){
        f.phase='descend';f.action='';f.age=0
        f.drop={side:fromSite(f.home.ledge,player.x,player.z).s>0?-1:1,time:0}
      }else leave(f,player)
      return
    }
    const idle=f.phase==='stage'?personality.rest:personality.idle
    const [name,duration]=f.queue.shift() || idle[f.idle++%idle.length]
    f.action=name;f.age=0;f.limit=duration
    if(name==='meow' && range<13) {
      const pan=panInView(camera,player,f.p,3,.78)
      audio.effect('meow',pan,.78*(1-range/14))
    }
  }
  function update(t,dt,player,action,actionTime,endingTime=-1) {
    dt=clamp(dt,0,.1)
    const call=action==='meow' && (previousAction!==action || actionTime<previousAge)
    previousAction=action;previousAge=actionTime
    const answer=call?nearest(player):null
    shadow.mesh.count=0
    for(const f of friends) {
      const range=distance(f.p,player), profile=f.personality
      const stage=f.phase==='stage', ending=stage && endingTime>=0
      f.attention=max(0,f.attention-dt)
      f.wait=max(0,f.wait-dt)
      f.callWait=max(0,f.callWait-dt)
      if(f.phase==='home') {
        if(range>10)f.seen=false
        if(answer?.index===f.index && range<10 && !f.callWait) {
          react(f,[['',.87+f.index*.07],['meow',1.05]])
          f.attention=4.4;f.wait=14;f.callWait=3.5;f.seen=true
        } else if(range<5.6 && !f.seen && !f.wait) {
          react(f,profile.hello)
          f.seen=true;f.attention=3;f.wait=17
        }
      }
      if(stage&&!ending)f.pose.blink=0
      if(ending) {
        const sleeping=endingTime>=profile.sleep
        f.action=sleeping?(profile.sprawl?'loaf':'nap'):'sit'
        if(profile.sprawl)f.pose.blink=clamp((endingTime-profile.sleep-.76)*1.7,0,1)
        f.age=max(0,endingTime-profile.sleep)
        f.limit=3.2
      } else if(f.phase!=='trot'&&f.phase!=='descend') {
        f.age+=dt
        if(f.age>=f.limit)act(f,range,player)
      }
      const watches=!ending && (f.phase==='reply' || range<(stage?4:6.7) || f.attention>0)
      const look=atan2(player.x-f.p.x,player.z-f.p.z)
      const goal=stage?f.seatAngle:watches && range>.68?look:f.facing
      const turning=f.phase==='trot'?trot(f,dt):f.phase==='descend'?descend(f,dt,player):
        f.action==='roll'||f.action==='nap'?0:turn(f,goal,dt,watches?2.9:1.3)
      if(profile.approach&&f.phase==='reply'){
        if(!f.action)approach(f,player,range,dt)
        else{f.speed=0;f.pose.blink=0}
      }
      const jump=f.action==='pounce'?clamp((f.age-.12)/.4,0,1):0
      if(!f.drop)f.p.y=world.terrain.floor(f.p.x,f.p.z)+.83*jump*(1-jump)
      const visible=range<78
      f.rig.root.visible=visible
      f.elapsed+=dt
      if(!visible)continue
      // Taper only the distant silhouette in the last few metres of draw range.
      const far=clamp((78-range)/10,0,1)
      if(far<1||f.rig.root.scale.x!==f.scale)f.rig.root.scale.setScalar(f.scale*far*far*(3-2*far))
      if(range<35 || f.elapsed>=.084) {
        const {p,scale,rig,pose}=f
        if(watches && (f.phase!=='trot'||f.age<.38) && !f.drop && range>.4) {
          const c=cos(rig.root.rotation.y),s=sin(rig.root.rotation.y)
          const x=player.x-p.x,z=player.z-p.z
          const eye=(action==='nap'?.46:action==='roll'?.69:1.23)*CAT_SCALE
          pose.aim=f.aim.set((x*c-z*s)/scale,(player.y+eye-p.y)/scale,(x*s+z*c)/scale)
        } else pose.aim=null
        const falling=f.drop?.time>.874
        pose.jump=falling?{phase:'fall',u:(f.drop.time-.874)/.599,vy:-9*(f.drop.time-.874)}:null
        rig.update(t,f.elapsed,f.speed/9.25,falling||jump>0&&jump<1,f.action,f.age,turning,pose)
        f.elapsed=0
      }
      if(range<35)shadow.paint(f)
    }
    shadow.mesh.instanceMatrix.needsUpdate=true
  }
  // Chai saves the place immediately to Hummer's right in the final nap.
  const wash=socialWash(friends[0].rig)
  return {reset,update,invite,gather,nearest,wash}
}
