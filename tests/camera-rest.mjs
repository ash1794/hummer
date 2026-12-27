import assert from 'node:assert/strict'
import {Group,PerspectiveCamera,Raycaster,Vector2,Vector3} from 'three'
import {createCamera} from '../src/camera.js'
import {createCat} from '../src/cat.js'
import {CAT_SCALE,PLAN} from '../src/scale.js'
import {createGround,motor} from '../src/physics.js'
import {building,offsetFor} from '../src/architecture.js'
import {placement,onSite,siteBox} from '../src/campus-props.js'
import {blocks,readingLedge,wrap} from '../src/layout.js'

const {sin,cos,abs,PI,hypot,atan2,max}=Math,rad=PI/180
const profiles=[390/844,16/9]
const summaries=[]
function shot(rig,camera){
  return {view:rig.view,eye:camera.position.clone(),orientation:camera.quaternion.clone(),
    fov:camera.fov,projection:camera.projectionMatrix.clone()}
}
function steady(prior,rig,camera,context){
  assert(abs(wrap(rig.view-prior.view))<1e-6,context+' changed bearing')
  assert(prior.eye.distanceTo(camera.position)<1e-6,context+' moved the camera')
  assert(prior.orientation.angleTo(camera.quaternion)<1e-6,context+' tilted the camera')
  assert(abs(prior.fov-camera.fov)<1e-6,context+' changed field of view')
  const matrix=camera.projectionMatrix.elements
  assert(prior.projection.elements.every((v,i)=>abs(v-matrix[i])<1e-6),context+' shifted the frame')
}
function setup({fps=60,aspect=16/9,configure=()=>{},start=0,front=false,listeners}={}){
  const ground=createGround(true),camera=new PerspectiveCamera(51,aspect,.026,735)
  const root=new Group(),p=root.position,cat={root},point=new Vector3(),prev=new Vector3()
  configure(ground)
  const rig=createCamera({terrain:ground,listeners},camera),motorState=motor(root,ground)
  const previous=camera.quaternion.clone()
  motorState.reset(0,0,start)
  rig.reset(p,start)
  if(front)root.rotation.y+=PI
  const dt=1/fps
  let tick=0
  function step(action='',x=0,z=0,motion=true,greeting=false,ending=-1){
    prev.copy(camera.position)
    previous.copy(camera.quaternion)
    const last=rig.view,heading=rig.steer(x,z,dt)
    const state=motorState.frame(dt,z*sin(heading)-x*cos(heading),z*cos(heading)+x*sin(heading))
    Object.assign(state,{motion,moving:hypot(x,z)>.055,action,greeting})
    rig.frame(++tick*dt,dt,cat,state,ending)
    point.copy(p)
    point.y+=.28
    assert.equal(ground.sight(point,camera.position,.082,.072),1,'camera obstruction at tick '+tick)
    return {heading,arc:abs(wrap(rig.view-last))/rad,speed:prev.distanceTo(camera.position)*fps,
      rotation:previous.angleTo(camera.quaternion)/rad}
  }
  const run=(seconds,...args)=>{for(let i=0;i<Math.round(fps*seconds);i++)step(...args)}
  run(.5)
  return {rig,root,camera,step,run,p}
}

// The camera should leave the group photo without snapping or making
// Hummer sit through an automatic second orbit. Input works immediately.
for(const fps of [24,60,144])for(const aspect of profiles)for(const go of [0,1]){
  const {rig,root,camera,step}=setup({fps,aspect,start:2.274})
  root.scale.setScalar(.37)
  for(let i=0;i<3;i++)step('nap',0,0,true,false,6)
  const start=camera.position.clone(),before=root.position.clone(),view=rig.view
  const info=step(go?'':'nap',0,go)
  assert(info.rotation<.8&&info.speed<2.2,'Group photo exit jumped '+JSON.stringify(info))
  assert(abs(camera.projectionMatrix.elements[9])<.002,'Group photo exit shifted the frame')
  let maxTurn=info.rotation
  for(let i=1;i<fps;i++){
    const result=step(go?'':'nap',0,go)
    maxTurn=max(maxTurn,result.rotation)
    assert(Number.isFinite(result.speed))
  }
  assert(maxTurn*fps<200,'Group exit rotated too fast')
  assert(!rig.resting)
  assert(camera.position.distanceTo(start)>.1,'Failed to resume normal play')
  if(go)assert(root.position.distanceTo(before)>.8,'Ending blocked movement')
  else assert(abs(wrap(view-rig.view))<.01)
}
for(const fps of [24,60,144])for(const aspect of profiles){
  const stats={fps,aspect:+aspect.toFixed(2),trials:0,entry:0,exit:0,total:0,drift:0,speed:0}
  for(const start of [0,2.87,-3.13])for(const x of [-1,0,1])for(const z of [-1,0,1]){
    if(!x&&!z)continue
    const {rig,p,step}=setup({fps,aspect,start})
    for(let i=0;i<3*fps;i++)stats.entry=max(stats.entry,step('sit').arc*fps)
    const expected=start+atan2(-x,z)
    assert(abs(wrap(rig.view-start))<1e-6,'a pose changed the starting view')
    const distance=abs(wrap(expected-rig.view))/rad
    let sweep=0
    for(let i=0;i<3*fps;i++){
      const {heading,arc,speed}=step('',x,z)
      assert(abs(wrap(heading-start))<1e-6,'pose changed movement bearing')
      stats.exit=max(stats.exit,arc*fps)
      stats.speed=max(stats.speed,speed)
      sweep+=arc
    }
    assert(abs(wrap(expected-rig.view))<.005,'camera did not recover')
    assert(p.x*sin(expected)+p.z*cos(expected)>8,'missed intended path')
    stats.total=max(stats.total,sweep)
    stats.drift=max(stats.drift,sweep-distance)
    stats.trials++
  }
  summaries.push(stats)
}
console.table(summaries.map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,+v.toFixed(2)]))))
for(const stats of summaries){
  assert(stats.entry<1e-6&&stats.exit<137,'sudden change in bearing')
  // A reverse step now starts exactly 180 degrees from the destination.
  assert(stats.total<=180+1e-6&&stats.drift<1e-6,'the return took the long route')
}

for(const fps of [24,60,144])for(const aspect of profiles){
  const options={fps,aspect}
  {
    const {rig,run,camera}=setup({...options,front:true})
    const paused=shot(rig,camera)
    for(const pose of ['sit','groom','loaf','nap','stretch','roll','purr','meow','']){
      run(2,pose)
      assert.equal(rig.resting,['sit','groom','loaf','nap'].includes(pose))
      steady(paused,rig,camera,'front view '+pose)
    }
  }
  for(const affect of ['drag','zoom','face','photo','motion','moving']){
    const {rig,camera,run}=setup(options)
    if(affect==='drag')rig.drag(73,42)
    if(affect==='zoom')rig.zoom(1.27)
    if(affect==='face')rig.face(1.2)
    if(affect==='photo')rig.setPhoto(true)
    const motion=affect!=='motion',dz=affect==='moving'?1:0
    run(2,'',0,dz,motion)
    const prior=camera.fov,view=rig.view
    run(3,'sit',0,dz,motion)
    assert(!rig.resting,affect+' was overridden')
    assert(abs(wrap(view-rig.view))<.002&&abs(camera.fov-prior)<.01,affect+' framing drifted')
  }
  for(const trigger of ['zoom','drag','face','photo']){
    const {rig,run,camera}=setup(options)
    run(1.11,'groom')
    const base=rig.view,fov=camera.fov
    if(trigger==='drag')rig.drag(51,0)
    if(trigger==='zoom')rig.zoom(1.2)
    if(trigger==='face')rig.face(-.32)
    if(trigger==='photo')rig.setPhoto(true)
    run(2.6,'groom')
    const last=rig.view
    if(trigger==='drag')assert(abs(wrap(base-last))>.1)
    if(trigger==='zoom')assert(abs(wrap(base-last))<.003&&camera.fov<fov)
    if(trigger==='face')assert(abs(wrap(last+.32))<.003)
    if(trigger==='photo')assert(!rig.resting)
    run(1,'groom')
    assert(abs(wrap(last-rig.view))<.001,trigger+' should hold')
  }
  for(const configure of [
    g=>g.solid(.77,-.54,.4,.3,3.5),
    g=>{for(const s of [-1,1])g.solid(.97*s,0,.71,9,5.81)},
    g=>g.solid(0,-.91,8,.87,5.7),
    g=>g.bench(0,-.89,0)
  ]){
    const {rig,run,camera}=setup({...options,configure})
    run(3.25,'sit')
    const start=camera.position.clone()
    run(.45,'sit')
    assert(rig.resting&&camera.position.distanceTo(start)<.004,'unstable near an obstacle')
    run(2.8)
  }
  // A reply and a pedestrian on either side should never steal the view.
  for(const call of ['meow','purr']){
    const {rig,camera,run}=setup(options)
    const start=shot(rig,camera)
    run(.51,call,0,0,true,true)
    steady(start,rig,camera,call)
    run(.67,call)
    assert(!rig.resting)
    steady(start,rig,camera,call+' answer')
    run(3)
    steady(start,rig,camera,'after '+call)
  }
  for(const side of [-1,1]){
    const walker={x:side*1.2,z:-12}
    const {run,rig}=setup({...options,listeners:[walker]})
    run(3,'sit')
    assert(abs(rig.view)<1e-6,'a pedestrian changed the view')
    const prior=rig.view
    walker.x*=-1
    walker.z=1
    run(2,'groom')
    assert.equal(rig.view,prior,'passing pedestrian changed a settled shot')
  }
}
console.log('Front poses, narrow walls, posts, benches, company, photo mode, manual views and reduced motion passed')

// An empty rig cannot reproduce a phone's plume fit. Replay short presses
// and held poses with the player skeleton, changing headings while stopped.
// Test each frame, including transitions and the release back to idle.
const cat=createCat(),point=new Vector3()
cat.root.scale.setScalar(CAT_SCALE)
const markers=cat.root.children[0].skeleton.bones.filter(b=>
  ['Head','Spine','Ear','Paw'].includes(b.name)||b.name.startsWith('Tail '))
let checks=0
for(const fps of [24,60,144])for(const aspect of profiles){
  for(const scene of ['open','manual','post','arrival']){
    const ground=createGround(true),camera=new PerspectiveCamera(51,aspect,.026,735)
    if(scene==='post')ground.solid(.24,-.59,.25,.25,3.5)
    const rig=createCamera({terrain:ground},camera),move=motor(cat.root,ground)
    const dt=1/fps,p=cat.root.position
    move.reset(0,0,0)
    rig.reset(p,0,scene==='arrival')
    if(scene==='manual'){rig.drag(-73,29);rig.zoom(1.15)}
    let time=0,base,focus,aperture
    function play(action,seconds,turn=false){
      for(let i=0;i<Math.round(seconds*fps);i++){
        time+=dt
        const state=move.frame(dt,0,0)
        state.action=action
        state.greeting=action==='meow'||action==='purr'
        if(turn)cat.root.rotation.y+=dt*PI
        cat.update(time,dt,0,false,action,(i+1)*dt)
        const optics=rig.frame(time,dt,cat,state)
        if(!base){
          focus=optics.focus
          aperture=optics.aperture
          continue
        }
        assert(abs(optics.focus-focus)<1e-6&&abs(optics.aperture-aperture)<1e-6,'pose pulled focus')
        steady(base,rig,camera,scene+' '+action)
        cat.root.updateMatrixWorld(true)
        point.copy(p).y+=.28
        assert.equal(ground.sight(point,camera.position,.082,.072),1,'camera obstruction at tick '+i+' · '+scene+' '+action)
        for(const b of markers){
          point.setFromMatrixPosition(b.matrixWorld).project(camera)
          assert(abs(point.x)<1&&abs(point.y)<1&&abs(point.z)<1,scene+' '+action+' cropped '+b.name)
        }
        checks++
      }
    }
    if(scene==='arrival'){
      play('',.5)
      assert(rig.greeting&&camera.fov<35,'missing arrival portrait')
      play('',6)
      assert(!rig.greeting&&camera.fov>48,'arrival did not resolve to gameplay')
    }else play('',3)
    base=shot(rig,camera)
    if(scene==='open'){
      // The standing student ahead and the cat share one wide view.
      const crown=point.set(-1.15,3.06,3.1).project(camera).y
      assert(crown<1,'cropped the approaching student')
      const height=point.set(0,.6,0).project(camera).y-point.set(0,0,0).project(camera).y
      assert(height>(aspect<1?.29:.42),'Hummer became too small in the follow view')
    }
    for(const action of ['sit','groom','loaf','nap','meow','purr','roll','stretch','sit','groom','loaf','']){
      play(action,.18,scene==='open'||scene==='post')
    }
    for(const action of ['sit','groom','loaf','nap',''])play(action,1.55)
  }
}
console.log(checks,'animated frames held camera placement, lens, player visibility and clear sight')

// A turn into the shelf and a catch both put the plume across a phone.
// Keep all the joints in shot through the reach, hang and pull-up.
for(const aspect of profiles){
  const ground=createGround(),camera=new PerspectiveCamera(51,aspect,.026,735)
  const {x,z,w,d,h,reach}=readingLedge
  ground.solid(x,z,w,d,h).readingLedge=true
  const rig=createCamera({terrain:ground},camera),move=motor(cat.root,ground)
  const p=cat.root.position,dt=1/60
  for(const [gap,yaw] of [[.85,PI],[reach,PI/2]]){
    move.reset(x+.35*w,z-d/2-gap,yaw)
    rig.reset(p,yaw)
    for(let i=0;i<228;i++){
      if(i===45)move.jump(false)
      const state=move.frame(dt,0,0)
      state.campus=true
      cat.update(i*dt,dt,state.speed,state.jumping,'',0,state.turn,{jump:state.jump,terrain:ground})
      rig.frame(i*dt,dt,cat,state)
      cat.root.updateMatrixWorld(true)
      for(const b of markers){
        point.setFromMatrixPosition(b.matrixWorld).project(camera)
        assert(abs(point.x)<1&&abs(point.y)<1&&abs(point.z)<1,'ledge cropped '+b.name)
      }
      assert.equal(ground.sight(point.copy(p).setY(p.y+.97*CAT_SCALE),camera.position,.085,.08),1,'camera obstruction at tick '+i+' · ledge')
    }
    assert.equal(p.y,h)
  }
}

// Look up from a full-height jump in the AC 02 passage. A zoomed-out
// phone has the longest boom and should still stay below the ceiling.
for(const aspect of profiles){
  const ground=createGround(),camera=new PerspectiveCamera(51,aspect,.026,735)
  const rig=createCamera({terrain:ground},camera),p=cat.root.position
  p.set(17*PLAN,1.9,38.5*PLAN)
  rig.reset(p)
  rig.zoom(.62)
  rig.drag(0,365)
  for(let i=0;i<90;i++){
    rig.frame(i/60,1/60,cat,{jumping:true,floor:0})
    assert(camera.position.y<=4.13+1e-6,'passed through the AC 02 roof')
  }
  assert(camera.position.y>4.1,'ceiling test did not lift the camera')
}

// Replay the same inputs with and without the pose. Force the least
// forgiving case, a full reversal in a corridor 1.33 game units wide.
for(const [name,configure] of Object.entries({
  open:()=>{},corridor:g=>{for(const s of [-1,1])g.solid(.91*s,0,.49,16,4)},
  wall:g=>g.solid(0,-.91,8,.87,5.7),bench:g=>g.bench(0,-.89)
})){
  for(const pose of ['','sit']){
    let peakAngle=0,peakDistance=0,trials=0
    for(const x of [-1,0,1])for(const z of [-1,0,1]){
      if(!x&&!z)continue
      for(const at of [.07,.34,.6,.85,1.11,1.38,1.77,2.25,2.8]){
        const {step,run}=setup({configure})
        run(at,pose)
        for(let i=0;i<180;i++){
          const {speed,rotation}=step('',x,z)
          peakAngle=max(peakAngle,rotation)
          peakDistance=max(peakDistance,speed/60)
        }
        trials++
      }
    }
    console.log(name,pose||'walking',trials,'cases. Peak degrees and displacement per tick',
      peakAngle.toFixed(3),peakDistance.toFixed(3))
    assert(peakAngle<5&&peakDistance<.21,'abrupt turn in '+name)
  }
}

// A clear boom can still leave a recessed door or window jamb right in
// front of the lens. Cast through the actual elevations over the screen,
// including the trim that projects beyond the motor's collision boxes.
const ray=new Raycaster(),sample=new Vector2(),forward=new Vector3()
let wallShots=0
for(const [kind,x,z,w,d,h,turn,name] of blocks){
  if(name!=='AC 04'&&name!=='RH 1')continue
  const block=building(kind,w,d,h,name),ground=createGround()
  const site=placement(x,z,turn*PI/2)
  block.position.set(x,0,z)
  block.rotation.y=site.yaw
  block.updateMatrixWorld(true)
  for(const part of block.userData.solids)siteBox(ground.solid,site,...part)
  const back=d/2+offsetFor(kind,name)
  for(const aspect of profiles){
    const camera=new PerspectiveCamera(51,aspect,.026,735)
    const rig=createCamera({terrain:ground},camera),move=motor(cat.root,ground)
    for(const [s,t,angle] of [[2.61,back+.17,PI/2],[-w/2-.17,3,0],[0,-d/2-.17,-PI/2]]){
      const start=onSite(site,s,t),yaw=site.yaw+angle
      const dt=1/60,width=max(318,Math.min(730,max(.51,aspect)*402))
      for(const pitch of [-.12,.24]){
        move.reset(start.x,start.z,yaw)
        rig.reset(cat.root.position,yaw-.13)
        rig.drag(-.13*width/PI,pitch/.00286)
        let base
        for(let i=0;i<237;i++){
          const state=move.frame(dt,0,0)
          state.action=i<210?'':'sit'
          cat.update(i*dt,dt,0,false,state.action,max(0,i-210)*dt)
          rig.frame(i*dt,dt,cat,state)
          assert.equal(ground.sight(point.copy(cat.root.position).setY(cat.root.position.y+.28),
            camera.position,.082,.072),1,'camera obstruction at tick '+i+' · '+name)
          if(i===209)base=shot(rig,camera)
          if(i>=210)steady(base,rig,camera,name+' pose by the wall')
        }
        assert(abs(wrap(rig.view-yaw))<1e-5,'wall replaced manual drag')
        point.copy(cat.root.position).project(camera)
        assert(abs(point.x)<.18&&abs(point.y)<.84,'wall lost the player')
        camera.getWorldDirection(forward)
        let covered=0
        for(let i=0;i<13;i++)for(let j=0;j<7;j++){
          ray.setFromCamera(sample.set((2*i+1)/13-1,(2*j+1)/7-1),camera)
          ray.near=camera.near
          ray.far=1.05/ray.ray.direction.dot(forward)
          if(ray.intersectObject(block,true).length)covered++
        }
        assert(covered<.30*13*7,name+' filled the near frame '+covered+'/91')
        wallShots++
      }
    }
  }
}
assert.equal(wallShots,24,'missing AC 04 or RH 1 wall views')
console.log(wallShots,'recessed entrances, returns and rear elevations held the manual view')

// At a low pitch the plume can be nearer than the shoulder as a turn
// retracts the camera. Cover the narrow tablet and landscape phone.
for(const drag of [false,true]){
  const cat=createCat()
  cat.root.scale.setScalar(CAT_SCALE)
  const markers=cat.root.children[0].skeleton.bones.filter(b=>
    ['Head','Spine','Ear','Paw'].includes(b.name)||b.name.startsWith('Tail '))
  const aspect=drag?844/390:3/4,dt=1/30
  const ground=createGround(),camera=new PerspectiveCamera(51,aspect,.026,735)
  ground.solid(0,0,drag?20:6,drag?6:20,4)
  const rig=createCamera({terrain:ground},camera),move=motor(cat.root,ground)
  const yaw=drag?PI/2:0
  move.reset(drag?0:-3.34,drag?-3.34:0,yaw)
  rig.reset(cat.root.position,yaw)
  rig.drag(0,-.27/.00286)
  for(let i=0;i<90;i++){
    if(drag&&i>=14&&i<43)rig.drag(-2.8*dt*730/PI,0)
    const x=!drag&&i>=61?-.67:0,z=!drag&&i>=14&&i<61?.67:0
    const state=move.frame(dt,x,z)
    state.moving=!!(x||z)
    state.campus=true
    cat.update(i*dt,dt,state.speed,false,'',0,state.turn)
    rig.frame(i*dt,dt,cat,state)
    cat.root.updateMatrixWorld(true)
    for(const b of markers){
      point.setFromMatrixPosition(b.matrixWorld).project(camera)
      assert(abs(point.x)<1&&abs(point.y)<1&&abs(point.z)<1,'low turn cropped '+b.name)
    }
  }
}
