import {Vector3} from 'three'
import {panInView} from './audio.js'
import {bodyRadius,CAT_SCALE} from './scale.js'
import {actions} from './actions.js'
import {cats,centre,spawn,wrap,readingLedge} from './layout.js'
import {discover} from './combos.js'
import {advance,explorationTarget,atReadingLedge,butterflies,confirmNewGame,distance,objective,readProgress,resolve,restore,saveProgress,validTarget} from './progress.js'
import {createFriends} from './friends.js'
import {createTrails} from './trails.js'

// Reward the recognisable moment of the move, before the recovery animation.
// A pounce launches immediately and can carry Hummer past Nimbu in one leap.
const invitations=cats.map(cat=>({action:cat.action,text:cat.ask,name:cat.name}))
const catches=cats.map(cat=>cat.ledge&&{
  jump:{action:'jump',text:'Jump up to '+cat.name,name:cat.name},
  hang:{action:'jump',text:'Release to climb',name:cat.name,holding:true}
})
const sunset={action:'nap',text:'Nap with your friends'}
const finaleLength=6

export function createAdventure(world,audio,notify,win,camera) {
  const {terrain,perches}=world
  const friends=createFriends(world,audio,camera)
  const trails=createTrails(world.scene,terrain,world.low)
  const stage=new Vector3(centre.x,terrain.floor(centre.x,centre.z),centre.z)
  const caps=perches.map(p=>terrain.near?.(p.x,p.z).find(b=>
    Math.abs(b.x-p.x)<.01 && Math.abs(b.z-p.z)<.01 && Math.abs(b.h-p.y)<.01))
  const position=new Vector3(),grounded=new Vector3(),routeStart=new Vector3()
  const focus=new Vector3(),probe=new Vector3(),eye=new Vector3(),landmark=new Vector3()
  let state,checkpoint,near,aim,target,route=[],endingTime=-1
  let dirty=false,saveAge=0,interest=null,temporary=false

  function save() {
    if(!state||temporary)return false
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
    if(state.target.type==='cat'&&cats[state.target.index].ledge){
      // The final gold prints run up the wall. Route to the reachable
      // patch below it instead of asking the walking grid to scale it.
      approach=cats[state.target.index]
      jumps=[target]
      if(Math.abs(grounded.y-target.y)<.08&&distance(grounded,target)<3.6){
        route=[start,target]
        return
      }
    }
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

  // Aim at the furthest clear point along the trail when a building
  // blocks the destination. Re-sample at command time, including the
  // standing start after resuming a paused trail.
  let cachedRoute,waypoint,remainingWalk=0
  function bearing(refresh=true){
    if(!target||!terrain.sight)return target
    if(refresh&&grounded.distanceToSquared(routeStart)>.03)navigate()
    if(route===cachedRoute)return waypoint
    cachedRoute=route
    waypoint=nextVisible()
    if(state.target?.type==='stage')remainingWalk=distanceAfter(waypoint)
    return waypoint
  }
  // Walking round the amphitheatre rim brings the cat no closer to its
  // centre for several seconds. Count down through the open aisle. Skip
  // the grid's alternating X/Z steps where a straight walk is possible.
  function distanceAfter(point){
    let i=route.indexOf(point),length=0
    if(i<0||point===target)return 0
    const from={x:0,y:.26,z:0},to={...from}
    while(i<route.length-1){
      from.x=route[i].x;from.z=route[i].z
      let j=Math.min(i+16,route.length-1)
      for(;j>i+1;j--){
        to.x=route[j].x;to.z=route[j].z
        if(terrain.sight(from,to,.35,0)===1)break
      }
      length+=distance(route[i],route[j])
      i=j
    }
    return length
  }
  function nextVisible(){
    const origin={x:grounded.x,y:grounded.y+.48,z:grounded.z}
    // A cat at the edge of a wall can already be inside the route's
    // extra clearance. Allow him to leave along the actual movement
    // radius for one short stride, then require the full margin again.
    const tight=terrain.floor(origin.x,origin.z,Infinity,.325)>origin.y-.06
    const visible=point=>{
      const end={x:point.x,z:point.z,y:(point.y??terrain.base(point.x,point.z))+.48}
      if(terrain.sight(origin,end,.325,.06)<1){
        if(!tight)return false
        const f=Math.min(1,2.8/distance(origin,end))
        const edge={x:origin.x+(end.x-origin.x)*f,y:origin.y+(end.y-origin.y)*f,z:origin.z+(end.z-origin.z)*f}
        if(terrain.sight(origin,edge,bodyRadius(CAT_SCALE),.06)<1||terrain.sight(edge,end,.325,.06)<1)return false
      }
      // A line of sight across the pool need not be a walking route.
      if(terrain.water&&!terrain.water(origin.x,origin.z)&&!terrain.water(end.x,end.z)){
        const n=Math.ceil(distance(origin,end)/.56)
        for(let i=1;i<n;i++)if(terrain.water(origin.x+(end.x-origin.x)*i/n,origin.z+(end.z-origin.z)*i/n,.36))return false
      }
      return true
    }
    if(visible(target))return target
    let first
    for(let i=1;i<route.length;i++){
      const pt=route[i]
      if(distance(grounded,pt)<.68)continue
      first??=pt
      if(distance(grounded,pt)>22)break
      if(visible(pt))first=pt
    }
    return first??target
  }
  function destination() {
    advance(state)
    const goal=resolve(state),site=goal?.ledge??goal
    target=site?landmark.set(site.x,site.y??terrain.floor(site.x,site.z),site.z):null
    navigate()
  }

  function track(mark) {
    if(mark===null&&explorationTarget(state?.target)&&endingTime<0){
      state.target=objective(state)
      destination()
      save()
      return true
    }
    if(!state || endingTime>=0 || !validTarget(state,mark) || (state.finished && mark.type==='stage'))return false
    state.target={type:mark.type,index:mark.index}
    destination()
    save()
    return true
  }

  function visit(index){
    const mark={type:'room',index}
    if(temporary||!validTarget(state,mark))return false
    if(!state.visits.includes(index)){
      state.visits.push(index)
      notify(discover(state.purse,'room',resolve(state,mark).name))
    }
    if(state.target?.type==='room'&&state.target.index===index){
      state.target=objective(state)
      destination()
    }
    return save()
  }

  function reset(fresh=false,practice=false) {
    // Guard the write itself, including autosaves, pause, pagehide and exit.
    temporary=practice
    if(fresh&&!temporary)confirmNewGame()
    state=restore(perches,fresh||temporary?null:readProgress())
    // Discard old placements inside towers if the campus layout changed.
    if(terrain.floor(state.player.x,state.player.z)>=5)state.player={...spawn}
    checkpoint={...state.player}
    grounded.set(checkpoint.x,terrain.floor(checkpoint.x,checkpoint.z),checkpoint.z)
    if(atReadingLedge(checkpoint,.16)&&grounded.y===readingLedge.h)checkpoint.onReadingLedge=true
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
    return {...state,purse:{...state.purse,bestLine:state.purse.bestLine.slice(),discoveries:state.purse.discoveries.slice()},player:{...state.player},target:state.target&&{...state.target},
      friends:state.friends.slice(),found:state.found.slice(),climbs:state.climbs.slice(),visits:state.visits.slice(),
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
      if(atReadingLedge(player,.16)&&Math.abs(player.y-readingLedge.h)<.04){
        checkpoint.onReadingLedge=true
      }else delete checkpoint.onReadingLedge
      dirty=true
    }
  }

  function reward(point,kind,text,linger=0) {
    trails.burst(point,kind,linger)
    audio.effect(kind==='perch'?'confirm':kind,panInView(camera,position,point,2.4,.72),kind==='perch'?.82:1)
    if(kind!=='perch')interest={point:point.clone(),kind,age:0}
    if(kind==='butterfly'||kind==='perch')text=discover(state.purse,kind,text)
    destination()
    save()
    notify(text)
  }
  function collect(wing,airborne,watching) {
    if(wing && wing.distance<1.46 && position.y>wing.point.y-.93 && position.y<wing.point.y+2.26 && !state.found.includes(wing.index)) {
      state.found.push(wing.index)
      reward(wing.point,'butterfly',state.found.length===butterflies.length?
        'All '+butterflies.length+' butterflies found!':'Butterfly found · '+state.found.length+'/'+butterflies.length,watching?.88:0)
    }
    if(airborne)return
    const index=perchAt(position)
    if(index<0 || state.climbs.includes(index))return
    const p=perches[index]
    state.climbs.push(index)
    reward(p,'perch',p.name+' · '+state.climbs.length+'/'+perches.length+' perches')
  }

  function interact(friend,action,age,airborne,holding) {
    const previous=near
    near=null
    if(friend) {
      const {index,point}=friend,cat=cats[index]
      if(cat.ledge){
        const {x,z,w,d,h,reach}=cat.ledge
        const dx=Math.abs(position.x-x)-w/2,dz=Math.abs(position.z-z)-d/2
        const gap=Math.hypot(Math.max(0,dx),Math.max(0,dz))
        if(gap<=reach+1e-6&&holding){near=catches[index].hang;return}
        if(!airborne&&gap>.009&&gap<=reach+1e-6&&Math.abs(position.y)<.04){
          near=catches[index].jump
          return
        }
        // Neither a near miss in the air nor a nap at the base counts.
        if(airborne||gap>.16||Math.abs(position.y-h)>.075)return
      }
      const launch=action==='pounce' && age<=.18
      const radius=previous===invitations[index]?(launch?4.55:3.86):3.48
      if(friend.distance<radius && Math.abs(position.y-point.y)<1.32 && (!airborne||launch)) {
        near=invitations[index]
        if(action===cat.action && age>=actions[action].inviteAt && (action!=='pounce'||launch)) {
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
    eye.copy(position);eye.y+=.48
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
      const rise=interest.kind==='heart'?.5:.79+interest.age*.89
      glance(interest.point,rise,5.1,.32)
    }
    if(friend)glance(friend.point,.48,7.2,.8)
    if(wing && !state.found.includes(wing.index))glance(wing.point,.79+.16*Math.sin(t*2.3),5.8)
    if(state.target?.type==='perch' && target)glance(target,.16,5.65,1.12)
  }

  function update(t,dt,player,action='',actionTime=0,moving=false,airborne=false,playerAngle,roam=false,holding=false) {
    remember(player,playerAngle,airborne)
    if(endingTime>=0)endingTime=Math.min(finaleLength,endingTime+dt)
    else {
      saveAge+=dt
      if(interest && (interest.age+=dt)>1.32)interest=null
      const wing=trails.nearest(position),friend=friends.nearest(position)
      // Collect once across both walks. The two timed/practice modes use a
      // temporary journal and must never touch discoveries or invitations.
      if(!temporary)collect(wing,airborne,!moving&&!action&&!airborne)
      if(roam||temporary)near=null
      else interact(friend,action,actionTime,airborne,holding)
      if(endingTime<0) {
        attention(friend,wing,t,moving,airborne)
        if((!roam||explorationTarget(state.target)) && target && grounded.distanceToSquared(routeStart)>.52)navigate()
        if(!temporary && dirty && !airborne && saveAge>=4)save()
      }
    }
    friends.update(t,dt,position,action,actionTime,endingTime)
    trails.update(t,dt,position,state.found,roam&&!explorationTarget(state.target)?[]:route)
    // The invitation is complete even if the player closes this tab.
    // Leave the family in the last shot until they choose to move on.
    if(!state.finished && endingTime>=finaleLength-1e-7) {
      endingTime=finaleLength
      state.finished=true
      destination()
      save()
      win(state)
    }
  }
  function leaveSunset(){
    if(endingTime<0||!state.finished)return false
    endingTime=-1
    return true
  }
  return {reset,update,snapshot,track,visit,save,bearing,leaveSunset,wash:friends.wash,
    get state(){return state},get near(){return near},get aim(){return aim},
    get butterfly(){return aim&&trails.butterfly(aim)},
    get waypoint(){return bearing(false)},
    get walkDistance(){
      if(!target||state.target?.type!=='stage')return
      return distance(position,bearing(false))+remainingWalk
    },
    get endingTime(){return endingTime},get target(){return target}}
}
