import * as T from 'three'
import {randomSeed} from '../layout.js'
import {indoorGuest} from '../students.js'
import {createGround} from '../physics.js'

const {PI,sin,cos,max,min,hypot}=Math
const ink=0x273947,brass=0xd59c55
const str=c=>'#'+c.toString(16).padStart(6,'0')

// Room builders can offer a view while the player performs an action.
// Read the follow camera afresh each frame. A drag, zoom or photo cancels
// this shot for the rest of the action without changing the player's rig.
function interactionView(select){
  const eye=new T.Vector3(),aim=new T.Vector3(),basis=new T.Matrix4(),q=new T.Quaternion()
  const origin=new T.Vector3()
  let frame=null,phase=0,active=false,released=false,startLook=0,lastAge=0,tail=0
  const frameShot=(camera,optics,player,action,age,dt,lookCount,photo,motion,automatic)=>{
    frameShot.hideHint=false
    if(!dt&&!action){phase=tail=0;frame=null;active=false;return}
    const shot=action&&!automatic&&select(player,action,age,camera.aspect)
    if(shot&&(!active||age<lastAge)){
      startLook=lookCount
      origin.copy(player)
      released=false
    }
    // A short call can leave its answer on screen. Moving off the mark
    // or making a different move immediately hands back the camera.
    if(shot)tail=shot.linger??0
    else tail=action?0:max(0,tail-dt)
    if((tail||shot?.linger)&&origin.distanceToSquared(player)>.0036)released=true
    active=!!shot||tail>0
    lastAge=age
    if(photo||startLook!==lookCount)released=true
    const show=active&&!released
    if(show&&shot)frame=shot
    frameShot.hideHint=!!(show&&frame?.hideHint)
    phase=motion?T.MathUtils.clamp(phase+dt*(show?1.46:-2.89),0,1):show?1:0
    if(!phase||!frame)return
    const t=phase*phase*(3-2*phase)
    eye.fromArray(frame.eye);aim.fromArray(frame.aim)
    q.setFromRotationMatrix(basis.lookAt(eye,aim,camera.up))
    camera.position.lerp(eye,t)
    camera.position.y+=1.58*t*(1-t)
    camera.quaternion.slerp(q,t)
    camera.fov=T.MathUtils.lerp(camera.fov,frame.fov??52,t)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    optics.focus=T.MathUtils.lerp(optics.focus,frame.focus??eye.distanceTo(aim),t)
    optics.aperture=T.MathUtils.lerp(optics.aperture,frame.aperture??.42,t)
  }
  return frameShot
}

export function paint(w,h,draw,repeat=false){
  if(typeof document==='undefined')return new T.Texture()
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d'))
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  if(repeat)map.wrapS=map.wrapT=T.RepeatWrapping
  map.anisotropy=4
  return map
}

export function plane(group,name,mat,x,y,z,w,h,yaw=0,pitch=0){
  const sheet=new T.Mesh(new T.PlaneGeometry(w,h),mat)
  sheet.position.set(x,y,z)
  sheet.rotation.set(pitch,yaw,0,'YXZ')
  sheet.name=name
  group.add(sheet)
  return sheet
}

export function batch(group,name,geometry,material,cast=false) {
  const items=[],dummy=new T.Object3D()
  function put(color,x,y,z,w,h,d,yaw=0,pitch=0,roll=0){
    dummy.position.set(x,y,z)
    dummy.rotation.set(pitch,yaw,roll,'YXZ')
    dummy.scale.set(w,h,d);dummy.updateMatrix()
    items.push([dummy.matrix.clone(),new T.Color(color)])
  }
  put.finish=()=>{
    const mesh=new T.InstancedMesh(geometry,material,items.length)
    mesh.name=name
    for(const [i,[m,c]] of items.entries()){
      mesh.setMatrixAt(i,m)
      mesh.setColorAt(i,c)
    }
    mesh.receiveShadow=mesh.castShadow=cast
    group.add(mesh)
    return mesh
  }
  return put
}

function shadowMap(){
  const cv=document.createElement('canvas')
  cv.width=cv.height=128
  const ctx=cv.getContext('2d')
  const g=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [s,a] of [[0,.87],[.37,.65],[.76,.14],[1,0]])g.addColorStop(s,'rgba(255,255,255,'+a+')')
  ctx.fillStyle=g
  ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(cv)
}

// Interiors are small, separate worlds. One floor plane, a few shared
// materials, and instanced solid shapes keep the cost per room bounded.
export function makeRoom(name,low,style,build){
  const scene=new T.Scene(),group=new T.Group(),terrain=createGround(true)
  const random=randomSeed(28017+name.length)
  const spots=[],guests=[],books=[],batches=new Map()
  scene.name=name
  group.name=name+' · fittings'
  scene.add(group)
  const mat=new T.MeshStandardMaterial({roughness:.76})
  const shell=new T.MeshStandardMaterial({roughness:.94})
  const occlusion=new T.MeshBasicMaterial({map:shadowMap(),transparent:true,premultipliedAlpha:true,depthWrite:false,blending:T.MultiplyBlending})
  const cube=new T.BoxGeometry(),post=new T.CylinderGeometry(1,1,1,low?10:18)
  const orb=new T.SphereGeometry(.5,low?8:14,low?6:10)
  const shade=new T.PlaneGeometry(1,1).rotateX(-PI/2)
  const q=new T.Quaternion(),scale=new T.Vector3(),origin=new T.Vector3(),rot=new T.Euler()
  function add(geo,material,cast,c,x,y,z,w,h,d,yaw=0,pitch=0,roll=0){
    const key=geo.uuid+material.uuid+(cast?'s':'')
    if(!batches.has(key))batches.set(key,{geo,material,cast,items:[]})
    q.setFromEuler(rot.set(pitch,yaw,roll,'YXZ'))
    const matrix=new T.Matrix4().compose(origin.set(x,y,z),q,scale.set(w,h,d))
    batches.get(key).items.push([matrix,new T.Color(c)])
  }
  const box=(c,x,y,z,w,h,d,...ang)=>add(cube,mat,y<5.15&&w<16&&d<16,c,x,y,z,w,h,d,...ang)
  const rod=(c,x,y,z,r,h,...ang)=>add(post,mat,y<5.4,c,x,y,z,r,h,r,...ang)
  const ball=(c,x,y,z,w,h,d,...ang)=>add(orb,mat,true,c,x,y,z,w,h,d,...ang)
  const wall=(...args)=>add(cube,shell,false,...args)
  function shadow(x,z,w,d,opacity=.32,y=0){
    add(shade,occlusion,false,new T.Color(1-opacity,1-opacity*.94,1-opacity*.86),x,y+.011,z,w,1,d)
  }
  function sign(text,x,y,z,w,h,yaw=0,background=ink,fg=0xfff7d6){
    const cv=document.createElement('canvas')
    cv.width=768
    cv.height=max(55,min(1024,Math.round(768*h/w)))
    const ctx=cv.getContext('2d')
    ctx.fillStyle=str(background)
    ctx.beginPath()
    ctx.roundRect(0,0,cv.width,cv.height,cv.height*.08)
    ctx.fill()
    ctx.font='650 '+Math.round(cv.height*.47)+'px system-ui'
    ctx.fillStyle=str(fg)
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillText(text,cv.width/2,cv.height*.502,cv.width*.904)
    const map=new T.CanvasTexture(cv)
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,alphaTest:.21}))
    m.name=text
    m.position.set(x,y,z);m.rotation.y=yaw
    group.add(m)
  }
  function actor(x,z,yaw,variant=0,pose='sit',y=0){
    const guest=indoorGuest(group,x,z,yaw,variant,pose,y)
    guests.push(guest)
    shadow(x,z,1.34,1.58,.48,y)
    if(pose==='stand')terrain.solid(x,z,.65,.5,y+2.87)
    return guest.mesh
  }
  // Vertical proximity matters on tiers, tabletops and seats. Resolve
  // the supporting surface after all furniture colliders have been placed.
  function spot(x,z,action,text,y,radius=1.75){
    spots.push({x,y,z,action,text,radius,optional:true})
  }
  const {solid}=terrain
  let frameShot
  function shot(select){frameShot=interactionView(select)}
  // Share the visible finish with the contact shadows. The walkable
  // floor remains at zero, including where a carpet covers the slab.
  function floorFinish(name,material,y=.003){
    plane(group,name,material,0,y,0,26,28,0,-PI/2).receiveShadow=true
    terrain.floorFinish=y
  }
  const r={box,rod,ball,shadow,sign,actor,spot,solid,random,group,low,shot,books,floorFinish}
  wall(style.floor,0,-.085,0,26.25,.17,28.25)
  wall(style.ceiling,0,6.805,0,26.3,.21,28.3)
  for(const s of [-1,1]){
    wall(style.wall,13.15*s,3.35,0,.3,6.7,28.6)
    wall(style.wall,0,3.35,14.15*s,26,6.7,.30)
    solid(13.24*s,0,.48,29,8)
    solid(0,14.24*s,26.1,.48,8)
  }
  // Paired doors. Warm light crossing the sill lets the exit read at cat eye height.
  for(const s of [-1,1]){
    wall(0x594033,.883*s,1.78,13.936,1.766,3.56,.127)
    wall(0x95aeb5,.883*s,2.172,13.852,1.438,2.217,.05)
    wall(0xd6bc91,.883*s,3.203,13.818,1.446,.053,.039)
    wall(ink,1.81*s,1.812,13.86,.138,3.624,.236)
    rod(brass,.19*s,1.482,13.704,.036,.716)
    for(const y of [1.197,1.768])rod(brass,.19*s,y,13.793,.043,.19,0,PI/2)
  }
  wall(ink,0,3.619,13.854,3.757,.15,.238)
  wall(0xffdf9a,0,.025,13.853,3.561,.046,.104)
  sign('←   Campus',0,4.044,13.809,2.33,.543,PI,0x234542)
  const animate=build(r)
  for(const s of spots)s.y??=terrain.floor(s.x,s.z,5.35,0)
  let count=0
  for(const {geo,material,cast,items} of batches.values()){
    const batch=new T.InstancedMesh(geo,material,items.length)
    batch.name=name+' · '+geo.type+' '+(++count)
    items.forEach(([m,c],i)=>{batch.setMatrixAt(i,m);batch.setColorAt(i,c)})
    batch.castShadow=cast
    batch.receiveShadow=material!==occlusion
    group.add(batch)
  }
  batches.clear()
  // A high window key leaves long furniture shadows. Walls don't cast into
  // the room. A broad sky and a soft return separate white fur from walls.
  const ambient=new T.HemisphereLight(0xfff7e6,0xd2c4c7,1.66)
  const key=new T.DirectionalLight(0xffd69e,1.9)
  const rim=new T.DirectionalLight(0xb1d6ff,.58)
  rim.position.set(-2,1,-1)
  const sun=new T.Vector3(.81,.57,-.35).normalize()
  key.position.copy(sun).multiplyScalar(46)
  key.castShadow=true;key.shadow.mapSize.setScalar(low?1024:2048)
  Object.assign(key.shadow.camera,{left:-20,right:20,top:18,bottom:-18,near:1,far:83})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.00012;key.shadow.normalBias=.009;key.shadow.radius=2.5
  scene.add(ambient,key,key.target,rim)
  scene.background=new T.Color(style.wall)
  scene.fog=new T.FogExp2(0xffeed8,.0085)
  const day=new T.Color(0xffeeee),night=new T.Color(0xd6dfff)
  const lights={sun,key,ambient,rim}
  function spotAt(player){
    return spots.find(s=>Math.abs(player.y-s.y)<.16&&hypot(player.x-s.x,player.z-s.z)<s.radius)
  }
  function nearby(player){return frameShot?.hideHint?undefined:spotAt(player)}
  // A call or takeoff gets one immediate glance, even on score cooldown.
  // Test sight up to the near shoulder so the listener's own collider
  // doesn't hide them. At the recorder the lecturer can hear farther.
  let lastAction='',lastAge=0
  function alert(player){
    const mic=spots.some(s=>s.action==='meow'&&Math.abs(s.y-player.y)<.8&&hypot(s.x-player.x,s.z-player.z)<s.radius)
    let nearest=mic?6.2:4.9,listener
    const from={x:player.x,y:player.y+.48,z:player.z}
    for(const guest of guests){
      const {position:p,rotation}=guest.mesh
      const x=player.x-p.x,z=player.z-p.z,d=hypot(x,z)
      if(d>=nearest||Math.abs(player.y-p.y)>2.7||x*sin(rotation.y)+z*cos(rotation.y)<-.52*d)continue
      const k=.68/max(.68,d)
      if(terrain.sight(from,{x:p.x+x*k,y:p.y+2.11,z:p.z+z*k},.015,.01)<.98)continue
      nearest=d;listener=guest
    }
    listener?.replyToCat('glance')
  }
  function update(time,dt,camera,player,action,age,dusk){
    if((action==='meow'||action==='pounce')&&(action!==lastAction||age<lastAge))alert(player)
    lastAction=action;lastAge=age
    key.intensity=1.84-dusk*1.37
    ambient.intensity=1.66-dusk*.14
    ambient.color.copy(day).lerp(night,dusk)
    for(const guest of guests)guest.update(time,dt,player,camera)
    if(typeof animate==='function')animate(time,dt,player,dusk,action,age)
  }
  const listeners=guests.map((guest,index)=>({
    id:name+'-'+index,replyToCat:guest.replyToCat,
    get x(){return guest.mesh.position.x},
    get y(){return guest.mesh.position.y},
    get z(){return guest.mesh.position.z},
    get attention(){return guest.attention}
  }))
  return {scene,terrain,lights,nearby,spotAt,update,name,spots,low,indoors:true,listeners,frameShot,books}
}
