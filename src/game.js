import * as T from 'three'
import {makeHummer} from './hummer.js'
import {actions,clamp,centre,getArea,spawn,streets,toward} from './layout.js'
import {readProgress,resolve} from './progress.js'
import {motor} from './physics.js'
import {createCamera} from './camera.js'
import {contactShadow} from './atmosphere.js'
import {lens} from './lens.js'

const {sin,cos,abs,hypot,atan2,min,max,sqrt,PI}=Math
const V=T.Vector3
const playerScale=.71

function underFoot(p,ground){
  if(abs(p.x-29)<6.5&&abs(p.z+92)<14.5)return 'pool'
  if(p.y>ground+.09||hypot(p.x+10,p.z)<12.8)return 'terrace'
  for(const [x,z,u,v,w] of streets){
    const dx=u-x,dz=v-z
    const t=clamp(((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz),0,1)
    if((p.x-x-t*dx)**2+(p.z-z-t*dz)**2<.25*w*w)return 'path'
  }
  return 'grass'
}

function contactRig(cat,world){
  const {scene,terrain}=world
  const p=cat.root.position
  const body=contactShadow(scene,.84,1.52,.57)
  const toes=cat.feet.map(()=>contactShadow(scene,.217,.276,.53))
  const point=new V()
  const feet=new Float32Array(4)
  function sample(jumping){
    if(jumping)return feet.fill(0)
    cat.root.updateMatrix()
    for(let k=0;k<4;k++){
      point.copy(cat.feet[k]).applyMatrix4(cat.root.matrix)
      const y=terrain.floor(point.x,point.z,p.y+.21,.027)
      feet[k]=clamp((y-p.y)/playerScale,-.258,.26)
    }
    return feet
  }
  function place(floor){
    const root=cat.root
    const drop=max(0,p.y-floor)
    body.visible=drop<3.75
    body.rotation.y=root.rotation.y
    body.position.set(p.x,floor+.012,p.z)
    body.material.opacity=.58/(1+drop*3.45)
    body.scale.setScalar(1+drop*.28)
    for(let i=0;i<4;i++){
      const toe=toes[i]
      point.copy(cat.feet[i]).applyMatrix4(root.matrix)
      const y=terrain.floor(point.x,point.z,point.y+.11,.014)
      toe.visible=point.y-y<.37
      toe.material.opacity=clamp(.59-2.3*abs(y-point.y),0,.59)
      toe.position.set(point.x,y+.016,point.z)
      toe.rotation.y=root.rotation.y
    }
  }
  return {sample,place}
}

function trackedMarker(){
  const pin=new V()
  const view=new V()
  const data={}
  return (camera,quest,player)=>{
    const {target,state}=quest,location=resolve(state)
    if(!location||!target)return null
    const kind=state.target.type
    pin.copy(target)
    pin.y+=kind==='cat'?1.08:kind==='stage'?1.44:kind==='perch'?.62:1.22
    view.copy(pin).applyMatrix4(camera.matrixWorldInverse)
    const distance=hypot(pin.x-player.x,pin.z-player.z)
    pin.project(camera)
    const behind=view.z>=-.04
    const offscreen=behind||abs(pin.x)>1||abs(pin.y)>1
    const angle=behind?atan2(max(.5,view.z),view.x):atan2(-pin.y,pin.x*camera.aspect)
    return Object.assign(data,{name:location.name,type:kind,offscreen,distance,angle,x:.5+.5*pin.x,y:.5-.5*pin.y})
  }
}

export async function createGame({canvas,audio,notify,win,draw}){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false})
  const low=(navigator.deviceMemory||8)<4||renderer.capabilities.maxTextureSize<8192||
    (matchMedia('(pointer:coarse)').matches&&(navigator.hardwareConcurrency||4)<=8)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const camera=new T.PerspectiveCamera(48,1,.045,410)
  const optics=lens(renderer,low),pixels=new T.Vector2()
  const cat=await makeHummer()
  const p=cat.root.position,aim=new V(),marker=trackedMarker()
  const pose={feet:null,aim:null,jump:null,shadow:0}
  let world,room,quest,rig,move,contact,active
  let mode='home',action='',age=0,time=0,paused=false,photo=false,allowMotion=true
  let right=0,forward=0,sprint=false,dusk=0,sunset=false,clock=0,animation=0
  let nextIdle=13,idleIndex=0,finishing=false
  let manual=false,lastFrame
  function resize(){
    const width=max(1,innerWidth),height=max(1,innerHeight)
    const budget=low?1100000:2950000
    const scale=min(low?1.44:1.92,devicePixelRatio||1,sqrt(budget/(width*height)))
    renderer.setPixelRatio(scale)
    renderer.setSize(width,height,false)
    renderer.getDrawingBufferSize(pixels)
    optics.resize(pixels.x,pixels.y)
    camera.aspect=width/height
    camera.updateProjectionMatrix()
  }
  addEventListener('resize',resize)
  resize()
  function input(x=0,z=0,run=false){
    right=clamp(x,-1,1);forward=clamp(z,-1,1);sprint=run
  }
  function setAction(next=''){
    action=next
    age=0
    nextIdle=time+13.5+4.2*sin(time*.33)
  }
  function act(next){
    if(!Object.hasOwn(actions,next)||paused||finishing||mode==='home')return false
    if(action===next&&actions[next].duration===Infinity){setAction();return true}
    if(mode==='game'&&(move.state.gripping||move.state.jumping))return false
    if(next==='pounce'){
      if(mode==='game'&&!move.pounce())return false
      audio.effect('takeoff')
    }else if(next==='meow')audio.effect('meow')
    setAction(next)
    return true
  }
  function jump(holding=false){
    if(mode!=='game'||paused||photo||finishing)return
    setAction()
    move.jump(holding)
  }
  function face(){
    if(mode!=='game'||!rig||finishing)return
    const target=quest.target
    rig.face(target?atan2(target.x-p.x,target.z-p.z):cat.root.rotation.y)
  }
  function place(x,z,angle,intro=false){
    input();setAction()
    move.reset(x,z,angle)
    rig.reset(p,intro?0:angle,intro&&allowMotion)
    for(let i=0;i<46;i++)cat.update(time,1/60,0,false,'',0,0)
  }
  function restore(){
    cat.setFur(1)
    cat.scarf(false)
    input();setAction()
    paused=photo=finishing=sunset=false
    dusk=age=time=idleIndex=0
    nextIdle=14
    resize()
  }
  async function start(fresh=false){
    if(!world){
      const [{createWorld},{createAdventure}]=await Promise.all([import('./world.js'),import('./adventure.js')])
      const stage=createWorld(low)
      stage.low=low
      quest=createAdventure(stage,audio,notify,win)
      rig=createCamera(stage,camera)
      contact=contactRig(cat,stage)
      world=stage
    }
    restore()
    world.scene.add(cat.root)
    cat.root.scale.setScalar(playerScale)
    move=motor(cat.root,world.terrain)
    const resume=!fresh&&!!readProgress()
    const {player}=quest.reset(fresh)
    if(resume&&world.terrain.floor(player.x,player.z)<5)place(player.x,player.z,player.angle)
    else place(-9.41,45.85,118*PI/180,true)
    active=rig
    mode='game'
    present()
  }
  async function studio(){
    if(mode==='game')quest.save()
    if(!room)room=(await import('./studio.js')).createStudio(low)
    restore()
    room.enter(cat)
    active=room
    mode='studio'
    present()
  }
  function home(){
    if(mode==='game')quest.save()
    mode='home'
    cancelAnimationFrame(animation)
    animation=0
    input();setAction()
    audio.update(0)
  }
  function setPhoto(on){
    if(mode!=='game'||finishing)return
    input()
    move.releaseJump()
    rig.setPhoto(on)
    photo=on
  }
  function pause(on){
    paused=on
    input()
    if(paused&&mode==='game'){move.releaseJump();quest.save()}
    clock=performance.now()
  }
  function tick(dt){
    time+=dt
    age+=dt
    if(action&&age>actions[action].duration)setAction()
    if(mode==='studio'){
      const params=room.frame(time,dt,camera,cat,action,age)
      audio.update(dt,{purring:action==='purr',surface:'terrace'})
      draw({action})
      return {stage:room,params}
    }
    const moving=!photo&&!finishing&&hypot(right,forward)>.055
    const a=rig.steer?.(moving?right:0,moving?forward:0,dt)??rig.view
    const dx=moving?forward*sin(a)-right*cos(a):0
    const dz=moving?forward*cos(a)+right*sin(a):0
    const m=move.frame(dt,dx,dz,sprint)
    for(const event of m.events)audio.effect(event)
    if((moving||m.jumping)&&action&&action!=='pounce'&&action!=='meow')setAction()
    if(!action&&allowMotion&&!moving&&!photo&&!finishing&&m.idle>9&&time>nextIdle&&!quest.near){
      setAction(['stretch','groom','stretch'][idleIndex++%3])
    }
    quest.update(time,dt,p,action,age,moving,m.jumping,cat.root.rotation.y)
    const ending=quest.endingTime>=0
    if(ending&&!finishing){
      input()
      move.reset(centre.x,centre.z,PI)
      if(action!=='nap')setAction('nap')
    }
    finishing=ending
    dusk=toward(dusk,(sunset||ending)?1:0,allowMotion?2.35:20,dt)
    pose.feet=contact.sample(m.jumping)
    pose.jump=m.jump
    pose.shadow=.105+.66*dusk
    pose.aim=null
    if(quest.aim&&!ending&&!photo){
      aim.copy(quest.aim).sub(p).applyAxisAngle(T.Object3D.DEFAULT_UP,-cat.root.rotation.y).divideScalar(playerScale)
      if(aim.z>-.15)pose.aim=aim
    }
    cat.update(time,dt,m.speed,m.jumping,action,age,m.turn,pose)
    contact.place(m.floor)
    m.action=action;m.moving=moving;m.motion=allowMotion
    const params=rig.frame(time,dt,cat,m,quest.endingTime)
    params.dusk=dusk
    world.update(time,dt,camera,p,action,age,dusk)
    audio.update(dt,{speed:m.speed,purring:action==='purr'||ending,airborne:m.jumping,
      surface:underFoot(p,world.terrain.base(p.x,p.z))})
    draw({state:quest.state,near:quest.near,marker:marker(camera,quest,p),area:getArea(p.x,p.z),action,ending})
    return {stage:world,params}
  }
  function paint(){
    if(!lastFrame)return
    const {stage,params}=lastFrame
    optics.draw(stage.scene,camera,stage.lights.sun,params)
  }
  function animate(now){
    animation=0
    if(manual||mode==='home')return
    if(!paused&&!document.hidden){
      lastFrame=tick(clamp((now-clock)/1000,0,.056))
      paint()
    }
    clock=now
    animation=requestAnimationFrame(animate)
  }
  function present(){
    cancelAnimationFrame(animation)
    clock=performance.now()
    lastFrame=tick(1/60)
    paint()
    if(!manual)animation=requestAnimationFrame(animate)
  }
  async function capture(){
    paint()
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    if(!blob)throw Error('Canvas capture failed')
    const a=document.createElement('a')
    const url=a.href=URL.createObjectURL(blob)
    a.download='Hummer – '+getArea(p.x,p.z)+'.png'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  function track(target){quest.track(target);face()}
  addEventListener('pagehide',()=>{if(mode==='game')quest.save()})
  document.addEventListener('visibilitychange',()=>{clock=performance.now()})
  const game={start,studio,home,pause,input,jump,act,face,setPhoto,capture,track,
    releaseJump:()=>move?.releaseJump(),
    light:()=>sunset=!sunset,
    view:name=>room?.view(name),portrait:()=>rig?.portrait(),snapshot:()=>quest.snapshot(),
    resetPosition:()=>place(spawn.x,spawn.z,spawn.angle),
    motion:enabled=>allowMotion=!!enabled,
    drag:(dx,dy)=>{if(!finishing)active?.drag(dx,dy)},
    zoom:n=>{if(!finishing)active?.zoom(n)},fur:cat.setFur,scarf:cat.scarf}
  // Only the developer server can advance the actual world for repeatable
  // frame captures, checkpoint traversal and input latency tests.
  if(import.meta.env.DEV)window.__hummer={game,cat,camera,renderer,
    get world(){return world},get quest(){return quest},get rig(){return rig},
    get mode(){return mode},get move(){return move},get time(){return time},
    get action(){return action},get paused(){return paused},
    teleport:place,render:paint,
    manual(on=true){manual=on;if(!on)present()},
    simulate(seconds,step=1/60){
      for(let i=0;i<seconds-1e-7;i+=step)lastFrame=tick(min(step,seconds-i))
    }}
  return game
}
