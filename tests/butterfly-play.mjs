// node tests/butterfly-play.mjs
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {createAdventure} from '../src/adventure.js'
import {createCat} from '../src/cat.js'
import {createGround,motor,navigatorFor} from '../src/physics.js'
import {butterflyPlay} from '../src/butterfly-play.js'
import {CAT_SCALE} from '../src/scale.js'
import {butterflies} from '../src/progress.js'

const terrain=createGround(true),cat=createCat(),{root}=cat
root.scale.setScalar(CAT_SCALE)
const world={terrain,scene:new Scene(),route:navigatorFor(terrain),perches:[],low:true}
const save=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:null})
const calls=[],play=butterflyPlay(),motion=motor(root,terrain)
const quest=createAdventure(world,{effect:name=>calls.push(name)},()=>{},()=>{})
const aim=new Vector3(),spot=butterflies[0],head=root.children[0].skeleton.getBoneByName('Head')

// Change both gait phase and the butterfly's orbit. Keep steering held.
// There should be one foreground reach and one unaltered pickup.
function pass(hz,throttle,sprint,phase){
  const dt=1/hz
  play.reset()
  quest.reset(true)
  calls.length=0
  motion.reset(spot.x,spot.z-6.7-.07*phase,0)
  let peak=0,low=2,swats=0,raised=false,followed=false
  for(let i=0;i<hz*6;i++){
    const t=i*dt+phase
    const m=motion.frame(dt,0,throttle,sprint)
    quest.update(t,dt,root.position,'',0,true,false,0)
    const insect=quest.butterfly
    if(insect&&quest.state.found.length)followed=true
    const target=insect?aim.copy(insect).sub(root.position).divideScalar(CAT_SCALE):null
    const before=root.position.clone()
    const stalk=play.frame(dt,target,m.speed)
    cat.update(t,dt,m.speed,false,'',0,m.turn,{aim:target,stalk,turnAim:0})
    assert.deepEqual(root.position,before)
    const height=Math.max(cat.feet[0].y,cat.feet[1].y)
    if(height>.55&&!raised)swats++
    raised=height>.55
    peak=Math.max(peak,height)
    low=Math.min(low,head.position.y)
    if(root.position.z>spot.z+1.2)break
  }
  assert(followed&&low<1.12&&peak>.85)
  assert.equal(swats,1)
  assert.deepEqual(quest.state.found,[0])
  assert.deepEqual(quest.state.friends,[])
  assert.equal(quest.state.purse.coins,5,'The swipe animation cannot add a second reward')
  assert.equal(calls.filter(k=>k==='butterfly').length,1)
}

try{
  for(const hz of [30,60,120])for(const phase of [0,1.33,3.68])
    for(const speed of [.48,1,2])pass(hz,Math.min(1,speed),speed===2,phase)
  // A stationary, close butterfly in free roam. Watch once, release
  // immediately on an action or jump, and ignore a target behind him.
  play.reset()
  aim.set(-.5,2,2.85)
  const dt=1/60
  for(let i=0;i<180;i++){
    const pose=play.frame(dt,aim,0)
    if(i===32||i===65)assert(pose)
    if(i>100)assert.equal(pose,null)
  }
  assert.equal(play.frame(dt,aim,0,false),null)
  aim.z=-2.85
  for(let i=0;i<120;i++)assert.equal(play.frame(dt,aim,0),null)
  console.log('Butterfly watch, single swipe, release and 27 first encounters passed')
}finally{
  if(save)Object.defineProperty(globalThis,'localStorage',save)
  else delete globalThis.localStorage
}
