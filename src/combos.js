import {actions,actionHint} from './actions.js'
import {clamp} from './layout.js'
import {metres} from './scale.js'
import {scarves,restoreCloth} from './wardrobe.js'
export {scarves}

const values={meow:2,purr:3,sit:2,roll:4,groom:5,stretch:5,nap:2,loaf:2}
const windowSeconds=6
const money=n=>Number.isSafeInteger(n)?clamp(n,0,999999999):0
// Discoveries and combos share a balance. Only the credit that crosses a
// bandana threshold can announce it, even in the middle of another chain.
function credit(purse,points){
  const before=purse.coins
  purse.coins=money(before+points)
  const item=scarves.findLast(s=>s.cost>before&&s.cost<=purse.coins)
  return {added:purse.coins-before,item}
}
const finds={butterfly:5,perch:15,room:15}
export function discover(purse,kind,message){
  const {added,item}=credit(purse,finds[kind]??0)
  if(!added)return message
  if(item)return '+'+added+' · '+item.name+' bandana unlocked in Pause'
  return message+' · +'+added
}
// Save a short replay caption as action IDs. Never trust saved display text.
const landingNames={
  landing:'Jump',climb:'Ledge catch',bench:'Bench landing',
  perch:'High landing',race:'Race landing',soft:'Lawn landing',leap:'Running leap'
}
const validMove=id=>typeof id==='string'&&(Object.hasOwn(actions,id)||Object.hasOwn(landingNames,id))
export function lineName(line){
  if(!Array.isArray(line))return ''
  const moves=line.slice(0,8).filter(validMove)
  // Older saves only recorded the jump, not the kind of landing.
  const labels=[]
  for(let i=0;i<moves.length;i++){
    const id=moves[i],first=i
    if(id==='landing')while(moves[i+1]===id)i++
    const label=actions[id]?.label??landingNames[id]
    labels.push(i===first?label:label+' ×'+(i-first+1))
  }
  return labels.join(' → ')
}
export function wallet(data={}){
  const coins=money(data?.coins)
  const best=money(data?.best)
  const bestLine=best&&Array.isArray(data?.bestLine)?data.bestLine.slice(0,8).filter(validMove):[]
  return {coins,...restoreCloth(data,coins),best,bestLine,longest:money(data?.longest),combos:money(data?.combos),
    discoveries:[...new Set((Array.isArray(data?.discoveries)?data.discoveries:[]).filter(name=>links.has(name)))]}
}

// An invitation, a particular seat or the person listening is more
// important than the name of the nearest building on the map.
const spots={
  library:{nap:'Window nap',loaf:'Quiet reading'},
  dining:{sit:'Saved a seat',stretch:'Sunny sill'},
  lecture:{meow:'Class comment',sit:'Front row'},
  auditorium:{meow:'Mic check',roll:'Curtain call'},
  student:{sit:'Movie night',nap:'Courtyard nap'},
  commons:{loaf:'Blue armchair',stretch:'Study stretch'}
}
const links=new Set(['Fast friends','Office hours','Study break','Standing ovation',
  'Sun salutation','Front-row seat','Room with a view','Clean sweep','Soft landing','Encore',
  'Final answer','Bedtime ritual','Duet','Take a bow','Golden hour','Lunch break','Chai for three','Mess Lawns portrait'])
const suggestions=Object.fromEntries(Object.keys(actions).map(id=>[id,actionHint(id)]))
const cue=(id,label)=>label?actionHint(id,label):suggestions[id]
// These can be visible on every frame, even with no active chain.
const nearbyHints={
  book:cue('nap','Keep their place'),visitor:cue('meow','Greet another cat'),
  person:cue('meow','Meow hello'),bench:cue('stretch','Stretch on the bench'),
  perch:cue('meow','Call from above'),grass:cue('roll','Lounge in the grass')
}
const finishHint=cue('loaf','Rest to finish')
function showHint(frame,source){
  frame.hint=source?.hint||''
  frame.hintAction=source?.hintAction||''
}

function reward(id,label,points,link='',hint=null){
  return {id,label,points,link,hint}
}
function evaluate(move,f,previous){
  const prev=previous?.move,sameSpace=previous?.site===f.site
  const sameListener=f.heard!=null&&previous?.listener===f.heard&&sameSpace
  const bench=f.bench,stage=f.room==='auditorium',quiet=f.room==='library'||f.room==='commons'
  const desk=f.room==='lecture'
  if(f.invite&&f.invite.action===move)return reward('invite','Hello '+f.invite.name,10,'',cue('purr'))
  if(f.book&&actions[move].rest){
    return reward('bookmark','Living bookmark',7,sameSpace&&prev==='landing'?'Study break':'')
  }
  if(f.spot?.action===move){
    const name=spots[f.room]?.[move]
    if(name){
      const link=stage&&move==='roll'&&prev==='meow'&&sameSpace?'Standing ovation':
        desk&&move==='meow'&&prev==='sit'&&sameSpace?'Final answer':
        prev==='landing'&&quiet?'Study break':prev==='landing'&&f.room==='dining'?'Lunch break':''
      return reward('spot:'+move,name,11,link,stage&&move==='meow'?cue('roll','Lounge on stage'):cue('purr'))
    }
  }
  if(move==='meow'&&f.visitor!=null)return reward('visitor','Cat hello',8,f.reply?'Duet':'',cue('purr','Purr together'))
  if(move==='purr'&&f.visitor!=null)return reward('visit','Side by side',7,previous?.id==='visitor'&&sameListener?'Fast friends':'',cue('loaf','Rest to finish'))
  if(move==='meow'&&f.heard!=null){
    if(f.gathering)return reward('greet','Photobomb',8,'',cue('sit','Sit for a photo'))
    if(f.teaTable)return reward('greet','A little wave',8,'',cue('sit','Sit for chai'))
    if(quiet)return reward('greet','A reader looks up',8,'',cue('sit','Sit quietly'))
    return reward('greet','Student hello',8,'',cue('sit','Sit for a slow blink'))
  }
  if(move==='purr'&&f.heard!=null){
    return reward('trust','Heard a purr',7,sameListener&&['meow','sit'].includes(prev)?'Fast friends':'',cue('loaf','Rest to finish'))
  }
  if(move==='sit'&&prev==='meow'&&sameListener&&f.visitor==null){
    if(f.gathering)return reward('blink','Held still',8,'Mess Lawns portrait',cue('purr','Purr while they listen'))
    const link=f.teaTable?'Chai for three':quiet?'Study break':'Office hours'
    return reward('blink','Slow blink',8,link,cue('purr','Purr while they listen'))
  }
  if(move==='sit'&&bench)return reward('bench-sit','Bench watch',6,previous?.id==='bench'&&sameSpace?'Front-row seat':'',cue('stretch'))
  if(move==='meow'&&stage)return reward('stage','Centre stage',6,'',cue('roll'))
  if(move==='meow'&&f.area==='Atrium')return reward('echo','Atrium echo',7,'',cue('roll'))
  if(move==='meow'&&f.perch)return reward('lookout','Lookout call',9,prev==='landing'?'Room with a view':'',cue('groom'))
  if(move==='purr'&&f.area==='Dhaba')return reward('chai','Chai break',6,'',cue('sit'))
  if(move==='sit'&&desk)return reward('class','Class is in',6,'',cue('meow','Speak up'))
  if(move==='roll'&&stage&&prev==='meow'&&sameSpace)return reward('stage-roll','Curtain call',8,'Standing ovation',cue('sit'))
  if(move==='roll'&&f.grass)return reward('lawn','Lawn break',6,prev==='landing'?'Soft landing':'',cue('stretch','Full stretch'))
  if(move==='roll'&&f.area==='Amphitheatre')return reward('bow','Curtain call',7,prev==='meow'?'Encore':'',cue('stretch'))
  if(move==='roll')return reward(move,actions.roll.label,values.roll,'',cue('stretch'))
  if(move==='stretch'){
    const link=prev==='roll'?(stage?'Take a bow':'Sun salutation'):
      previous?.id==='bench'&&sameSpace?'Golden hour':''
    return reward('stretch',bench?'Bench stretch':f.grass?'Lawn stretch':'Long stretch',bench||f.grass?8:5,link,cue('groom','Wash up'))
  }
  if(move==='groom')return reward('groom',quiet?'Study break':'Paw wash',quiet?8:5,
    prev==='stretch'?'Clean sweep':'',cue('loaf','Rest to finish'))
  if(actions[move].rest){
    const label=quiet?'Library rest':bench?'Bench nap':actions[move].label
    return reward(move,label,quiet||bench?7:3,prev==='groom'?'Bedtime ritual':'')
  }
  return reward(move,actions[move].label,values[move],'',cue(move==='sit'?'purr':move==='purr'?'stretch':'sit'))
}

export function combos(purse,save,play){
  const frame={coins:purse.coins,best:purse.best,active:false,remaining:0,holding:false,
    total:0,base:0,multiplier:1,count:0,move:'',labels:[],link:'',hint:'',hintAction:'',kind:'',event:0,amount:0,hidden:false,
    newBest:false,unlock:'',closer:'',blink:0}
  const cooled=new Map(),seen=new Set(),line=[]
  let time=0,seconds=0,grace=0,receipt=0,pending,flight,previous,nextHint,prize,blinkAt=-99
  function emit(kind,amount){
    frame.event++
    frame.kind=kind
    frame.amount=amount
    frame.coins=purse.coins
    frame.best=purse.best
    receipt=kind==='move'?1.56:kind==='unlock'?3.75:2.4
    save()
    play(kind,amount)
  }
  function finish(miss=false){
    pending=flight=null
    if(!frame.active)return
    const {base,total,count}=frame
    frame.active=frame.holding=false
    frame.remaining=seconds=0
    nextHint=null
    showHint(frame,null)
    frame.newBest=!miss&&total>purse.best&&count>1
    if(!miss){
      prize=credit(purse,total-base).item??prize
      if(total>purse.best||(total===purse.best&&(!purse.bestLine?.length||line.length>purse.bestLine.length))){
        purse.bestLine=line.slice()
      }
      purse.best=Math.max(purse.best,total)
      purse.longest=Math.max(purse.longest,count)
      // Count only completed multi-move chains. A chain can discover
      // several named links, repeat an old one, or have no name at all.
      if(count>=2)purse.combos=money(purse.combos+1)
    }
    frame.unlock=prize?prize.name+' bandana':''
    emit(miss?'miss':prize?'unlock':'bank',miss?base:total)
    previous=null
    seen.clear()
  }
  function earn(item,move,f,caption=move){
    const id=item.id
    // A single stationary action never refreshes the clock. A new seat,
    // listener, activity, or piece of the campus can start another line.
    const place=f.room||f.area
    const subject=['greet','trust','blink','visitor','visit'].includes(id)?String(f.heard):f.bench||f.perch||place
    const key=id+'@'+subject
    if(seen.has(key)||(cooled.get(key)??-1)>time||previous?.move===move&&previous?.id===id&&previous?.site===f.site)return false
    if(!frame.active){
      frame.base=frame.count=line.length=0
      prize=null
      frame.labels=[]
      frame.active=true
    }
    seen.add(key)
    cooled.set(key,time+22)
    if(item.link&&!purse.discoveries.includes(item.link))purse.discoveries.push(item.link)
    const points=item.points+(item.link?5:0)
    frame.base+=points
    prize=credit(purse,points).item??prize
    frame.count++
    frame.multiplier=Math.min(5,frame.count)
    frame.total=frame.multiplier*frame.base
    if(line.length<8)line.push(id==='climb'?'climb':caption)
    frame.move=move
    frame.labels.push(item.label)
    if(frame.labels.length>3)frame.labels.shift()
    frame.newBest=false
    frame.unlock=''
    frame.link=item.link
    // Follow the guide through the first three-move line. After that,
    // offer the longer grooming variation without changing the rewards.
    nextHint=item.link==='Sun salutation'&&purse.longest<3?cue('loaf','Sphinx to finish'):item.hint
    showHint(frame,nextHint)
    frame.remaining=1
    seconds=windowSeconds
    previous={id,move,site:f.site,listener:f.heard}
    if(id==='blink')blinkAt=time
    // Return the slow blink and purr to the actual listener, once.
    if(id==='blink'||id==='trust')f.replyToCat?.(id)
    // Some discoveries bank in the same frame as the move. Carry their
    // names onto the receipt so the player can actually see what they did.
    const settle=actions[move]?.rest
    frame.closer=settle&&(id==='bookmark'||id.startsWith('spot:'))?item.label:''
    emit('move',points)
    if(settle)finish()
    return true
  }

  function start(move,invite){
    if(move==='pounce'){
      flight={pounce:true,invite,age:0}
      pending=null
    }else if(actions[move]?.scoreAt!=null)pending={move,invite,judged:false,earned:false}
    else pending=null
  }
  function declined(){grace=Math.max(grace,1.15)}
  function update(dt,action,age,m,f){
    time+=dt
    frame.coins=purse.coins
    frame.holding=false
    frame.blink=0
    if((receipt-=dt)<=0&&frame.kind){
      frame.kind=''
      if(!frame.active){frame.link=frame.closer='';frame.labels=[]}
    }
    const events=m.events
    if(events.includes('miss')||m.swimPhase==='splash')finish(true)
    if(events.includes('takeoff')&&!flight)flight={age:0,pounce:false}
    if(flight){
      flight.age+=dt
      if(events.includes('catch'))flight.caught=true
      if(events.includes('land')||events.includes('climb')){
        const jump=flight
        flight=null
        let item
        if(jump.caught||events.includes('climb'))item=reward('climb',landingNames.climb,12,'',cue('meow','Call from above'))
        else if(f.bench)item=reward('bench',landingNames.bench,10,'',cue('sit','Sit on the bench'))
        else if(f.perch||f.elevated)item=reward('perch',landingNames.perch,8,'',cue('stretch'))
        else if(jump.invite)item=reward('race','Race '+jump.invite.name,10,'',cue('roll'))
        else if(f.grass)item=reward('soft',landingNames.soft,5,'',cue('roll','Lounge on the grass'))
        else if(jump.pounce)item=reward('pounce',actions.pounce.label,4,'',cue('roll'))
        else if(m.speed>.1)item=reward('leap',landingNames.leap,3,'',cue('sit'))
        if(item)earn(item,'landing',f,jump.pounce?'pounce':item.id)
      }else if(flight.age>3&&!m.jumping)flight=null
      else frame.holding=flight.age<1.6
    }
    if(pending&&pending.move!==action)pending=null
    if(pending){
      const job=pending
      if(!job.judged&&age>=actions[action].scoreAt){
        job.judged=true
        f.invite=job.invite
        job.earned=earn(evaluate(action,f,previous),action,f)
      }
      // A valid long wash or stretch occupies Hummer's whole body. Let it
      // play out without forcing the player to cancel it to keep the chain.
      const hold=Math.min(actions[action].duration,actions[action].scoreAt+(action==='sit'?1.2:7))
      if(job.earned&&age<hold)frame.holding=true
    }
    if(grace>0){grace-=dt;frame.holding=true}
    if(frame.active){
      // Credit a deliberate next move started in time. If cancelled before
      // the distinctive pose, all elapsed time still counts.
      if(!frame.holding)seconds-=dt
      if(seconds<=0&&!(pending&&!pending.judged&&age+seconds>=0))finish()
      frame.remaining=clamp(seconds/windowSeconds,0,1)
    }
    if(!frame.active){
      frame.holding=false
      showHint(frame,receipt>0?null:f)
    }else{
      showHint(frame,frame.count>=4&&nextHint===suggestions.purr?finishHint:nextHint)
    }
    const blink=time-blinkAt
    if(action==='sit'&&blink<1.08)frame.blink=clamp(blink/.36,0,1)*clamp((1.08-blink)/.52,0,1)
    return frame
  }
  return {frame,start,declined,update,finish}
}

// Evaluate the current world, not item labels from the map. The same
// gesture can mean different things from either side of a closed wall.
export function scoreContext(world,p,area,room,ground,peer=null){
  const f={site:room||area,room,area,grass:ground==='grass'&&!room,hint:'',heard:null,bench:null,perch:null}
  const terrain=world.terrain
  f.elevated=p.y-terrain.base(p.x,p.z)>.54
  // Use the book placements from the room builder. A nap on the chair
  // or under the desk should never count as lying on an open page.
  if(room==='library'&&f.elevated&&world.books){
    for(const {x,y,z,yaw} of world.books){
      if(Math.abs(p.y-y)>.09)continue
      const dx=p.x-x,dz=p.z-z,c=Math.cos(yaw),s=Math.sin(yaw)
      if(Math.abs(dx*c-dz*s)<.46&&Math.abs(dx*s+dz*c)<.34){f.book=true;break}
    }
  }
  if(!room)for(const b of terrain.near(p.x,p.z)){
    if(b.part==='seat'&&Math.abs(p.y-b.h)<.04&&p.x>b.left&&p.x<b.right&&p.z>b.front&&p.z<b.back){
      f.bench='seat'+b.x+','+b.z
      f.site=f.bench
      break
    }
  }
  if(!room&&f.elevated)for(const cap of world.perches){
    if(Math.abs(p.y-cap.y)<.075&&Math.hypot(p.x-cap.x,p.z-cap.z)<1.7){f.perch=cap.name;f.site=f.perch;break}
  }
  let nearest=3.45,noticed=3.45,near=false
  for(const person of world.listeners??[]){
    const d=metres(Math.hypot(person.x-p.x,person.z-p.z))
    if(d>=Math.max(nearest,noticed)||Math.abs(person.y-p.y)>2.7)continue
    const from={x:p.x,y:p.y+.48,z:p.z},to={x:person.x,y:person.y+(person.eye??2.11),z:person.z}
    if(terrain.sight(from,to,.015,.01)<.98)continue
    if(d<nearest){nearest=d;near=true}
    if(d<noticed&&person.attention>.32){
      f.gathering=!!person.gathering?.available
      f.heard=f.gathering?'lawn-photo':person.id
      f.teaTable=!!person.teaTable
      if(room)f.replyToCat=person.replyToCat
      noticed=d
    }
  }
  if(peer&&metres(peer.d)<2.4){
    f.teaTable=f.gathering=false
    f.replyToCat=undefined
    f.heard=f.visitor='visitor'+peer.slot
    f.reply=peer.move==='meow'
  }
  f.spot=world.spotAt?.(p)??world.nearby?.(p)
  let hint
  if(f.book)hint=nearbyHints.book
  else if(f.spot)hint=cue(f.spot.action)
  else if(f.visitor)hint=nearbyHints.visitor
  else if(near)hint=nearbyHints.person
  else if(f.bench)hint=nearbyHints.bench
  else if(f.perch)hint=nearbyHints.perch
  else if(f.grass&&(area==='Mess Lawns'||area==='Sunken Field'))hint=nearbyHints.grass
  showHint(f,hint)
  return f
}
