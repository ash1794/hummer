// Real score links, practice reset, collection and save paths. Never touch a
// persistent browser or Node save slot, even if one was enabled externally.
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {challengeLink,readChallenge} from '../src/challenge.js'
import {createAdventure} from '../src/adventure.js'
import {createGround,navigatorFor} from '../src/physics.js'
import {butterflies} from '../src/progress.js'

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
  const quest=createAdventure(world,{effect(){}},()=>{},()=>{})
  const trial=quest.reset(false,true)
  assert.equal(trial.purse.best,0,'Practice inherited an adventure record')
  trial.purse.coins=51
  quest.save()
  assert.equal(disk,save,'Practice overwrote the adventure save')
  assert.equal(quest.reset().purse.best,108,'Continue lost the original record')

  const {x,z}=butterflies[0],point=new Vector3(x,terrain.floor(x,z),z)
  quest.update(.1,.1,point,'',0,false,false,0,true)
  assert.deepEqual(quest.state.found,[],'Free roam collected a butterfly')
  quest.update(.2,.1,point,'',0,false,false,0,false)
  assert.deepEqual(quest.state.found,[0],'The same location should count in adventure')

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
