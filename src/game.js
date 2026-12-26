import * as T from 'three'
import {PLAN, CAT_SCALE} from './scale.js'
import {combos,scoreContext,scarves} from './combos.js'
import {temperament} from './temperament.js'
import {makeHummer,prepareHummer} from './hummer.js'
import {sideWashDuration} from './side-wash.js'
import {visitors} from './visitors.js'
import {actions,clamp,centre,getArea,spawn,streets,surfaces,toward} from './layout.js'
import {readProgress,resolve} from './progress.js'
import {motor} from './physics.js'
import {perchDuration,perchSite} from './perch-rest.js'
import {fieldRoll} from './field-roll.js'
import {butterflyPlay} from './butterfly-play.js'
import {createCamera} from './camera.js'
import {contactShadow} from './atmosphere.js'
import {lens} from './lens.js'

const {sin,cos,abs,hypot,atan2,min,max,sqrt,PI}=Math
const V=T.Vector3
const playerScale=CAT_SCALE

function underFoot(p,ground){
  const pool=surfaces.pool
  if(abs(p.x-pool.x)<pool.w/2&&abs(p.z-pool.z)<pool.d/2)return 'pool'
  if(p.y>ground+.09||hypot(p.x-centre.x,p.z-centre.z)<12.8*PLAN)return 'terrace'
  for(const [x,z,u,v,w] of streets){
    const dx=u-x,dz=v-z
    const t=clamp(((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz),0,1)
    if((p.x-x-t*dx)**2+(p.z-z-t*dz)**2<.25*w*w)return 'path'
  }
  return 'grass'
}

// Some hard playing surfaces share the lawn's scoring rules. Choose the
// existing foley separately so points and available moves stay unchanged.
const hardCourts=[surfaces.basketball,surfaces.volleyball,surfaces.food]
export function pawSurface(p,terrain,ground=underFoot(p,terrain.base(p.x,p.z))){
  if(terrain.indoor)return 'terrace'
  if(ground==='pool')return terrain.water(p.x,p.z)?'pool':'terrace'
  if(ground==='grass')for(const court of hardCourts)
    if(abs(p.x-court.x)<court.w/2&&abs(p.z-court.z)<court.d/2)return 'path'
  return ground
}

export function movementSounds(audio,m,p,terrain){
  for(const event of m.events){
    // Resolve the material on the frame the paws touch down. The previous
    // frame can still be above the floor or over a different surface.
    if(event!=='land')audio.effect(event)
    else if(m.swimPhase==='splash')audio.effect('splash')
    else audio.effect('land',0,1,null,pawSurface(p,terrain))
  }
}

function contactRig(cat,world){
  const {scene,terrain}=world
  const p=cat.root.position
  const body=contactShadow(scene,1.38*playerScale,2.36*playerScale,.58)
  const toes=cat.feet.map(()=>contactShadow(scene,.43*playerScale,.527*playerScale,.65))
  const point=new V(),bodyCenter=new V(),detail=cat.root.children[0]
  // Contact sits just above the receiver. A centimetre here paints a
  // dark stripe across a planted paw at the height of a low camera.
  const lift=.00065
  for(const [i,s] of [body,...toes].entries()){
    s.name=i?'Hummer paw contact '+i:'Hummer body contact'
    s.material.polygonOffset=true
    s.material.polygonOffsetUnits=-1
  }
  const spine=detail.skeleton.getBoneByName('Spine')
  const feet=new Float32Array(4)
  function sample(jumping){
    if(jumping)return feet.fill(0)
    cat.root.updateMatrix()
    detail.updateMatrix()
    for(let k=0;k<4;k++){
      point.copy(cat.feet[k]).applyMatrix4(detail.matrix).applyMatrix4(cat.root.matrix)
      const y=terrain.floor(point.x,point.z,p.y+.166,.014)
      feet[k]=clamp((y-p.y)/playerScale,-.258,.26)
    }
    return feet
  }
  function place(floor,swim=0,bank,perch){
    cat.contactPlane.value.set(swim>.075?-100:floor,perch?.nx??0,perch?.nz??0,perch?.lip??1)
    if(swim>.075){
      body.visible=false
      for(const toe of toes)toe.visible=false
      return
    }
    const root=cat.root
    const drop=max(0,p.y-floor)
    body.visible=drop<3.75
    body.rotation.set(0,root.rotation.y+(perch?detail.rotation.y:0),0)
    root.updateMatrix();detail.updateMatrix()
    spine.updateMatrix()
    bodyCenter.set(0,0,.478).applyMatrix4(spine.matrix).applyMatrix4(detail.matrix).applyMatrix4(root.matrix)
    body.position.set(bodyCenter.x,floor+lift,bodyCenter.z)
    if(bank){
      body.position.y=terrain.base(bodyCenter.x,bodyCenter.z)+lift
      body.quaternion.premultiply(bank.shadow)
    }
    const settled=clamp((.79-(bodyCenter.y-p.y)/playerScale)/.45,0,1)
    body.material.opacity=(.54+.19*settled)/(1+drop*3.45)
    body.scale.setScalar(1+drop*.28)
    for(let i=0;i<4;i++){
      const toe=toes[i]
      point.copy(cat.feet[i]).applyMatrix4(detail.matrix).applyMatrix4(root.matrix)
      const y=terrain.floor(point.x,point.z,point.y+.11,.014)
      toe.visible=point.y-y<.37
      toe.material.opacity=clamp(.79-3.62*abs(y-point.y),0,.79)
      toe.position.set(point.x,y+lift,point.z)
      toe.rotation.set(0,root.rotation.y,0)
      if(bank)toe.quaternion.premultiply(bank.shadow)
    }
  }
  return {sample,place}
}

function trackedMarker(cat){
  const pin=new V()
  const view=new V()
  // Reuse the live rig, including its turned head, crouch and jump. The
  // screen radii are fractions of the viewport height, independent of DPR.
  const joints=['Head','Ribcage','Spine'].map(name=>cat.body.skeleton.getBoneByName(name))
  const data={subject:joints.map(()=>({}))}
  const previous=new V(),heading=new V()
  let stageRange
  return (camera,quest,player,dt,resting)=>{
    const {target,state}=quest,location=resolve(state)
    if(!location||!target){stageRange=undefined;return null}
    const kind=state.target.type
    // The HUD and face-trail command must aim down the same passage.
    // Keep the range to the destination even when the pin leads to a turn.
    const next=quest.waypoint??target
    pin.set(next.x,next.y??player.y,next.z)
    pin.y+=next!==target?.56:kind==='room'?1.28:kind==='cat'?.612:kind==='stage'?1.044:kind==='perch'?.488:.82
    view.copy(pin).applyMatrix4(camera.matrixWorldInverse)
    let distance=quest.walkDistance??hypot(target.x-player.x,target.z-player.z)
    if(kind==='stage'){
      // Preserve real forward and reverse travel. Soften only the small
      // range jumps when the route grid picks another side of a corner.
      if(stageRange!==undefined&&previous.distanceToSquared(player)<4){
        const advance=(player.x-previous.x)*heading.x+(player.z-previous.z)*heading.z
        const estimate=stageRange-advance
        const delta=distance-estimate
        if(abs(delta)<7&&distance>3)
          distance=estimate+clamp(delta*(1-Math.exp(-dt*4)),-dt*3,dt*3)
      }
      heading.set(next.x-player.x,0,next.z-player.z).normalize()
      previous.copy(player)
      stageRange=distance
    }else stageRange=undefined
    pin.project(camera)
    const behind=view.z>=-.04
    const offscreen=behind||abs(pin.x)>1||abs(pin.y)>1
    const angle=behind?atan2(max(.5,view.z),view.x):atan2(-pin.y,pin.x*camera.aspect)
    const focal=.5*playerScale*camera.projectionMatrix.elements[5]
    for(let i=0;i<joints.length;i++){
      const region=data.subject[i]
      joints[i].getWorldPosition(view).applyMatrix4(camera.matrixWorldInverse)
      region.radius=focal*(i?.37:.5)/max(.1,-view.z)
      view.applyMatrix4(camera.projectionMatrix)
      region.x=.5+.5*view.x
      region.y=.5-.5*view.y
    }
    return Object.assign(data,{name:location.name,type:kind,resting,offscreen,distance,angle,dt,x:.5+.5*pin.x,y:.5-.5*pin.y})
  }
}

const campusFiles=()=>Promise.all([import('./world.js'),import('./adventure.js'),import('./rooms/index.js')])
const studioFiles=()=>import('./studio.js')

// Start only the selected scene. Both it and Hummer's markings can load
// while the coat is in flight. Module imports are reused by start and studio.
export function prepareScene(next,bytes,progress){
  return Promise.all([next==='studio'?studioFiles():campusFiles(),bytes&&prepareHummer(bytes,progress)])
}

export async function createGame({canvas,audio,notify,win,draw,sharing}){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false})
  const low=(navigator.deviceMemory||8)<4||renderer.capabilities.maxTextureSize<8192||
    (matchMedia('(pointer:coarse)').matches&&(navigator.hardwareConcurrency||4)<=8)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const camera=new T.PerspectiveCamera(48,1,.026,735)
  const optics=lens(renderer,low),pixels=new T.Vector2()
  const cat=await makeHummer(low),peers=visitors(audio,camera)
  peers.share(sharing?.allowed()===true)
  const p=cat.root.position,aim=new V(),marker=trackedMarker(cat)
  const pose={feet:null,aim:null,jump:null,shadow:0},play=butterflyPlay()
  let world,room,quest,rig,move,contact,active,campus,entry,places,doorHold=0,entryTime=-1
  let mode='home',action='',age=0,time=0,paused=false,photo=false,allowMotion=true
  let right=0,forward=0,sprint=false,dusk=0,sunset=false,clock=0,animation=0
  let wet=0,coatStep=0
  let bank=null
  let carriedAction=false,carriedJump=false
  let nextIdle=9,manualGrooms=0,automatic=false,finishing=false
  let run,manual=false,lastFrame,free=false,voice=temperament(),groomSide=1
  let practice=false,preferredRoam=false
  try{preferredRoam=localStorage.getItem('hummer.roam')==='on'}catch{}
  function roam(on){
    if(practice)return false
    if(on&&!free)run?.finish()
    // Keep the pose and momentum, but resume Adventure with no move in
    // progress. Both the compass and journal tracking come through here.
    if(free&&!on){
      carriedAction=!!action&&!automatic
      carriedJump=true
    }
    preferredRoam=free=!!on
    try{localStorage.setItem('hummer.roam',free?'on':'off')}catch{}
    return free
  }
  function resize(){
    const width=max(1,innerWidth),height=max(1,innerHeight)
    const budget=low?1100000:2950000
    const scale=min(low?1.44:1.92,max(low?1:1.18,devicePixelRatio||1),sqrt(budget/(width*height)))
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
  function benchRest(){
    return mode==='game'&&!entry&&!photo&&allowMotion&&!quest.near&&!move.state.jump&&move.state.speed<.01
      ?perchSite(cat.root,world.terrain):null
  }
  function setAction(next='',self=false,seat=null){
    pose.perch=next==='loaf'&&!self?benchRest():seat
    carriedAction=false
    automatic=self
    bank=null
    if(next==='groom'){
      if(self)groomSide*=-1
      cat.washSide?.(self?groomSide:1,self?0:manualGrooms++%4)
    }
    action=next
    age=0
    nextIdle=time+8.7+1.66*sin(time*.33)
  }
  function act(next){
    if(!Object.hasOwn(actions,next)||paused||finishing||mode==='home')return false
    // A prompted retry must work on the first press, even if Hummer is
    // still asleep, rolling or calling from the other mode.
    const retry=carriedAction&&!free&&!entry&&quest.near?.action===next
    const repeat=action===next&&!retry
    if(repeat&&next==='roll')return true
    if(repeat&&actions[next].duration===Infinity){setAction();return true}
    if(mode==='game'&&(move.state.gripping||move.state.jumping||move.state.swimPhase))return false
    if(next==='pounce'){
      if(mode==='game'&&!move.pounce())return false
      audio.effect('takeoff')
    }else if(next==='meow'){
      const greeting=mode==='game'&&!entry&&!free&&quest.near?.action==='meow'
      if(greeting&&repeat&&age<.58)return true
      const reply=voice(time,greeting,action==='loaf'||action==='nap')
      if(reply===-2)return true
      cat.react?.(reply)
      if(mode==='game'&&!free&&(reply<0||reply===9))run.declined()
      if(reply<0)return true
      if(mode==='game')peers.call(reply)
      audio.effect('meow',0,1,reply)
      if(reply===9)return true
    }
    setAction(next)
    if(next==='roll'&&mode==='game'&&!entry&&!photo&&allowMotion&&!quest.near&&
       !move.state.jump&&move.state.speed<.01&&underFoot(p,move.state.floor)==='grass')
      bank=fieldRoll(cat.root,world.terrain)
    if(mode==='game'&&!free&&!photo)run.start(next,!entry&&quest.near?.action===next?quest.near:null)
    return true
  }
  function jump(holding=false){
    if(mode!=='game'||paused||photo||finishing)return
    setAction()
    if(move.state.jump?.phase!=='gather')carriedJump=free
    move.jump(holding)
  }
  function face(){
    if(mode!=='game'||!rig||finishing)return
    const target=entry||(free&&quest.state.target?.type!=='room')?null:quest.bearing()
    rig.face(target?atan2(target.x-p.x,target.z-p.z):cat.root.rotation.y)
  }
  function place(x,z,angle,intro=false){
    input();setAction()
    play.reset()
    move.reset(x,z,angle)
    rig.reset(p,intro?0:angle,intro&&allowMotion)
    const rest={terrain:world.terrain}
    for(let i=0;i<46;i++)cat.update(time,1/60,0,false,'',0,0,rest)
  }
  function stage(area){
    world=area
    world.scene.add(cat.root)
    cat.root.scale.setScalar(playerScale)
    move=motor(cat.root,world.terrain)
    contact=world.contact??=contactRig(cat,area)
    active=rig=world.rig??=createCamera(area,camera)
    pose.terrain=world.terrain
    if(allowMotion&&mode==='game'&&!manual){
      canvas.animate([{opacity:.13},{opacity:1}],{duration:235,easing:'ease-out'})
    }
    doorHold=0
    entryTime=time
  }
  function door(){
    if(practice||mode!=='game'||paused||finishing||photo||move.state.jumping||move.state.gripping)return false
    if(entry){
      const {x,z,angle}=entry.outside
      entry=null
      stage(campus)
      place(x,z,angle)
    }else{
      const portal=places.find(p)
      if(!portal)return false
      const inside=portal.getRoom()
      quest.visit(portal.index)
      entry=portal
      stage(inside)
      place(0,9.53,PI)
    }
    return true
  }
  function cycleBandana(index){
    if(mode!=='game'||!Number.isInteger(index))return false
    const {purse}=quest.state
    if(!scarves[index]||purse.coins<scarves[index].cost)return false
    purse.worn=purse.worn===index?-1:index
    cat.scarf(purse.worn>=0,scarves[purse.worn]?.color)
    quest.save()
    if(paused)paint()
    return true
  }
  function restore(){
    wet=coatStep=0
    cat.contactPlane.value.set(0,0,0,1)
    cat.setFur(1)
    cat.scarf(false)
    input();setAction()
    paused=photo=finishing=sunset=false
    dusk=age=time=manualGrooms=0
    nextIdle=8.7
    automatic=false
    voice=temperament()
    resize()
  }
  async function start(fresh=false,soloLine=false){
    if(!campus){
      const [{createWorld},{createAdventure},{doorways}]=await campusFiles()
      campus=createWorld(low)
      campus.low=low
      quest=createAdventure(campus,audio,notify,win,camera)
      places=doorways(low)
    }
    restore()
    entry=null
    stage(campus)
    practice=soloLine
    free=preferredRoam&&!practice
    const resume=!practice&&!fresh&&!!readProgress()
    const {player,purse}=quest.reset(fresh,practice)
    cat.scarf(purse.worn>=0,scarves[purse.worn]?.color)
    run=combos(purse,quest.save,(kind,amount)=>{
      if(kind==='bank'||kind==='unlock')audio.effect('wallet',0,amount>10?.86:.55)
      if(kind==='move')audio.effect('coin',0,.58)
    })
    if(practice)place(campus.lawnSpot.x+3.4,campus.lawnSpot.z+.3,-PI/2)
    else if(resume&&world.terrain.floor(player.x,player.z)<5)place(player.x,player.z,player.angle)
    else place(spawn.x,spawn.z,154*PI/180,true)
    active=rig
    mode='game'
    peers.play(!practice)
    present()
  }
  async function studio(){
    peers.play(false)
    if(mode==='game'){run.finish();quest.save()}
    if(!room)room=(await studioFiles()).createStudio(low)
    restore()
    room.enter(cat)
    active=room
    mode='studio'
    present()
  }
  function home(){
    peers.play(false)
    if(mode==='game'){run.finish();quest.save()}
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
    if(on)peers.hold()
    input()
    if(paused&&mode==='game'){move.releaseJump();quest.save()}
    clock=performance.now()
  }
  function tick(dt){
    time+=dt
    age+=dt
    if(action&&!automatic&&age>actions[action].duration)setAction()
    if(mode==='studio'){
      const params=room.frame(time,dt,camera,cat,action,age)
      audio.update(dt,{purring:action==='purr',surface:'terrace'})
      draw({action})
      return {stage:room,params}
    }
    const moving=!photo&&!finishing&&hypot(right,forward)>.055
    const a=rig.steer(moving?right:0,moving?forward:0,dt)
    const dx=moving?forward*sin(a)-right*cos(a):0
    const dz=moving?forward*cos(a)+right*sin(a):0
    const m=move.frame(dt,dx,dz,sprint)
    movementSounds(audio,m,p,world.terrain)
    if(m.swimPhase&&action)setAction()
    if((moving||m.jumping)&&action&&action!=='pounce'&&action!=='meow')setAction()
    if(bank&&!m.jump)bank.advance(age,m)
    pose.bank=bank
    // Only a deliberate move can win a friend. Idle behaviour runs in
    // the same rig and can be interrupted at any point with movement.
    if(!photo&&!finishing&&!moving&&!m.jumping&&!m.swimPhase&&allowMotion){
      if(!action&&m.idle>8&&time>nextIdle){
        const seat=benchRest()
        setAction(seat?'loaf':'sit',true,seat)
      }else if(automatic){
        if(action==='sit'&&age>4.33)setAction('groom',true)
        else if(action==='groom'&&age>4*actions.groom.duration+sideWashDuration)setAction('loaf',true)
        else if(action==='loaf'&&age>(pose.perch?perchDuration:6.3))setAction('nap',true)
        else if(action==='nap'&&age>23.9)setAction('stretch',true)
        else if(action==='stretch'&&age>actions.stretch.duration)setAction()
      }
    }
    if(automatic&&!allowMotion)setAction()
    if(!allowMotion||age>=perchDuration)pose.perch=null
    pose.relaxedSit=automatic&&action==='sit'
    pose.fullWash=automatic&&action==='groom'
    const deliberate=automatic||carriedAction?'':action
    if(!entry)quest.update(time,dt,p,deliberate,age,moving,m.jumping||!!m.swimPhase,cat.root.rotation.y,free||practice,m.holding)
    const ending=quest.endingTime>=0
    if(ending&&!finishing){
      run.finish()
      input()
      move.reset(centre.x,centre.z,2.274)
      if(action!=='nap')setAction('nap')
    }
    finishing=ending
    dusk=toward(dusk,(sunset||ending)?1:0,allowMotion?2.35:20,dt)
    pose.feet=contact.sample(m.jumping||!!m.swimPhase)
    pose.blink=free?0:run.frame.blink
    pose.jump=m.jump
    pose.turnAim=moving&&!m.swimPhase?atan2(dx,dz)-cat.root.rotation.y:null
    pose.swim=m.swim||0
    pose.swimPhase=m.swimPhase
    pose.swimAge=m.swimAge
    // The coat compresses on immersion and gradually fluffs as he dries.
    wet=max(pose.swim,wet-dt/21)
    pose.wet=wet
    const step=Math.round(wet*48)
    if(step!==coatStep){
      cat.setFur(1-step/60)
      coatStep=step
    }
    pose.shadow=.105+.66*dusk
    pose.aim=null
    const playful=allowMotion&&!entry&&!ending&&!photo&&!action&&!m.swimPhase&&!m.jumping&&!m.jump&&!quest.near&&!rig.greeting
    const wing=playful&&quest.butterfly
    if(!entry&&quest.aim&&!ending&&!photo){
      aim.copy(wing||quest.aim).sub(p).applyAxisAngle(T.Object3D.DEFAULT_UP,-cat.root.rotation.y).divideScalar(playerScale)
      if(aim.z>-.15)pose.aim=aim
    }
    pose.stalk=play.frame(dt,wing&&pose.aim,m.speed,playful)
    if(!entry&&!ending&&!photo&&!moving&&!m.swimPhase&&!m.jumping&&!pose.aim){
      let nearest=5.75
      for(const listener of world.listeners??[]){
        if(listener.attention<.12)continue
        const dx=listener.x-p.x,dz=listener.z-p.z,d=hypot(dx,dz)
        if(d>=nearest||dx*sin(cat.root.rotation.y)+dz*cos(cat.root.rotation.y)<-.24*d)continue
        const y=listener.y+(listener.eye??2.37-.84*listener.attention)
        if(world.terrain.sight({x:p.x,y:p.y+.39,z:p.z},{x:listener.x,y,z:listener.z},.03,.04)<.98)continue
        pose.aim=aim.set(dx,y-p.y,dz).applyAxisAngle(T.Object3D.DEFAULT_UP,-cat.root.rotation.y).divideScalar(playerScale)
        nearest=d
      }
    }
    const peer=peers.frame(entry?entry.index+1:0,world,cat.root,m,action,age,paused,performance.now(),time,dt,dusk)
    if(peer&&!pose.aim&&!moving&&!m.jumping&&!ending&&!photo){
      aim.copy(peer.point).sub(p).applyAxisAngle(T.Object3D.DEFAULT_UP,-cat.root.rotation.y).divideScalar(playerScale)
      aim.y+=1.04
      if(aim.z>.2)pose.aim=aim
    }
    if(rig.greeting&&!moving&&!m.jumping&&!action&&!photo){
      // Look at the lens on arrival. The eyes move toward the lawn first.
      pose.aim=aim.set(.32-clamp((time-.99)*1.5,0,1)*1.16,1.38,3.54)
    }
    pose.socialWash=ending?quest.wash(quest.endingTime,cat.root,allowMotion):null
    cat.update(time,dt,m.speed,m.jumping,action,age,m.turn,pose)
    contact.place(m.floor,pose.swim,bank,pose.perch)
    m.action=action;m.moving=moving;m.motion=allowMotion
    m.campus=!entry
    m.perch=pose.perch
    m.greeting=!!quest.near?.name&&['meow','purr'].includes(action)
    const params=rig.frame(time,dt,cat,m,quest.endingTime)
    params.indoor=!!entry
    params.exposure=entry?1.09:1.07
    params.dusk=entry?.1*dusk:dusk
    world.frameShot?.(camera,params,p,action,age,dt,rig.lookCount,photo,allowMotion,automatic)
    world.update(time,dt,camera,p,action,age,dusk,m)
    const area=entry?.name||getArea(p.x,p.z),surface=entry?'terrace':underFoot(p,world.terrain.base(p.x,p.z))
    const result=run.frame
    result.hidden=free||ending||photo
    if(!result.hidden){
      // Space gathers before takeoff. A press in Free roam can launch
      // after resuming, so omit that event from the scorer only.
      const motion=carriedJump&&m.events.includes('takeoff')?
        {...m,events:m.events.filter(e=>e!=='takeoff')}:m
      run.update(dt,deliberate,age,motion,scoreContext(world,p,area,entry?.slug,surface,peer))
    }
    audio.update(dt,{speed:m.speed,purring:action==='purr'||ending,airborne:m.jumping||!!m.swimPhase,steps:cat.steps,
      indoors:entry?.slug,surface:pawSurface(p,world.terrain,surface)})
    const portal=entry?.exit??places.find(p)
    const atDoor=entry?abs(p.x)<1.44&&p.z>12.93&&dz>.64:portal&&portal.near(p,true)&&dx*portal.nx+dz*portal.nz<-.64
    doorHold=atDoor&&moving&&!m.jumping&&!m.gripping&&time>entryTime+.61?doorHold+dt:0
    if(doorHold>.24&&door())return tick(0)
    draw({state:quest.state,near:entry?world.nearby(p):quest.near,
      marker:practice||entry||rig.greeting||m.gripping||(free&&quest.state.target?.type!=='room')||
        (portal&&quest.state.target?.type==='room'&&portal.index===quest.state.target.index)?null:marker(camera,quest,p,dt,rig.resting),
      place:m.jumping||m.gripping?(entry?.exit??null):portal,area,action,ending,result})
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
    a.download='Hummer – '+(entry?.name||getArea(p.x,p.z))+'.png'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
  function track(target){
    if(!quest.track(target)||target===null)return
    if(entry){
      const {x,z,angle}=entry.outside
      entry=null
      stage(campus)
      place(x,z,angle)
    }
    if(target.type!=='room')roam(false)
    face()
  }
  addEventListener('pagehide',()=>{if(mode==='game')quest.save()})
  document.addEventListener('visibilitychange',()=>{clock=performance.now()})
  const game={start,studio,home,pause,input,jump,act,face,setPhoto,capture,track,door,roam,roaming:()=>free,
    leaveSunset(){
      if(!finishing||!quest.leaveSunset())return false
      finishing=false
      input()
      return true
    },
    share(on){
      peers.share(on)
      if(mode==='game'){
        if(on)peers.seed(cat.root,move.state,action,age,entry?entry.index+1:0)
        else if(paused)paint()
      }
    },
    hasScene:next=>!!(next==='studio'?room:campus),
    get purse(){return quest?.state.purse},cycleBandana,
    releaseJump:()=>move?.releaseJump(),
    light:()=>sunset=!sunset,
    view:name=>room?.view(name),portrait:()=>rig?.portrait(),snapshot:()=>{
      const state=quest.snapshot()
      state.roaming=free
      if(free&&state.target?.type!=='room')state.route=[]
      return state
    },
    resetPosition:()=>{if(entry){entry=null;stage(campus)}place(spawn.x,spawn.z,spawn.angle)},
    motion:enabled=>allowMotion=!!enabled,
    drag:(dx,dy)=>{if(!finishing)active?.drag(dx,dy)},
    zoom:n=>{if(!finishing)active?.zoom(n)},fur:cat.setFur,scarf:cat.scarf}
  // Only the developer server can advance the actual world for repeatable
  // frame captures, checkpoint traversal and input latency tests.
  if(import.meta.env.DEV)window.__hummer={game,cat,camera,renderer,peers,
    get world(){return world},get entry(){return entry},get doors(){return places?.doors},get quest(){return quest},get rig(){return rig},
    get mode(){return mode},get move(){return move},get time(){return time},
    get score(){return run?.frame},get action(){return action},get age(){return age},get automatic(){return automatic},get paused(){return paused},
    teleport:place,render:paint,
    manual(on=true){manual=on;if(!on)present()},
    simulate(seconds,step=1/60){
      for(let i=0;i<seconds-1e-7;i+=step)lastFrame=tick(min(step,seconds-i))
    }}
  return game
}
