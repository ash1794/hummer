import {Group,PerspectiveCamera} from 'three'
import {createAdventure} from '../../src/adventure.js'
import {actions,interrupted,requestAction} from '../../src/actions.js'
import {combos,scoreContext} from '../../src/combos.js'
import {fieldRoll} from '../../src/field-roll.js'
import {cats,centre,getArea,limit,randomSeed,readingLedge,surfaces} from '../../src/layout.js'
import {underFoot} from '../../src/paw-contact.js'
import {motor,SPRINT,TROT} from '../../src/physics.js'
import {distance,readProgress,sessionOnly} from '../../src/progress.js'
import {bodyRadius,CAT_SCALE,METRES} from '../../src/scale.js'
import {callReply,temperament} from '../../src/temperament.js'

const {abs,atan2,ceil,cos,hypot,min,sin}=Math
const radius=bodyRadius(CAT_SCALE)
const pool=surfaces.pool
const {west,east,north,south}=limit
function check(ok,label,details){
  if(!ok)throw Object.assign(Error(label),{details})
}
function unique(state){
  for(const ids of [state.friends,state.found,state.visits,state.climbs,state.purse.discoveries])
    check(new Set(ids).size===ids.length,'duplicate progress',ids)
}

// No renderer, sound device, sockets or browser storage. Each worker owns
// a generated campus. A bot starts with a fresh motor, action state, scoring
// closure, voice RNG and save slot, using Adventure's real Continue flow.
export function simulator(world){
  const g=world.terrain,root=new Group(),p=root.position
  root.scale.setScalar(CAT_SCALE)
  let disk,wins,writes
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(){return disk},setItem(key,value){disk=value;writes++}
  }})
  const quest=createAdventure(world,{effect(){}},()=>{},()=>wins++,new PerspectiveCamera())
  return function simulate(spec,stats,cursor){
    const dt=1/spec.hz,practice=!!spec.practice
    const slot=JSON.stringify({version:1,physical:true,player:spec.start,
      friends:spec.friends??[],purse:{coins:spec.coins}})
    disk=slot;wins=writes=0
    let move,state,run,voice,roll,free=!!spec.free,ending=false
    let carried=false,carriedJump=false,action='',age=0,time=0
    let airborne=0,wet=0,anchor,miss=false,atRail=false,swam=false,reserved
    let base=0,count=0,expected=practice?0:spec.coins
    let token=0,lastPaid=-1,flight=0,landed=-1
    const random=randomSeed(spec.seed)

    // Account for each move once at recognition. Settling pays only the
    // outstanding multiplier. An interrupted chain never pays that bonus.
    function receipt(kind,amount){
      if(free)stats.explorerEvents++
      if(kind==='move'){
        if(run.frame.move==='landing'){
          check(flight!==landed,'duplicate landing reward')
          landed=flight
        }else{
          check(token!==lastPaid,'duplicate pose reward')
          lastPaid=token
        }
        count++;base+=amount;expected+=amount;stats.moves++
        check(run.frame.base===base&&run.frame.count===count,'move ledger diverged')
      }else{
        check(count>0,'bank without a move')
        const full=kind==='miss'?base:base*min(5,count)
        check(amount===full,'wrong payout',{amount,full})
        expected+=full-base;count=base=0;stats.banks++
      }
      check(state.purse.coins===expected,'wrong wallet balance',{expected,actual:state.purse.coins})
    }
    function save(){
      check(quest.save()===!practice,'save mode mismatch')
      if(practice)check(disk===slot&&writes===0,'practice overwrote adventure')
      else{
        const copy=readProgress()
        check(copy.purse.coins===expected,'wrong persisted balance')
        for(const key of ['friends','found','visits','climbs'])
          check(String(copy[key])===String(state[key]),'lost progress on save',key)
      }
    }
    function load(){
      const before=state
      readProgress()
      check(!sessionOnly(),'storage session leaked between bots')
      state=quest.reset(false,practice)
      const pose=practice?{x:world.lawnSpot.x+3.4,z:world.lawnSpot.z+.3,angle:-Math.PI/2}:state.player
      p.set(pose.x,0,pose.z);root.rotation.y=pose.angle
      move=motor(root,g);voice=temperament(random);roll=null
      run=combos(state.purse,quest.save,receipt)
      check(state.purse.coins===expected,'wrong restored balance')
      if(before)for(const key of ['friends','found','visits','climbs'])
        check(String(state[key])===String(before[key]),'lost progress on reload',key)
      unique(state)
      action='';age=time=airborne=wet=0;carried=carriedJump=ending=false
      tick(1/60)
    }
    function set(next=''){action=next;age=0;carried=false;roll=null}
    function act(next){
      if(ending)return
      const m=move.state,prompt=!free&&quest.near?.action===next,greeting=prompt&&next==='meow'
      const request=requestAction(action,next,age,{retry:carried&&prompt,greeting,
        blocked:m.gripping||m.jumping||m.swimPhase})
      if(request==='stop')return set()
      if(request!=='start')return
      if(next==='pounce'){
        if(!move.pounce())return
        carriedJump=false
        flight++
      }
      if(next==='meow'){
        const reply=voice(time,greeting,actions[action]?.rest)
        if(reply===callReply.cooldown)return
        if(reply===callReply.ignored||reply===callReply.protest){
          run.declined()
          return
        }
      }
      token++;set(next)
      if(next==='roll'&&!quest.near&&!m.jump&&m.speed<.01&&underFoot(p,m.floor)==='grass')
        roll=fieldRoll(root,g)
      run.start(next,prompt?quest.near:null)
    }
    function physical(m,seconds,ox,oz){
      const step=hypot(p.x-ox,p.z-oz)
      check(Number.isFinite(step+p.y+root.rotation.y+m.speed+m.floor+m.turn),'nonfinite motor')
      check(p.x>=west+radius-1e-6&&p.x<=east-radius+1e-6&&p.z>=north+radius-1e-6&&
        p.z<=south-radius+1e-6,'out of bounds')
      check(step<=14*seconds+.08,'horizontal snap',{ox,oz,step,seconds})
      stats.metres+=step*METRES
      // Independent core penetration test, using the solid boxes rather
      // than asking the motor whether it considers itself obstructed.
      for(const b of g.near(p.x,p.z)){
        if(b.h>p.y+.045&&p.x>b.left-radius+.003&&p.x<b.right+radius-.003&&p.z>b.front-radius+.003&&p.z<b.back+radius-.003)
          check(false,'solid penetration',{box:g.solids.indexOf(b),height:b.h})
      }
      if(!m.jumping&&!m.swimPhase){
        const support=g.floor(p.x,p.z,p.y+.26,radius+.001)
        check(abs(p.y-support)<.035,'unsupported landing',{height:p.y,support})
      }
      if(m.swimPhase){wet+=seconds;swam=true}
      else wet=0
      if(m.jumping&&!m.holding)airborne+=seconds
      else airborne=0
      check(wet<14&&airborne<4,'stuck in motion',{wet,airborne})
      if(m.events.includes('miss'))miss=true
      if(m.events.includes('takeoff'))flight++
      if(m.events.includes('catch'))stats.catches++
      if(m.events.includes('land')){
        stats.landings++
        if(m.swimPhase)stats.splashes++
        if(abs(p.y-1.6)<.001&&spec.mode==='rail')atRail=true
      }
    }
    function tick(seconds,x=0,z=0,boost=false){
      time+=seconds;age+=seconds;stats.frames++;cursor.frame++
      check(cursor.frame<=120000,'simulation frame limit')
      if(action&&age>actions[action].duration)set()
      if(ending)x=z=0
      const ox=p.x,oz=p.z,moving=hypot(x,z)>.055
      const m=move.frame(seconds,x,z,boost)
      if(interrupted(action,moving,m))set()
      if(roll&&!m.jump)roll.advance(age,m)
      physical(m,seconds,ox,oz)
      const deliberate=carried?'':action
      const invites=state.friends.length,wings=state.found.length,caps=state.climbs.length
      quest.update(time,seconds,p,deliberate,age,moving,m.jumping||!!m.swimPhase,root.rotation.y,free||practice,m.holding)
      if(invites!==state.friends.length||wings!==state.found.length||caps!==state.climbs.length){
        check(!practice,'practice discovered a landmark')
        check(!free||invites===state.friends.length,'invitation in free roam')
        const finds=(state.found.length-wings)*5+(state.climbs.length-caps)*15
        expected+=finds
        if(finds){
          stats.discoveryCoins+=finds
          check(state.purse.coins===expected,'first discovery paid the wrong amount')
          check(readProgress()?.purse.coins===expected,'discovery missing from checkpoint')
        }
        unique(state)
        stats.invitations+=state.friends.length-invites
        stats.wings+=state.found.length-wings
        stats.perches+=state.climbs.length-caps
      }
      if(quest.endingTime>=0&&!ending){
        run.finish();move.reset(centre.x,centre.z,2.274)
        ending=true
      }
      if(!ending){
        const motion=carriedJump&&m.events.includes('takeoff')?
          {...m,events:m.events.filter(event=>event!=='takeoff')}:m
        const surface=underFoot(p,g.base(p.x,p.z)),area=getArea(p.x,p.z)
        stats.areas.add(area)
        run.update(seconds,deliberate,age,motion,scoreContext(world,p,area,null,surface))
      }
      check(!practice||writes===0,'practice wrote to disk')
      check(state.purse.coins===expected&&run.frame.coins===expected,'unannounced wallet mutation')
      return m
    }
    function expect(key,value){
      const m=move.state
      switch(key){
        case 'settled':return !m.jumping&&!m.swimPhase&&!m.gripping
        case 'dry':return !m.swimPhase&&!m.jumping&&!g.water(p.x,p.z,.34)
        case 'rail':return atRail
        case 'swam':return swam
        case 'line':return count===value
        case 'unchanged':return expected===reserved
        case 'holding':return m.holding
        case 'miss':return miss
        case 'ledge':return abs(p.y-readingLedge.h)<.001&&!m.jumping
        case 'moved':return distance(p,anchor)>value
        case 'seat':return g.near(p.x,p.z).some(b=>b.bench===g.benches[value]&&b.part==='seat'&&
          p.y===b.h&&p.x>b.left&&p.x<b.right&&p.z>b.front&&p.z<b.back)
        case 'friends':return state.friends.length===value
        case 'friend':return state.friends.length===1&&state.friends[0]===value
        case 'found':return state.found.length===value
        case 'wing':return state.found.length===1&&state.found[0]===value
        case 'cap':return state.climbs.includes(value)&&p.y===world.perches[value].y
        case 'unpaid':return expected===spec.coins
        case 'coinsAdded':return expected===spec.coins+value
        case 'paid':return expected>0
        case 'won':return wins===1&&state.finished&&state.friends.length===cats.length
        default:throw Error('Unknown assertion '+key)
      }
    }
    function guide(x,z,frames){
      const path=world.route(p,{x,z})
      check(path.length>=2&&distance(path.at(-1),{x,z})<.01,'no route')
      let prev=p
      for(const next of path){
        const n=ceil(distance(prev,next)/.12)
        for(let i=1;i<=n;i++){
          const u=prev.x+(next.x-prev.x)*i/n,v=prev.z+(next.z-prev.z)*i/n
          check(g.floor(u,v,Infinity,.267)<=.26&&!g.water(u,v,.35),'blocked route',{u,v})
        }
        prev=next
      }
      const origin=p.clone()
      let waypoint=0
      for(let i=0;i<frames;i++){
        while(waypoint<path.length-1&&distance(p,path[waypoint])<.64)waypoint++
        const q=path[waypoint],a=atan2(q.x-p.x,q.z-p.z)
        if(distance(p,{x,z})<.68)break
        tick(dt,sin(a),cos(a))
      }
      check(distance(origin,p)>1.8,'route did not start')
    }
    function execute([command,a,b,c,d]){
      switch(command){
        case 'act':return act(a)
        case 'jump':
          set()
          if(move.state.jump?.phase!=='gather')carriedJump=false
          return move.jump(a)
        case 'release':return move.releaseJump()
        case 'frames':for(let i=0;i<a;i++)tick(dt,b,c,d);return
        case 'expect':return check(expect(a,b),'expected '+a,b)
        case 'mark':anchor=p.clone();return
        case 'save':return save()
        case 'resume':run.finish();save();return load()
        case 'bank':{
          run.finish()
          const event=run.frame.event,balance=expected,stored=writes
          for(let i=1;i<a;i++){run.finish();stats.repeatBanks++}
          return check(!run.frame.active&&run.frame.event===event&&state.purse.coins===balance&&writes===stored,
            'duplicate bank')
        }
        case 'free':
          if(free!==a){
            run.finish()
            carried=!!action
            carriedJump=true
            reserved=expected
          }
          free=a;return
        case 'leave':
          check(quest.leaveSunset()&&!quest.leaveSunset(),'sunset did not release')
          ending=false;return
        case 'escape':{
          // A blocked push alone is normal. Try four directions before
          // calling a stationary cat stuck, then test a jump out of the gap.
          const origin=p.clone()
          for(let attempt=0;attempt<5;attempt++){
            const yaw=a+attempt*Math.PI/2
            if(attempt===4)move.jump()
            for(let j=0;j<ceil(spec.hz*1.28);j++)tick(dt,sin(yaw),cos(yaw))
            if(distance(origin,p)>.64){stats.escapes++;return}
          }
          throw Error('no control after collision')
        }
        case 'recover':
          for(let i=0;i<a&&(move.state.swimPhase||move.state.jumping);i++){
            if(move.state.swimPhase){move.jump(true);check(!move.pounce(),'launched while swimming')}
            tick(dt)
          }
          return check(!move.state.swimPhase,'swim timeout')
        case 'land':
          for(let i=0;i<a;i++){
            const m=tick(dt,b,c)
            if(m.holding)move.releaseJump()
            if(m.events.includes('land'))return
          }
          throw Error('climb timeout')
        case 'guide':return guide(a,b,c)
        case 'cross':{
          const {x,z}=spec.start,len=hypot(a-x,b-z),dx=(a-x)/len,dz=(b-z)/len
          for(let i=0;i<d;i++){
            if(hypot(p.x-a,p.z-b)<Math.max(.16,dt*(c?SPRINT:TROT)*.6))return
            const m=tick(dt,dx,dz,c)
            check(!m.swimPhase&&!m.jumping&&p.y<=.26&&abs((p.x-x)*dz-(p.z-z)*dx)<=.16,
              'crossing deflected',spec.site)
          }
          throw Error('crossing timeout')
        }
        default:throw Error('Unknown input')
      }
    }
    try{
      load()
      for(const [i,op] of spec.tape.entries()){cursor.command=i;execute(op)}
      save()
      stats.wins+=wins
      stats.writes+=writes
      stats.coins+=expected-(practice?0:spec.coins)
      return [p.x,p.y,p.z,root.rotation.y,state.purse.coins,state.friends,state.climbs,state.found,state.finished,cursor.frame]
    }finally{
      cursor.position=p.toArray()
      cursor.phase=move?.state.swimPhase||move?.state.jump?.phase||action
    }
  }
}
