// Real score links, practice reset, collection and save paths. Never touch a
// persistent browser or Node save slot, even if one was enabled externally.
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {challengeLink,readChallenge} from '../src/challenge.js'
import {createAdventure} from '../src/adventure.js'
import {createGround,navigatorFor} from '../src/physics.js'
import {cats} from '../src/layout.js'
import {butterflies,readProgress} from '../src/progress.js'

const save=JSON.stringify({version:1,physical:true,friends:[0],purse:{best:108,coins:260}})
let disk=save
const originals=['document','localStorage'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)])
try{
  const canonical='https://example.invalid/campus/'
  Object.defineProperty(globalThis,'document',{configurable:true,value:{
    querySelector:()=>({href:canonical+'?private=old#beat=5'})
  }})
  const link=challengeLink(108)
  delete globalThis.document
  assert.equal(link.href,canonical+'#beat=108','Shared link leaked extra data')
  assert.equal(readChallenge(link.hash),108)
  for(const hash of ['#beat=07','#beat=7 ','#beat=1.2','#beat=1&place=library','#beat=99999'])
    assert.equal(readChallenge(hash),0,'Accepted a malformed score target')

  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:()=>disk,setItem:(_,value)=>{disk=value}
  }})
  const terrain=createGround()
  const world={scene:new Scene(),terrain,route:navigatorFor(terrain),perches:[],low:true}
  const events=[]
  const quest=createAdventure(world,{effect(){}},text=>events.push(text),()=>{})
  const trial=quest.reset(false,true)
  assert.equal(trial.purse.best,0,'Practice inherited an adventure record')
  trial.purse.coins=51
  quest.save()
  assert.equal(disk,save,'Practice overwrote the adventure save')
  assert.equal(quest.reset().purse.best,108,'Continue lost the original record')

  const {x,z}=butterflies[0],point=new Vector3(x,terrain.floor(x,z),z)
  quest.update(.1,.1,point,'',0,false,false,0,true)
  assert.deepEqual(quest.state.found,[0],'Free roam missed a discovery')
  assert.equal(readProgress().purse.coins,265,'Found butterfly and wallet must save together')
  assert.deepEqual(readProgress().friends,[0])
  assert.equal(quest.state.purse.best,108,'Exploration changed a combo record')
  assert.match(events.at(-1),/\+5\b/)
  quest.update(.2,.1,point,'',0,false,false,0,false)
  assert.deepEqual(quest.state.found,[0])
  assert.equal(quest.state.purse.coins,265,'Re-entering Adventure duplicated the discovery')
  quest.visit(0)
  assert.equal(quest.state.purse.coins,280)
  assert.match(events.at(-1),/Jamun|Peacock|Marigold|\+15\b/)
  quest.reset()
  quest.visit(0)
  quest.update(.3,.1,point,'',0,false,false,0,true)
  assert.equal(quest.state.purse.coins,280,'Reload paid a second time')
  assert.equal(events.length,2,'Repeat visits should stay quiet')
  const cat=cats[1]
  quest.update(.35,.05,new Vector3(cat.x,terrain.floor(cat.x,cat.z),cat.z),cat.action,1.3,false,false,0,true)
  assert.deepEqual(quest.state.friends,[0],'Free roam accepted an invitation')
  const snapshot=disk
  quest.reset(false,true)
  quest.update(.4,.1,point,'',0,false,false,0,true)
  quest.visit(1)
  assert.equal(quest.state.purse.coins,0,'Practice picked up discovery coins')
  assert.equal(disk,snapshot)
  quest.reset()

  const newer=JSON.stringify({...JSON.parse(disk),friends:[0,1]})
  disk=newer
  quest.save()
  assert.equal(disk,newer,'A stale tab overwrote newer progress')
}finally{
  for(const [key,old] of originals){
    if(old)Object.defineProperty(globalThis,key,old)
    else delete globalThis[key]
  }
}
