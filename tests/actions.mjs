// node --test tests/actions.mjs
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {actions,actionForKey,actionHint,advanceIdle,interrupted,quietMoves,requestAction,washPasses,wireActions} from '../src/actions.js'
import {actions as layoutActions,cats} from '../src/layout.js'
import {rollAngle,stretchAt,washDuration} from '../src/articulation.js'
import {perchDuration} from '../src/perch-rest.js'
import {sideWashDuration} from '../src/side-wash.js'
import {callReply,temperament} from '../src/temperament.js'
import {positions,sendPose} from '../src/walk.js'

// These are compatibility promises, independent of the order of authored rows.
const protocol=['','meow','purr','pounce','nap','roll','groom','stretch','sit','loaf']
const shortcuts=' EPFZRGTCL'
test('Keyboard, accessible names, hint order and relay IDs remain unambiguous',()=>{
  assert.equal(layoutActions,actions)
  assert.deepEqual(wireActions,protocol)
  assert.equal(Object.keys(actions).length,protocol.length-1)
  assert.equal(actions.loaf.label,'Sphinx')
  assert.deepEqual(quietMoves,['sit','groom','stretch','loaf'])
  for(const [id,move] of Object.entries(actions)){
    assert.equal(protocol[move.wire],id)
    assert.equal(actionForKey(move.key),id)
    assert.equal(shortcuts[move.wire],move.key)
    assert.ok(Object.isFrozen(move)&&move.label.trim()&&move.duration>0)
    if(id!=='pounce')assert.ok(move.scoreAt>0&&move.scoreAt<move.duration)
    else assert.equal(move.scoreAt,undefined)
    if(move.hintAfter)assert.equal(quietMoves[move.hintAfter-1],id)
    if(move.idle)assert.ok(Object.isFrozen(move.idle)&&move.idle.after>0)
  }
  for(const key of 'WASDUHJKQOMBXV')assert.equal(actionForKey(key),undefined)
  assert.deepEqual(actionHint('sit','थोड़ा आराम'),{hint:'C · थोड़ा आराम',hintAction:'sit'})
  for(const {action} of cats){
    const move=actions[action]
    assert.ok(move.inviteAt>=0&&move.inviteAt<move.duration)
  }
  assert.ok(actions.meow.inviteAt<actions.meow.greetingDelay)
})

test('Each action round trips through multiplayer, including idle slot zero',()=>{
  const tracks=positions()
  const root={position:{x:0,y:1,z:2},rotation:{y:0}},motor={speed:0,turn:0}
  for(const [slot,id] of protocol.entries()){
    const pose=sendPose(root,motor,id,.5,0,0)
    assert.equal(pose[8],slot)
    tracks.clear()
    assert(tracks.receive(JSON.stringify({you:0,players:[[1,...pose]]}),100))
    assert.equal(tracks.sample(1,205).move,id)
  }
  const bad=sendPose(root,motor,'',0,0,0)
  bad[8]=10
  assert.equal(tracks.receive(JSON.stringify({you:0,players:[[1,...bad]]}),100),false)
})

test('Repeat, invitation retries and movement priority',()=>{
  for(const id of Object.keys(actions)){
    const repeat=id==='roll'?'keep':['nap','sit','loaf','groom'].includes(id)?'stop':'start'
    assert.equal(requestAction(id,id,.1),repeat)
    assert.equal(requestAction(id,id,.1,{retry:true,greeting:true}),'start')
    assert.equal(requestAction('',id,0,{blocked:true}),'reject')
    const stationary=!['meow','pounce'].includes(id)
    assert.equal(interrupted(id,true,{}),stationary)
    assert.equal(interrupted(id,false,{jumping:true}),stationary)
    assert.equal(interrupted(id,false,{swimPhase:'paddle'}),true)
  }
  assert.equal(requestAction('','constructor',0),'reject')
  assert.equal(requestAction('meow','meow',.579,{greeting:true}),'keep')
  assert.equal(requestAction('meow','meow',.58,{greeting:true}),'start')
})

test('An idle wash has four seated passes, one side wash, and a finite return to standing',()=>{
  assert.equal(washDuration,actions.groom.duration)
  assert.equal(actions.groom.idle.after,washPasses*washDuration+sideWashDuration)
  assert.equal(rollAngle(actions.roll.duration),0)
  assert.equal(stretchAt(actions.stretch.duration,{}).settle,0)
  let action='sit'
  for(const [id,seconds] of [['sit',4.33],['groom',37],['loaf',6.3],['nap',23.9],['stretch',8.8]]){
    assert.equal(action,id)
    assert.equal(advanceIdle(id,seconds),id)
    action=advanceIdle(id,seconds+.001)
  }
  assert.equal(action,'')
  assert.equal(advanceIdle('loaf',perchDuration,true),'loaf')
  assert.equal(advanceIdle('loaf',perchDuration+.001,true),'nap')
  for(const id of ['meow','purr','roll','pounce'])assert.equal(advanceIdle(id,0),'')
})

test('A greeting bypasses cool-down and refusal, and a protest still gives way to a call',()=>{
  const asks=temperament(()=>.25)
  assert.ok(asks(0)>=2)
  assert.equal(asks(.15),callReply.cooldown)
  assert.equal(asks(.5,false,actions.nap.rest),callReply.ignored)
  assert.ok(asks(.51,true,true)>=2)
  const again=temperament(()=>.99)
  for(let i=0;i<5;i++)assert.ok(again(i*.4)>=2)
  assert.equal(again(2),callReply.protest)
  assert.ok(again(2.1,true)>=2)
})
