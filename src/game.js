import * as T from 'three'
import {CAT_SCALE} from './scale.js'
import {combos,scoreContext,scarves,wallet} from './combos.js'
import {dress,outfit,starter,selectCloth} from './wardrobe.js'
import {callReply,temperament} from './temperament.js'
import {makeHummer,prepareHummer} from './hummer.js'
import {actions,advanceIdle,interrupted,requestAction,washPasses} from './actions.js'
import {visitors} from './visitors.js'
import {clamp,centre,getArea,spawn,toward} from './layout.js'
import {readProgress,saveProgress,resolve,explorationTarget} from './progress.js'
import {motor} from './physics.js'
import {perchDuration,perchSite} from './perch-rest.js'
import {fieldRoll} from './field-roll.js'
import {butterflyPlay} from './butterfly-play.js'
import {createCamera} from './camera.js'
import {contactRig,movementSounds,pawSurface,underFoot} from './paw-contact.js'
import {simulationClock,stepTime} from './simulation.js'
import {lens} from './lens.js'
export {movementSounds,pawSurface}

const {sin,cos,abs,hypot,atan2,min,max,sqrt,PI}=Math
const V=T.Vector3
const playerScale=CAT_SCALE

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
let classKit
async function classFiles(){
  if(!classKit)classKit=await import('./class-round.js')
  return classKit
}

// Start only the selected scene. Both it and Hummer's markings can load
// while the coat is in flight. Module imports are reused by start and studio.
export function prepareScene(next,bytes,progress,late=false){
  return Promise.all([next==='studio'?studioFiles():campusFiles(),late&&classFiles(),bytes&&prepareHummer(bytes,progress)])
}

export async function createGame({canvas,audio,notify,win,draw,sharing}){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false})
  const low=(navigator.deviceMemory||8)<4||renderer.capabilities.maxTextureSize<8192||
    (matchMedia('(pointer:coarse)').matches&&(navigator.hardwareConcurrency||4)<=8)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const camera=new T.PerspectiveCamera(48,1,.026,735)
  const optics=lens(renderer,low)
  const cat=await makeHummer(low),peers=visitors(audio,camera)
  peers.share(sharing?.allowed()===true)
  const p=cat.root.position,aim=new V(),marker=trackedMarker(cat)
  const pose={feet:null,aim:null,jump:null,shadow:0},play=butterflyPlay()
  let world,room,quest,rig,move,contact,active,campus,entry,places,doorHold=0,entryTime=-1
  let mode='home',action='',age=0,time=0,paused=false,photo=false,allowMotion=true
  let right=0,forward=0,sprint=false,dusk=0,sunset=false,animation=0
  const clock=simulationClock(tick,display,()=>mode!=='home'&&!paused&&!document.hidden)
  const events=[],steps=[]
  let wet=0,coatStep=0
  let bank=null
  let carriedAction=false,carriedJump=false
  let nextIdle=9,manualGrooms=0,automatic=false,finishing=false
  let pendingVisit=null,automaticDoorUntil=-1,doorFade
  let run,manual=false,lastFrame,free=false,voice=temperament(),groomSide=1
  let practice=false,preferredRoam=false,round
  try{preferredRoam=localStorage.getItem('hummer.roam')==='on'}catch{}
  function roam(on){
    if(practice)return false
    // Bank earned points once and drop pending moves in either direction.
    // Preserve movement and animation without replaying a pose as an invite.
    if(free!==!!on){
      run?.finish()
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
    // Preserve the scene, MSAA and depth budgets. Spend extra pixels on
    // reconstruction only when the display can show a meaningful increase.
    const output=min(devicePixelRatio||1,scale*1.3,renderer.capabilities.maxTextureSize/max(width,height))
    const upscale=output>=scale*1.15
    renderer.setDrawingBufferSize(width,height,upscale?output:scale)
    // Three rounds the viewport but floors the backing store. Align both
    // so the last 1:1 sharpening pass cannot repeat a row or column.
    if(upscale)renderer.setViewport(0,0,canvas.width/output,canvas.height/output)
    optics.resize(max(1,Math.floor(width*scale)),max(1,Math.floor(height*scale)))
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
      cat.washSide?.(self?groomSide:1,self?0:manualGrooms++%washPasses)
    }
    action=next
    age=0
    nextIdle=time+8.7+1.66*sin(time*.33)
  }
  function act(next){
    if(paused||finishing||mode==='home')return false
    const playing=mode==='game'
    const prompt=playing&&!round&&!entry&&!free&&quest.near?.action===next
    const greeting=(prompt||!!round)&&next==='meow'
    const request=requestAction(action,next,age,{
      retry:carriedAction&&prompt,greeting,
      blocked:playing&&(move.state.gripping||move.state.jumping||move.state.swimPhase)
    })
    if(request==='reject')return false
    if(request==='keep')return true
    if(request==='stop'){setAction();return true}
    if(next==='pounce'){
      if(playing&&!move.pounce())return false
      carriedJump=false
      audio.effect('takeoff')
    }else if(next==='meow'){
      const reply=voice(time,greeting,actions[action]?.rest)
      if(reply===callReply.cooldown)return true
      cat.react?.(reply)
      if(playing&&!photo&&!round&&(reply===callReply.ignored||reply===callReply.protest))run.declined()
      if(reply===callReply.ignored)return true
      if(playing)peers.call(reply)
      audio.effect('meow',0,1,reply)
      if(reply===callReply.protest)return true
    }
    setAction(next)
    if(next==='roll'&&playing&&!entry&&!photo&&allowMotion&&!quest.near&&
       !move.state.jump&&move.state.speed<.01&&underFoot(p,move.state.floor)==='grass')
      bank=fieldRoll(cat.root,world.terrain)
    if(playing&&!photo&&!round)run.start(next,prompt?quest.near:null)
    return true
  }
  function jump(holding=false){
    if(mode!=='game'||paused||photo||finishing)return
    setAction()
    if(move.state.jump?.phase!=='gather')carriedJump=false
    move.jump(holding)
  }
  function face(){
    if(mode!=='game'||!rig||finishing)return
    const target=round?round.nearest():entry||(free&&!explorationTarget(quest.state.target))?null:quest.bearing()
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
    active=rig=round?.rig??(world.rig??=createCamera(area,camera))
    pose.terrain=world.terrain
    pendingVisit=null
    doorFade?.cancel()
    if(allowMotion&&mode==='game'&&!manual){
      doorFade=canvas.animate([{opacity:.04},{opacity:1}],{duration:270,easing:'cubic-bezier(.38,0,.22,1)'})
    }
    doorHold=0
    entryTime=time
  }
  function door(walkIn=false){
    // A press intended for the outdoor prompt can land just after a walk-in.
    // Consume that edge without interpreting it as a request to leave.
    if(pendingVisit||time<automaticDoorUntil)return false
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
      entry=portal
      stage(inside)
      place(0,9.53,PI)
      pendingVisit=portal
    }
    automaticDoorUntil=walkIn?time+.40:-1
    return true
  }
  function cycleBandana(index){
    if(mode!=='game'||!Number.isInteger(index))return false
    const {purse}=quest.state
    const item=index===-1?starter:scarves[index]
    if(practice||!item||!selectCloth(purse,outfit(purse)===item?null:item))return false
    dress(cat,purse)
    quest.save()
    if(paused)paint()
    return true
  }
  function restore(){
    cat.detail(false)
    wet=coatStep=0
    cat.contactPlane.value.set(0,0,0,1)
    cat.setFur(1)
    input();setAction()
    carriedJump=false
    paused=photo=finishing=sunset=false
    dusk=age=time=manualGrooms=0
    nextIdle=8.7
    automatic=false
    voice=temperament()
    resize()
  }
  // A fitting can precede a first adventure. Keep it outside the journal
  // until the player starts one. Never mint coins in practice or the studio.
  let fitting,previousCloth
  function savedFit(first){
    const slot=readProgress()
    return wallet(slot?.purse??(!slot&&first?{style:starter.id}:null))
  }
  function toggleCloth(on){
    if(mode!=='studio')return
    const slot=readProgress()
    const current=slot?wallet(slot.purse):fitting
    if(!on)previousCloth=outfit(current)
    if(!selectCloth(current,on?previousCloth??starter:null))return
    fitting=current
    if(slot)saveProgress({...slot,purse:current})
    return dress(cat,current)
  }
  async function start(fresh=false,soloLine=false,first=false,late=false,explore){
    const kit=late?classKit??await classFiles():null
    if(!campus){
      const [{createWorld},{createAdventure},{doorways}]=await campusFiles()
      campus=createWorld(low)
      campus.low=low
      quest=createAdventure(campus,audio,notify,win,camera)
      places=doorways(low)
    }
    restore()
    entry=null
    round?.dispose()
    round=kit?.createRound({world:campus,camera,cat,renderer,optics,low,audio})
    stage(campus)
    practice=soloLine||late
    free=preferredRoam&&!practice
    const resume=!practice&&!fresh&&!!readProgress()
    const {player,purse}=quest.reset(fresh,practice)
    if(!practice&&!fresh&&!resume&&first)selectCloth(purse,starter)
    dress(cat,practice?savedFit(first):purse)
    run=combos(purse,quest.save,(kind,amount)=>{
      if(kind==='bank'||kind==='unlock')audio.effect('wallet',0,amount>10?.86:.55)
      if(kind==='move')audio.effect('coin',0,.58)
    })
    // Choosing Adventure after a Free roam detour restores the story marker.
    // Keep the journal, wallet, checkpoint and any unfinished invitations.
    if(explore===false&&free&&!quest.state.finished&&explorationTarget(quest.state.target))quest.track(null)
    if(explore!==undefined)roam(explore)
    if(round)place(round.start.x,round.start.z,round.start.angle)
    else if(practice)place(campus.lawnSpot.x+3.4,campus.lawnSpot.z+.3,-PI/2)
    else if(resume&&world.terrain.floor(player.x,player.z)<5)place(player.x,player.z,player.angle)
    else place(spawn.x,spawn.z,spawn.angle)
    automaticDoorUntil=-1
    active=rig
    mode='game'
    peers.play(!practice)
    present()
  }
  async function studio(first=false){
    peers.play(false)
    if(mode==='game'){run.finish();quest.save()}
    round?.dispose();round=null
    if(!room)room=(await studioFiles()).createStudio(low)
    restore()
    fitting=savedFit(first)
    previousCloth=dress(cat,fitting)
    cat.detail(true)
    room.enter(cat)
    active=room
    mode='studio'
    present()
    return previousCloth
  }
  function home(){
    cat.detail(false)
    peers.play(false)
    if(mode==='game'){run.finish();quest.save()}
    round?.dispose();round=null
    mode='home'
    cancelAnimationFrame(animation)
    animation=0
    input();setAction()
    audio.update(0)
  }
  function setPhoto(on){
    if(round||mode!=='game'||finishing)return
    input()
    move.releaseJump()
    cat.detail(on)
    rig.setPhoto(on)
    photo=on
  }
  function pause(on){
    paused=on
    if(on)peers.hold()
    input()
    if(paused&&mode==='game'){move.releaseJump();quest.save()}
    clock.reset(performance.now())
  }
  function tick(dt){
    time+=dt
    age+=dt
    if(action&&!automatic&&age>actions[action].duration)setAction()
    if(mode==='studio'){
      const params=room.frame(time,dt,camera,cat,action,age)
      audio.update(dt,{purring:action==='purr',surface:'terrace'})
      return {stage:room,params}
    }
    const moving=!photo&&!finishing&&hypot(right,forward)>.055
    const a=rig.steer(moving?right:0,moving?forward:0,dt)
    const dx=moving?forward*sin(a)-right*cos(a):0
    const dz=moving?forward*cos(a)+right*sin(a):0
    const m=move.frame(dt,dx,dz,sprint)
    // The motor and rig reuse their event lists. Consume cues and score
    // in the slice where they happen, then expose the full frame to replay.
    if(m.events.length)events.push(...m.events)
    movementSounds(audio,m,p,world.terrain)
    if(interrupted(action,moving,m))setAction()
    pose.bank=bank
    // Only a deliberate move can win a friend. Idle behaviour runs in
    // the same rig and can be interrupted at any point with movement.
    if(!photo&&!finishing&&!moving&&!m.jumping&&!m.swimPhase&&allowMotion){
      if(!action&&m.idle>8&&time>nextIdle){
        const seat=benchRest()
        setAction(seat?'loaf':'sit',true,seat)
      }else if(automatic){
        const next=advanceIdle(action,age,pose.perch)
        if(next!==action)setAction(next,!!next)
      }
    }
    if(automatic&&!allowMotion)setAction()
    if(!allowMotion||age>=perchDuration)pose.perch=null
    pose.relaxedSit=automatic&&action==='sit'
    pose.fullWash=automatic&&action==='groom'
    const deliberate=automatic||carriedAction?'':action
    if(round)round.tick(dt,deliberate,age,m,moving)
    else if(!entry)quest.update(time,dt,p,deliberate,age,moving,m.jumping||!!m.swimPhase,cat.root.rotation.y,free||practice,m.holding)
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
    pose.blink=run.frame.blink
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
    const playful=!round&&allowMotion&&!entry&&!ending&&!photo&&!action&&!m.swimPhase&&!m.jumping&&!m.jump&&!quest.near&&!rig.greeting
    const wing=playful&&quest.butterfly
    if(!entry&&quest.aim&&!ending&&!photo){
      aim.copy(wing||quest.aim).sub(p).applyAxisAngle(T.Object3D.DEFAULT_UP,-cat.root.rotation.y).divideScalar(playerScale)
      if(aim.z>-.15)pose.aim=aim
    }
    pose.stalk=play.frame(dt,wing&&pose.aim,m.speed,playful)
    if(!entry&&!ending&&!photo&&!moving&&!m.swimPhase&&!m.jumping&&!pose.aim){
      let nearest=5.75
      for(const listener of (round?round.f.actors:world.listeners)??[]){
        const attention=listener.attention??listener.watch
        if(attention<.12)continue
        const dx=listener.x-p.x,dz=listener.z-p.z,d=hypot(dx,dz)
        if(d>=nearest||dx*sin(cat.root.rotation.y)+dz*cos(cat.root.rotation.y)<-.24*d)continue
        const y=listener.y+(listener.eye??2.37-.84*attention)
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
    if(cat.steps.length)steps.push(...cat.steps)
    m.action=action;m.moving=moving;m.motion=allowMotion
    m.campus=!entry
    m.perch=pose.perch
    m.greeting=!!quest.near?.name&&['meow','purr'].includes(action)
    const params=rig.frame(time,dt,cat,m,quest.endingTime,round?.f)
    params.indoor=!!entry
    params.exposure=entry?1.09:1.07
    params.dusk=entry?.1*dusk:dusk
    world.frameShot?.(camera,params,p,action,age,dt,rig.lookCount,photo,allowMotion,automatic)
    const area=entry?.name||getArea(p.x,p.z),surface=entry?'terrace':underFoot(p,world.terrain.base(p.x,p.z))
    const result=run.frame
    result.hidden=ending||photo||!!round
    if(!result.hidden){
      // A jump can be buffered before the compass switches modes. The
      // original movement is valid, but its takeoff belongs to neither score.
      const motion=carriedJump&&m.events.includes('takeoff')?
        {...m,events:m.events.filter(e=>e!=='takeoff')}:m
      run.update(dt,deliberate,age,motion,scoreContext(world,p,area,entry?.slug,surface,peer))
    }
    audio.update(dt,{speed:m.speed,purring:action==='purr'||ending,airborne:m.jumping||!!m.swimPhase,steps:cat.steps,
      indoors:entry?.slug,surface:pawSurface(p,world.terrain,surface)})
    const portal=entry?.exit??places.find(p)
    const atDoor=entry?abs(p.x)<1.44&&p.z>12.93&&dz>.64:portal&&portal.near(p,true)&&dx*portal.nx+dz*portal.nz<-.64
    doorHold=atDoor&&moving&&!m.jumping&&!m.gripping&&time>entryTime+.61?doorHold+dt:0
    if(doorHold>.24&&door(true))return null
    return {stage:world,params,area,portal,ending,result}
  }
  function display(dt,view){
    // A doorway on the last slice has no camera in the new room yet.
    // Settle it once at the same instant, without presenting the old room.
    lastFrame=view??tick(0)
    if(mode==='studio'){draw({action});return}
    const {area,portal,ending,result}=lastFrame
    const m=move.state
    if(events.length){m.events.length=0;m.events.push(...events);events.length=0}
    if(steps.length){cat.steps.length=0;cat.steps.push(...steps);steps.length=0}
    contact.place(m.floor,pose.swim,bank,pose.perch)
    world.update(time,dt,camera,p,action,age,dusk,m)
    round?.frame(time,dt)
    draw({round:round?.f,state:quest.state,near:entry?world.nearby(p):quest.near,
      marker:practice||entry||rig.greeting||m.gripping||(free&&!explorationTarget(quest.state.target))||
        (portal&&quest.state.target?.type==='room'&&portal.index===quest.state.target.index)?null:marker(camera,quest,p,dt,rig.resting),
      place:m.jumping||m.gripping?(entry?.exit??null):portal,area,action,ending,result})
  }
  function paint(){
    if(!lastFrame)return
    const {stage,params}=lastFrame
    optics.draw(stage.scene,camera,stage.lights.sun,params)
    // Commit the visit only after the camera actually rendered this room.
    if(pendingVisit&&entry===pendingVisit&&world===stage&&mode==='game'){
      const {index}=pendingVisit
      pendingVisit=null
      quest.visit(index)
    }
  }
  function animate(now){
    animation=0
    if(manual||mode==='home')return
    if(clock.frame(now))paint()
    animation=requestAnimationFrame(animate)
  }
  function present(){
    cancelAnimationFrame(animation)
    clock.simulate(stepTime)
    paint()
    clock.reset(performance.now())
    if(!manual)animation=requestAnimationFrame(animate)
  }
  // The WebGL drawing buffer is transient. Copy the last sunset frame in the
  // same task as paint(), before the friends move back to their usual places.
  function sunsetPhoto(){
    try{
      const {width,height}=canvas
      if(!finishing||!lastFrame||!width||!height||renderer.getContext().isContextLost())return null
      const still=document.createElement('canvas')
      // Keep the group and skyline. Tall phones have extra foreground, while
      // the last cat sits a little right of centre on widescreen displays.
      const w=min(width,Math.round(height*1.6)),h=min(height,width)
      const x=min(width-w,Math.round((width-w)/2+.08*height))
      const y=max(0,Math.round((height-h)/2-.16*w))
      still.width=min(1280,w)
      still.height=Math.round(h*still.width/w)
      const ctx=still.getContext('2d',{alpha:false})
      if(!ctx)return null
      paint()
      ctx.drawImage(canvas,x,y,w,h,0,0,still.width,still.height)
      return still
    }catch{return null}
  }
  async function capture(){
    const gl=renderer.getContext()
    if(gl.isContextLost())throw Error('Canvas capture failed')
    paint()
    if(gl.isContextLost())throw Error('Canvas capture failed')
    const name='Hummer – '+(entry?.name||getArea(p.x,p.z))
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,photo?'image/jpeg':'image/png',.92))
    if(!blob||gl.isContextLost())throw Error('Canvas capture failed')
    return new File([blob],name+(blob.type==='image/jpeg'?'.jpg':'.png'),{type:blob.type})
  }
  function track(target){
    if(!quest.track(target)||target===null)return
    if(entry){
      const {x,z,angle}=entry.outside
      entry=null
      stage(campus)
      place(x,z,angle)
    }
    if(!explorationTarget(target))roam(false)
    face()
  }
  addEventListener('pagehide',()=>{if(mode==='game')quest.save()})
  document.addEventListener('visibilitychange',()=>clock.reset(performance.now()))
  const game={start,studio,home,pause,input,jump,act,face,setPhoto,capture,sunsetPhoto,track,door,roam,roaming:()=>free,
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
    hasScene:(next,late=false)=>!!(next==='studio'?room:campus&&(!late||classKit)),
    get classState(){return round?.f},
    groupPhoto:()=>paused&&round?.capture(time),
    get purse(){return quest?.state.purse},cycleBandana,
    releaseJump:()=>move?.releaseJump(),
    light:()=>sunset=!sunset,
    view:name=>room?.view(name),portrait:()=>rig?.portrait(),snapshot:()=>{
      const state=quest.snapshot()
      state.roaming=free
      if(free&&!explorationTarget(state.target))state.route=[]
      return state
    },
    resetPosition:()=>{if(entry){entry=null;stage(campus)}place(spawn.x,spawn.z,spawn.angle)},
    motion:enabled=>allowMotion=!!enabled,
    drag:(dx,dy)=>{if(!finishing)active?.drag(dx,dy)},
    zoom:n=>{if(!finishing)active?.zoom(n)},fur:cat.setFur,scarf:cat.scarf,toggleCloth}
  // Only the developer server can advance the actual world for repeatable
  // frame captures, checkpoint traversal and input latency tests.
  if(import.meta.env.DEV)window.__hummer={game,cat,camera,renderer,peers,
    get round(){return round?.f},get world(){return world},get entry(){return entry},get doors(){return places?.doors},get quest(){return quest},get rig(){return rig},
    get mode(){return mode},get move(){return move},get time(){return time},
    get score(){return run?.frame},get action(){return action},get age(){return age},get automatic(){return automatic},get paused(){return paused},
    teleport:place,render:paint,
    manual(on=true){
      manual=on
      cancelAnimationFrame(animation)
      clock.reset(performance.now())
      if(!manual&&mode!=='home')animation=requestAnimationFrame(animate)
    },
    simulate:clock.simulate}
  return game
}
