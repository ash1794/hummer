import {Vector3} from 'three'
import {bellStart,field} from './bell.js'
import {createRules} from './late.js'
import {bellMoves} from './bell-input.js'
import {createBellCast} from './bell-cast.js'
import {classShot} from './class-shot.js'
import {createClassCamera} from './class-camera.js'

// All eight students use the outdoor world, its real sight lines and the
// player's motor. Leave the evening's journal, cast and money untouched.
export function createRound({world,camera,cat,renderer,optics,low,audio}){
  const {step,f}=field(createRules,world.terrain)
  const rig=createClassCamera(world,camera)
  const detect=bellMoves(),pin=new Vector3()
  const cast=createBellCast(world.scene)
  const player={x:0,y:0,z:0,yaw:0,speed:0}
  let photo,shot=false
  world.life.visible=false
  f.started=false
  f.lead=f.actors[1]
  function nearest(){
    if(f.lead&&!f.lead.won)return f.lead
    let goal
    for(const a of f.actors)if(!a.won&&(!goal||a.d<goal.d))goal=a
    return goal
  }
  function tick(dt,action,age,m,moving){
    if(f.done||!dt)return
    if(!f.started){
      if(!action&&!moving&&!m.jump&&!m.jumping)return
      f.started=true
    }
    const {x,y,z}=cat.root.position
    player.x=x;player.y=y;player.z=z
    player.speed=m.speed;player.yaw=cat.root.rotation.y
    const before=f.count
    step(dt,player,detect(dt,action,age,m),action,age)
    if(f.count>before){
      f.photoAt=f.t
      audio.effect('shutter',0,.95)
    }
    if(f.done){
      f.key='';f.hint='';f.guide=''
      audio.effect('bell',0,.86)
    }
  }
  function frame(t,dt){
    cast.update(t,dt,cat.root.position,f.actors)
    const a=nearest()
    f.pin=null
    if(!a)return
    pin.set(a.x,3.37,a.z).project(camera)
    const angle=Math.atan2(a.x-f.cat.x,a.z-f.cat.z)-rig.view
    const back=Math.cos(angle)<0
    f.pin={x:pin.x,y:pin.y,behind:back,angle,d:a.d,id:a.id,want:a.want,until:a.until}
  }
  return {f,rig,start:bellStart,tick,frame,nearest,
    capture(time){
      if(!f.done||shot)return photo
      shot=true
      // Capture only after the clock is paused. Staging the real cat and
      // winners changes their transforms until the next start.
      try{photo=classShot({world,camera,cat,renderer,optics,low,cast,actors:f.actors,time})}
      catch{photo=null}
      return photo
    },
    dispose(){
      world.life.visible=true
      cast.dispose()
      photo=null
    }
  }
}
