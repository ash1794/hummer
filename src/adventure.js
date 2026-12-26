import {Vector3} from 'three'
import {cats,centre,spawn,clamp,wrap} from './layout.js'
import {advance,butterflies,distance,objective,readProgress,resetSave,resolve,restore,saveProgress,validTarget} from './progress.js'
import {createFriends} from './friends.js'
import {createTrails} from './trails.js'

// Reward the recognisable moment of the move, before the recovery animation.
// A pounce launches immediately and can carry Hummer past Nimbu in one leap.
const respondAt={meow:.55,purr:1.12,pounce:0,nap:1.35,roll:1.06}
const invitations=cats.map(cat=>({action:cat.action,text:cat.ask}))
const sunset={action:'nap',text:'Nap with your friends'}
const finaleLength=6

export function createAdventure(world,audio,notify,win) {
  const {terrain,perches}=world
  const friends=createFriends(world,audio)
  const trails=createTrails(world.scene,terrain,world.low)
  const stage=new Vector3(centre.x,terrain.floor(centre.x,centre.z),centre.z)
  const caps=perches.map(p=>terrain.near?.(p.x,p.z).find(b=>
    Math.abs(b.x-p.x)<.01 && Math.abs(b.z-p.z)<.01 && Math.abs(b.h-p.y)<.01))
  const position=new Vector3(),grounded=new Vector3(),routeStart=new Vector3()
  const focus=new Vector3(),probe=new Vector3(),eye=new Vector3(),landmark=new Vector3()
  let state,checkpoint,near,aim,target,route=[],endingTime=-1
  let dirty=false,saveAge=0,interest=null

  function save() {
    if(!state)return false
    const written=saveProgress({...state,player:checkpoint})
    dirty=!written
    saveAge=0
    return written
  }

  function perchAt(p) {
    return perches.findIndex((top,i)=>{
      if(Math.abs(p.y-top.y)>.075)return false
      const box=caps[i]
      if(!box)return distance(p,top)<1.3
      return p.x>box.left-.15 && p.x<box.right+.15 && p.z>box.front-.15 && p.z<box.back+.15
    })
  }

  // A high cap may be surrounded entirely by unwalkable cells. Navigate
  // to the foot of its climbing sequence, then trace each remaining jump.
  // Perches in a sequence are laid out in traversal order in perches.js.
  function navigate() {
    routeStart.copy(grounded)
    if(!target){route=[];return}
    const start={x:grounded.x,z:grounded.z}
    let approach=target, jumps=[]
    if(state.target.type==='perch'){
      const last=state.target.index
      let first=last
      while(first>0 && distance(perches[first],perches[first-1])<5)first--
      const on=perchAt(grounded)
      // Once on the climbing route, stay on top. Asking a ground-level
      // pathfinder to connect two caps sends the player back to the lawn.
      if(on>=first && on<last){route=[start,...perches.slice(on+1,last+1)];return}
      if(on>last && distance(grounded,target)<5){route=[start,target];return}
      approach=perches[first]
      jumps=perches.slice(first+1,last+1)
    }
    const walk=world.route(grounded,approach)
    route=[start,...walk]
    if(distance(route.at(-1),approach)>.01)route.push(approach)
    route.push(...jumps)
  }

  function destination() {
    advance(state)
    const goal=resolve(state)
    target=goal?landmark.set(goal.x,goal.y??terrain.floor(goal.x,goal.z),goal.z):null
    navigate()
  }

  function track(mark) {
    if(!state || endingTime>=0 || !validTarget(state,mark) || (state.finished && mark.type==='stage'))return false
    state.target={type:mark.type,index:mark.index}
    destination()
    save()
    return true
  }

  function reset(fresh=false) {
    if(fresh)resetSave()
    state=restore(perches,fresh?null:readProgress())
    // Discard old placements inside towers if the campus layout changed.
    if(terrain.floor(state.player.x,state.player.z)>=5)state.player={...spawn}
    checkpoint={...state.player}
    grounded.set(checkpoint.x,terrain.floor(checkpoint.x,checkpoint.z),checkpoint.z)
    position.copy(grounded)
    endingTime=-1
    saveAge=0
    dirty=false
    near=aim=interest=null
    friends.reset(state)
    destination()
    // Expire any previous game's short-lived bursts, and synchronise the
    // butterfly mask before the first call to nearest().
    trails.update(0,finaleLength,grounded,state.found,[])
    if(fresh)save()
    return state
  }

  function snapshot() {
    return {...state,player:{...state.player},target:state.target&&{...state.target},
      friends:state.friends.slice(),found:state.found.slice(),climbs:state.climbs.slice(),
      perches:state.perches.map(p=>({...p})),
      route:route.map(({x,z})=>({x,z}))}
  }

  function remember(player,angle,airborne) {
    position.copy(player)
    const facing=Number.isFinite(angle)?wrap(angle):state.player.angle
    Object.assign(state.player,{x:player.x,z:player.z,angle:facing})
    // The journal can show Hummer mid-jump. A resumed game needs a valid
    // supporting surface, including when he is hanging over a ledge.
    if(airborne || Math.abs(player.y-terrain.floor(player.x,player.z))>.12)return
    grounded.copy(player)
    if(checkpoint.x!==player.x || checkpoint.z!==player.z || checkpoint.angle!==facing) {
      Object.assign(checkpoint,state.player)
      dirty=true
    }
  }

  function pan(point) {
    const {angle}=state.player
    return clamp(((position.z-point.z)*-Math.sin(angle)+(position.x-point.x)*Math.cos(angle))/
      Math.max(2.4,distance(point,position)),-.72,.72)
  }
  function reward(point,kind,text) {
    trails.burst(point,kind)
    audio.effect(kind==='perch'?'confirm':kind,pan(point),kind==='perch'?.82:1)
    if(kind!=='perch')interest={point:point.clone(),kind,age:0}
    destination()
    save()
    notify(text)
  }
  function collect(wing,airborne) {
    if(wing && wing.distance<1.46 && position.y>wing.point.y-.93 && position.y<wing.point.y+2.26 && !state.found.includes(wing.index)) {
      state.found.push(wing.index)
      reward(wing.point,'butterfly',state.found.length===butterflies.length?
        'All '+butterflies.length+' butterflies found!':'Butterfly found · '+state.found.length+'/'+butterflies.length)
    }
    if(airborne)return
    const index=perchAt(position)
    if(index<0 || state.climbs.includes(index))return
    const p=perches[index]
    state.climbs.push(index)
    reward(p,'perch',p.name+' · '+state.climbs.length+'/'+perches.length+' perches')
  }

  function interact(friend,action,age,airborne) {
    const previous=near
    near=null
    if(friend) {
      const {index,point}=friend,cat=cats[index]
      const launch=action==='pounce' && age<=.18
      const radius=previous===invitations[index]?(launch?4.55:3.86):3.48
      if(friend.distance<radius && Math.abs(position.y-point.y)<1.32 && (!airborne||launch)) {
        near=invitations[index]
        if(action===cat.action && age>=respondAt[action] && (action!=='pounce'||launch)) {
          near=null
          state.friends.push(index)
          friends.invite(index)
          reward(point,'heart',cat.reply)
        }
      }
    }
    if(state.finished || airborne || distance(position,stage)>2.55 || Math.abs(position.y-stage.y)>.22)return
    if(state.friends.length<cats.length) {
      if(state.target?.type==='stage') {
        state.target=objective(state)
        destination()
        save()
        notify('Invite '+cats[state.target.index].name+' to the sunset catnap.')
      }
      return
    }
    near=sunset
    if(action!=='nap')return
    endingTime=0
    near=aim=interest=target=null
    route=[]
    friends.gather()
    trails.burst(stage,'finale')
    audio.effect('heart',0,.84)
  }

  function attention(friend,wing,t,moving,airborne) {
    aim=null
    if(airborne)return
    const angle=state.player.angle
    eye.copy(position);eye.y+=.93
    let best=Infinity
    function glance(point,height,maxRange,weight=1) {
      const d=distance(point,position)
      if(d<.28 || d>maxRange || d*weight>=best)return
      const forward=((point.x-position.x)*Math.sin(angle)+(point.z-position.z)*Math.cos(angle))/d
      if(forward<(moving?.32:-.16))return
      probe.set(point.x,point.y+height,point.z)
      if(terrain.sight && terrain.sight(eye,probe,.04,.015)<.98)return
      best=d*weight
      aim=focus.copy(probe)
    }
    if(interest) {
      const rise=interest.kind==='heart'?.91:1.33+interest.age*.89
      glance(interest.point,rise,5.1,.32)
    }
    if(friend)glance(friend.point,.85,7.2,.8)
    if(wing && !state.found.includes(wing.index))glance(wing.point,1.33+.16*Math.sin(t*2.3),5.8)
    if(state.target?.type==='perch' && target)glance(target,.16,5.65,1.12)
  }

  function update(t,dt,player,action='',actionTime=0,moving=false,airborne=false,playerAngle) {
    remember(player,playerAngle,airborne)
    if(endingTime>=0)endingTime+=dt
    else {
      saveAge+=dt
      if(interest && (interest.age+=dt)>1.32)interest=null
      const wing=trails.nearest(position),friend=friends.nearest(position)
      collect(wing,airborne)
      interact(friend,action,actionTime,airborne)
      if(endingTime<0) {
        attention(friend,wing,t,moving,airborne)
        if(target && grounded.distanceToSquared(routeStart)>.52)navigate()
        if(dirty && !airborne && saveAge>=4)save()
      }
    }
    friends.update(t,dt,position,action,actionTime,endingTime)
    trails.update(t,dt,position,state.found,route)
    if(endingTime>=finaleLength-1e-7) {
      endingTime=-1
      state.finished=true
      destination()
      save()
      win(state)
    }
  }
  return {reset,update,snapshot,track,save,
    get state(){return state},get near(){return near},get aim(){return aim},
    get endingTime(){return endingTime},get target(){return target}}
}
