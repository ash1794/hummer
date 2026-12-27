import assert from 'node:assert/strict'
import {CAT_SCALE,PLAN,mapPoint} from '../src/scale.js'
import {Group,Scene,Vector3} from 'three'
import {createAdventure} from '../src/adventure.js'
import {blocks,cats,centre,spawn} from '../src/layout.js'
import {createPerches} from '../src/perches.js'
import {createGround,motor,navigatorFor} from '../src/physics.js'
import {butterflies,distance,readProgress,saveProgress} from '../src/progress.js'
import {placeProps} from '../src/props.js'

const scene=new Scene(),terrain=createGround()
for(const [kind,x,z,w,d,h,turn] of blocks) {
  if(kind==='academic')for(const side of [-1,1])terrain.solid(x+side*(w+7*PLAN)/4,z,(w-7*PLAN)/2,d,h)
  else terrain.solid(x,z,turn%2?d:w,turn%2?w:d,h)
}
placeProps(scene,terrain.solid)
const {perches}=createPerches(scene,terrain,true)
const world={scene,terrain,route:navigatorFor(terrain),perches,low:true}
const audio=[],messages=[],wins=[]
const quest=createAdventure(world,{effect:name=>audio.push(name)},s=>messages.push(s),s=>wins.push(s))
const at=p=>new Vector3(p.x,p.y??terrain.floor(p.x,p.z),p.z)
const marker=(type,index=0)=>({type,index})
let t=0
function tick(p,action='',age=0,{air=false,moving=false,angle=0,dt=1/60,holding=false}={}) {
  t+=dt
  quest.update(t,dt,at(p),action,age,moving,air,angle,false,holding)
}

// Use a disposable save slot even if Node has a persistent Web Storage file.
const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
let record=null
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:()=>record,setItem:(_,value)=>{record=value},removeItem:()=>{record=null}
}})
assert.equal(quest.reset(true),quest.state)
assert.deepEqual(quest.state.target,marker('cat'))
assert.equal(quest.target.distanceTo(at(cats[0])),0)
assert.equal(distance(quest.snapshot().route.at(-1),cats[0]),0)
assert.equal(quest.endingTime,-1)
for(const invalid of [null,{},marker('wing'),marker('cat',5),marker('perch',-.5)])assert.equal(quest.track(invalid),false)
tick(spawn)
assert.equal(quest.near,null)
assert.equal(quest.aim,null)
const approach={...butterflies[0],z:butterflies[0].z-3.75}
tick(approach)
assert.equal(distance(quest.aim,butterflies[0]),0)
tick(approach,'',0,{angle:Math.PI})
assert.equal(quest.aim,null)
const copy=quest.snapshot()
copy.friends.push(4);copy.route[0].x=0;copy.player.x=0;copy.target.type='stage'
assert.deepEqual(quest.state.friends,[])
assert.equal(quest.state.target.type,'cat')
assert.equal(quest.state.player.x,spawn.x)
assert.equal(quest.snapshot().route[0].x,spawn.x)

// The journal follows the player in flight. Saves retain the last safe footing.
const checkpoint={...mapPoint(-10,48),angle:.64}
tick(checkpoint,'',0,{angle:checkpoint.angle,dt:4})
assert.deepEqual(readProgress().player,checkpoint,'Physical save coordinates were rescaled')
tick({...butterflies[0],y:3},'',0,{air:true})
assert.equal(quest.snapshot().player.z,butterflies[0].z)
assert.equal(quest.save(),true)
assert.deepEqual(readProgress().player,checkpoint,'Airborne pose replaced the grounded checkpoint')
assert.deepEqual(quest.state.found,[])
assert.equal(quest.track(marker('butterfly',1)),true)
tick(butterflies[0]);tick(butterflies[0])
assert.deepEqual(quest.state.found,[0])
assert.deepEqual(quest.state.target,marker('butterfly',1))
assert.equal(quest.track(marker('butterfly')),false)
assert.deepEqual(quest.reset().target,marker('butterfly',1))
tick(butterflies[0])
tick(butterflies[1])
assert.deepEqual(quest.state.target,marker('cat'))
assert.equal(audio.filter(s=>s==='butterfly').length,2)

// The high lookout needs two approach steps, then a real catch and pull-up.
quest.track(marker('perch',2))
assert.deepEqual(quest.snapshot().route.slice(-3),perches.slice(0,3).map(({x,z})=>({x,z})))
tick({...perches[2],y:0})
tick(perches[2],'',0,{air:true})
assert.deepEqual(quest.state.climbs,[])
tick(perches[0])
assert.deepEqual(quest.snapshot().route,perches.slice(0,3).map(({x,z})=>({x,z})))
const root=new Group()
root.scale.setScalar(CAT_SCALE)
const move=motor(root,terrain)
move.reset(perches[1].x,perches[1].z+.35,0)
move.jump(true)
const events=[]
for(let i=0;i<120;i++) {
  const frame=move.frame(1/60,0,i<50?1:0)
  if(frame.holding)move.releaseJump()
  events.push(...frame.events)
  tick(root.position,'',0,{air:frame.jumping})
  if(frame.jumping)assert.deepEqual(quest.state.climbs,[0,1])
}
assert.deepEqual(events,['takeoff','catch','climb','land'])
assert.deepEqual(quest.state.climbs,[0,1,2])
assert.equal(quest.track(marker('perch',2)),false)
assert.equal(readProgress().player.z,root.position.z)
assert.equal(quest.reset().player.z,root.position.z)
const descent=quest.snapshot().route
assert.equal(distance(descent.at(-1),cats[0]),0)
assert.ok(descent.every((p,i)=>!i||distance(descent[i-1],p)<5))

// An early visit to the stage redirects to the first missing invitation.
quest.track(marker('stage'))
tick(centre,'nap',2)
assert.equal(quest.endingTime,-1)
assert.deepEqual(quest.state.target,marker('cat'))
for(const [i,cat] of cats.entries()) {
  let p=at({...cat,z:cat.z-2}),heading=0
  const age=[.55,1.12,0,1.35,1.06][i]
  assert.deepEqual(quest.state.target,marker('cat',i))
  if(cat.ledge){
    const {x,z,h}=cat.ledge
    heading=Math.PI
    move.reset(cat.x,cat.z,heading)
    tick(root.position,'nap',2,{angle:heading})
    assert.equal(quest.state.friends.length,i)
    assert.equal(quest.near.text,'Jump up to Footnote')
    assert.equal(quest.target.y,h)
    const catchEvents=[]
    move.jump(true)
    for(let j=0;j<160;j++){
      const frame=move.frame(1/60,0,0)
      catchEvents.push(...frame.events)
      tick(root.position,'',0,{air:frame.jumping,holding:frame.holding,angle:heading})
      if(frame.holding){
        assert.equal(quest.near.text,'Release to climb')
        assert.equal(quest.near.holding,true)
        quest.save()
        assert.equal(readProgress().player.z,cat.z)
        assert(!readProgress().player.onReadingLedge)
        move.releaseJump()
      }
      if(frame.events.includes('land'))break
    }
    assert.deepEqual(catchEvents,['takeoff','catch','climb','land'])
    assert.equal(root.position.y,h)
    assert.equal(quest.near.action,'nap')
    assert.deepEqual(quest.state.climbs,[0,1,2])
    quest.save()
    const old=readProgress()
    assert.equal(old.player.onReadingLedge,true)
    assert.equal(quest.reset().player.z,root.position.z)
    // Legacy ground saves under the newly raised surface must never
    // award a free landing, including a save beside the old marker.
    record=JSON.stringify({...old,player:{x,z,angle:0}})
    assert.deepEqual(quest.reset().player,{x:cat.x,z:cat.z,angle:Math.PI})
    record=JSON.stringify(old)
    quest.reset()
    p=at(root.position)
  }
  tick(p,'',0,{angle:heading})
  assert.deepEqual(quest.near,{action:cat.action,text:cat.ask,name:cat.name})
  assert.equal(distance(quest.aim,cat.ledge??cat),0)
  tick(p,'groom',2)
  tick(p,cat.action,age?age-.04:.36)
  assert.equal(quest.state.friends.length,i)
  if(cat.action==='pounce') {
    move.reset(p.x,p.z,0)
    assert.ok(move.pounce())
    const frame=move.frame(1/60,0,0)
    assert.equal(frame.jumping,true)
    tick(root.position,cat.action,1/60,{air:frame.jumping})
  } else tick(p,cat.action,age)
  assert.equal(quest.near,null)
  assert.equal(messages.at(-1),cat.reply)
  tick(p,cat.action,age+.05)
  assert.equal(quest.state.friends.length,i+1)
  assert.equal(quest.track(marker('cat',i)),false)
  assert.deepEqual(readProgress().friends,quest.state.friends)
  if(i===1)assert.deepEqual(quest.reset().friends,[0,1])
}
assert.equal(audio.filter(s=>s==='heart').length,5)
assert.deepEqual(quest.state.target,marker('stage'))
// A ray from the library side could see past a corner that both paws
// struck. Run into the final aisle from every direction, including that
// precise substep on each side. A guided route never needs a charged leap.
{
  const runner=new Group(),p=runner.position
  runner.scale.setScalar(CAT_SCALE)
  const walk=motor(runner,terrain)
  const starts=Array.from({length:32},(_,i)=>{
    const a=i*Math.PI/16
    return [centre.x+13.5*PLAN*Math.cos(a),13.5*PLAN*Math.sin(a)]
  })
  for(const sign of [-1,1])for(const end of [-1,1])starts.push([centre.x+sign*(-14.31-centre.x),end*32.57])
  for(const [x,z] of starts){
    walk.reset(x,z,Math.atan2(centre.x-x,-z))
    for(let i=0;i<900&&distance(p,centre)>1.2;i++){
      tick(p,'',0,{moving:true})
      const to=quest.bearing(),d=distance(to,p)||1
      walk.frame(1/60,(to.x-p.x)/d,(to.z-p.z)/d,true)
      assert(p.y<.13,'Trail climbed a tier')
    }
    assert(distance(p,centre)<=1.2,'No aisle from '+[x,z]+' at '+p.toArray())
  }
}
// A circular detour round the seats should count down even while the
// distance as the crow flies stays at roughly 21 metres.
for(const side of [-1,1]){
  let previous=Infinity
  for(const [x,z] of [[.15,8.02],[-1.57,9.58],[-3.41,10.99],[-5.53,11.93]]){
    tick(mapPoint(x,z*side))
    const remaining=quest.walkDistance
    assert(remaining<previous-2,'Each walk toward the aisle reduces the displayed distance')
    assert(remaining>=distance(quest.target,quest.state.player)-.001)
    previous=remaining
  }
  tick(mapPoint(-10,10*side))
  assert(Math.abs(quest.walkDistance-10*PLAN)<.01)
}
tick({...centre,z:4},'nap',1)
tick(centre,'nap',1,{air:true})
assert.equal(quest.endingTime,-1)
tick(centre)
assert.equal(quest.near.action,'nap')
tick(centre,'nap')
assert.equal(quest.endingTime,0)
assert.equal(quest.leaveSunset(),false)
assert.equal(quest.near,null)
assert.equal(quest.target,null)
assert.equal(quest.track(marker('perch')),false)
for(let i=1;i<360;i++)tick(centre,'nap',i/60)
assert.equal(wins.length,0)
tick(centre,'nap',6)
assert.equal(quest.endingTime,6)
assert.equal(quest.state.finished,true)
assert.equal(quest.target,null)
assert.deepEqual(wins,[quest.state])
assert.equal(readProgress().finished,true)
for(let i=0;i<1860;i++)tick(centre,'nap',6+i/60)
assert.equal(quest.endingTime,6)
assert.equal(wins.length,1)
assert.equal(quest.leaveSunset(),true)
assert.equal(quest.leaveSunset(),false)
assert.equal(quest.endingTime,-1)
assert.equal(quest.reset().finished,true)
tick(centre,'nap',8)
assert.equal(quest.endingTime,-1)
assert.equal(quest.track(marker('stage')),false)
assert.equal(wins.length,1)

// Optional discoveries stay available after the credits.
for(const [i,p] of butterflies.entries()) {
  if(quest.state.found.includes(i))continue
  assert.equal(quest.track(marker('butterfly',i)),true)
  tick(p)
  assert.equal(quest.target,null)
}
assert.equal(quest.state.found.length,30)
assert.equal(audio.filter(s=>s==='butterfly').length,30)
assert.equal(messages.at(-1),'All 30 butterflies found! · +5')
for(const p of perches)tick(p)
assert.equal(quest.state.climbs.length,6)
assert.equal(quest.state.purse.coins,30*5+6*15+quest.state.visits.length*15,'Every landmark pays exactly once')
assert.equal(audio.filter(s=>s==='confirm').length,6)
assert.deepEqual(quest.snapshot().route,[])
assert.equal(readProgress().finished,true)

// Older saves store the small plan coordinates. Migrate exactly once.
record=JSON.stringify({version:1,player:{x:8,z:33,angle:.43},friends:[0,3]})
assert.deepEqual(readProgress().player,{...mapPoint(8,33),angle:.43})
saveProgress({...quest.state,player:readProgress().player})
assert.deepEqual(readProgress().player,{...mapPoint(8,33),angle:.43})
// The middle of the HDFC Library is a solid exterior shell.
saveProgress({...quest.state,player:{...mapPoint(-3,-51),angle:1}})
assert.deepEqual(quest.reset().player,spawn)
quest.reset(true)
assert.deepEqual(readProgress().friends,[])
assert.deepEqual(quest.state.climbs,[])
assert.deepEqual(quest.state.found,[])
assert.equal(quest.state.finished,false)
tick(butterflies[0])
assert.deepEqual(quest.state.found,[0])
Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('Storage blocked')}})
quest.reset(true)
tick(cats[0],'meow',.8)
assert.deepEqual(quest.state.friends,[0])
assert.equal(quest.save(),false)
if(storage)Object.defineProperty(globalThis,'localStorage',storage)
else delete globalThis.localStorage
console.log('Invitations, attention, routes, saves, climbing, finale and all collectibles verified')
