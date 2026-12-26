// Acknowledgement comes first. The Dhaba cat can come closer without
// trapping the player or walking through a table to finish the greeting.
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {createGround} from '../src/physics.js'
import {cats,centre} from '../src/layout.js'
import {createFriends} from '../src/friends.js'
import {CAT_SCALE} from '../src/scale.js'

const terrain=createGround()
const scene=new Scene(),audio={effect(){}}
const friends=createFriends({scene,terrain,route:(from,to)=>[to]},audio)
const cat=scene.getObjectByName('Toofan')
const {x,z}=cats[1]
const player=new Vector3(x+3,0,z)
function start(){
  friends.reset({friends:[]})
  assert.equal(friends.nearest(player).index,1)
  for(let f=0;f<70;f++)friends.update(f/60,1/60,player)
  friends.invite(1)
  assert.notEqual(friends.nearest(player).index,1)
}
function sample(hz){
  const start=cat.position.clone(),last=start.clone()
  for(let f=0;f<hz*2;f++){
    friends.update(f/hz,1/hz,player,'purr',f/hz)
    assert(last.distanceTo(cat.position)<=1.8/hz+.0001)
    if(f<.2*hz)assert(cat.position.equals(start))
    assert(player.distanceTo(cat.position)>.89)
    last.copy(cat.position)
  }
  return start.distanceTo(cat.position)
}
const gaps=[]
for(const hz of [24,30,60,90,120]){
  start()
  const moved=sample(hz)
  assert(moved>1.75&&moved<2.07,moved)
  gaps.push(player.distanceTo(cat.position))
}
assert(Math.max(...gaps)-Math.min(...gaps)<.035)
start()
player.x=x+7
assert.equal(sample(60),0)
player.x=x+3
start()
terrain.solid(x+1.5,z,.2,2,.9)
const blocked=sample(60)
assert(blocked>.6&&blocked<1.11)
friends.gather()
assert(cat.position.distanceTo(new Vector3(centre.x,0,centre.z))<CAT_SCALE*6)
console.log('Dhaba greeting, early departure, table and stage checks passed. Closest approach in simulation units',gaps.map(x=>x.toFixed(3)))
