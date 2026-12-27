import assert from 'node:assert/strict'
import {bellMoves} from '../../src/bell-input.js'
import {createRules} from '../../src/late.js'
import {session,match} from './match.mjs'
import {plan} from './policies.mjs'

// Isolate precise boundaries that an input-only pilot cannot reliably hit.
// Only the first two students are near the cat unless the case changes that.
function scene(){
  const apply=createRules()
  const actors=Array.from({length:8},(_,id)=>({id,won:false,d:id<2?4:20,clear:true,want:''}))
  const f={actors,count:0,dt:1/60,cat:{x:0,z:0,y:0,speed:1},say(){}}
  function at(t,move='',age=0,action=move){
    Object.assign(f,{t,move,age,action})
    apply(f)
    f.count=actors.filter(a=>a.won).length
    return f.count
  }
  return {f,actors,at}
}

export const cases={
  touchdown(terrain){
    for(const hz of [60,120,144])for(const button of ['pounce','jump']){
      const {f,press,tick}=session(terrain)
      const dt=1/hz
      assert(press(button))
      let event=''
      while(!event&&f.t<2)event=tick(dt,0,button==='jump'?1:0)
      assert.equal(event,button==='jump'?'landing':'pounce')
      assert.equal(f.key,'sit')
      assert(press('meow'))
      for(let i=0;i<hz/2;i++)tick(dt)
      assert(press('sit'))
      for(let i=0;i<hz/2;i++)tick(dt)
      tick(dt,1,0) // walk away before the pose is recognisable
      for(let i=0;i<hz/2;i++)tick(dt)
      assert.equal(f.count,0)
      assert(press('sit'))
      for(let i=0;i<hz;i++)tick(dt)
      assert.equal(f.count,2)
    }
  },
  cancelled(){
    const detect=bellMoves(),dt=1/60
    const step=(events,jumping=false,swimPhase='')=>detect(dt,'',0,{events,jumping,swimPhase})
    assert.equal(step(['land']),'','Stepping off a kerb')
    for(const abort of [()=>step(['miss']),()=>step([],true,'swim'),()=>step([])]){
      assert.equal(step(['takeoff'],true),'')
      assert.equal(abort(),'')
      assert.equal(step(['land']),'','Touchdown after a cancelled jump')
    }
    assert.equal(step(['takeoff'],true),'')
    assert.equal(step(['land']),'landing')
    assert.equal(step(['land']),'','Second touchdown for one jump')
  },
  whistle(terrain){
    for(const hz of [30,60,120,144]){
      const {f,tick}=session(terrain)
      for(let frame=1;frame<=45*hz;frame++)tick(1/hz)
      assert.equal(f.done,true)
      assert.equal(f.t,45,'A timeout should display zero remaining at '+hz+' Hz')
    }
  },
  deadline(){
    const {actors,at}=scene()
    at(1,'landing')
    const until=actors[0].until
    at(2,'pounce')
    assert.equal(actors[0].until,until,'Repeat landing extended a request')
    at(until-.02,'',.08,'sit')
    assert.equal(at(until+.69,'sit',.79),2,'Started the pose on time')
    const late=scene()
    late.at(1,'landing')
    assert.equal(late.at(until+.82,'sit',.79),0,'Started the pose too late')
  },
  sight(){
    const {actors,at}=scene()
    actors[0].clear=false
    at(1,'landing')
    actors[0].clear=true
    actors[1].clear=false
    assert.equal(at(2,'sit',.79),0,'Lost sight at landing or pose')
    at(3,'landing')
    actors[0].d=6.1
    assert.equal(at(4,'sit',.79),0,'Out of range')
    actors[0].d=8
    at(5)
    assert.equal(actors[0].want,'')
  },
  group(){
    const {actors,at,f}=scene()
    actors[2].d=actors[3].d=4.8
    at(1,'landing')
    assert.equal(at(2,'sit',.79),4,'Shared portrait')
    actors[4].d=actors[5].d=4
    at(43.7,'landing')
    assert.equal(f.key,'meow')
    assert.equal(at(44.2,'meow',.35),6,'Quick response before the bell')
  },
  flying(){
    for(const mode of ['first','pending','blocked','clear','trot','sprint']){
      const {actors,at,f}=scene()
      actors[7].won=mode!=='first'
      at(.1,mode==='pending'?'landing':'')
      const until=actors[0].until
      f.cat.y=.2
      at(.2)
      actors[0].d=actors[1].d=.7
      Object.assign(f.cat,{z:4,y:mode==='trot'?.60:mode==='sprint'?.88:1.9})
      at(.6)
      actors[0].clear=mode!=='blocked'
      f.cat.y-=.03
      at(.62)
      actors[0].clear=true
      actors[0].d=actors[1].d=3
      Object.assign(f.cat,{z:7,y:0})
      assert.equal(at(1.12,'landing'),{first:0,pending:1,blocked:2,clear:3,trot:1,sprint:3}[mode],mode)
      if(mode==='pending')assert.equal(actors[0].until,until)
      if(mode==='first'||mode==='pending')assert.equal(f.key,'sit')
    }
  }
}

// Two straight sprint lanes that used to win 8/8 on jump alone. Also prove
// that deliberately aimed running leaps still work after the first pose.
for(const index of [353,553,16,36,176]){
  const spec=plan(index,1701+index*104729)
  if(spec.tactic==='cues')Object.assign(spec,{tactic:'aimed',drag:spec.width?64:1})
  cases[spec.tactic+'-'+index]=(terrain,log)=>{
    log.spec=spec
    match(terrain,spec,log)
  }
}
